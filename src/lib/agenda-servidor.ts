import "server-only";
import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { registrarAtividade } from "@/lib/atividade";
import { recalcularSaude } from "@/lib/saude-servidor";
import { etapaFields } from "@/lib/jornada";
import { hojeISO } from "@/lib/dias-uteis";
import { aoMarcarMentoriaEstrategica } from "@/lib/pipeline-servidor";
import { leitorGemini, resumoDoDocumento, type Leitor } from "@/lib/gemini-servidor";
import { acharMentorada, ehMentoriaEstrategica, lerIcal, mentoradaDoEncontro, tipoFinal, type EventoAgenda, type Manuais } from "@/lib/agenda-regras";

// Agendas do Google lidas pela plataforma:
// - cadastradas na tela Agendas (tabela AgendaFonte), e/ou
// - na variável AGENDAS_ICS da Vercel, uma por linha: "Nome | e-mail | link iCal secreto".
// A cada leitura:
// 1. Os encontros de 3 semanas atrás até 8 semanas à frente são guardados (EventoAgenda) para o painel.
// 2. Cada Mentoria Estratégica que já aconteceu vira a data da "Mentoria Individual" na Jornada
//    (só quando ainda estava vazia) e move o card no Pipeline.
// 3. Cada onboarding que já aconteceu vira a data do Onboarding na Jornada (só quando vazia), e
//    onboardings e encontros individuais com "Anotações do Gemini" anexadas viram uma observação com o resumo.

type Fonte = { id: string | null; nome: string; email: string; url: string; pilar: string };
export type ResultadoAgenda = {
  configurado: boolean;
  lidos: number;
  encontros: number;
  aplicados: { mentorada: string; data: string; etapa: string }[];
  naoEncontrados: { titulo: string; data: string; motivo: string }[];
  erros: string[];
  resumos?: number;
};

const DIA = 86_400_000;
const INTERVALO = 2 * 60 * 60_000; // no máximo a cada 2 horas (guardado no banco, vale para todos os servidores)
const JANELA_MENTORIA = 120; // dias para trás que marcam a Jornada
const RESUMOS_POR_LEITURA = 12; // documentos do Gemini lidos a cada leitura da agenda (o resto fica para a próxima)
const GUARDAR_ANTES = 21;
const GUARDAR_DEPOIS = 56;
let ultimaVez = 0;

// Código fixo de cada encontro (agenda + UID do Google): relendo a agenda, o encontro continua com o mesmo código,
// então a tela aberta não perde a referência (antes dava "Encontro não encontrado").
const idDoEncontro = (agenda: string, uid: string) => `ev_${createHash("sha1").update(`${agenda}|${uid}`).digest("hex").slice(0, 24)}`;

// Trava entre servidores: só um lê as agendas a cada INTERVALO.
async function podeLerAgora() {
  if (Date.now() - ultimaVez < INTERVALO) return false;
  ultimaVez = Date.now();
  const limite = new Date(Date.now() - INTERVALO);
  const conf = await prisma.configuracao.findUnique({ where: { chave: "agenda_ultima_leitura" } }).catch(() => null);
  if (conf && new Date(conf.valor) > limite) return false;
  await prisma.configuracao.upsert({
    where: { chave: "agenda_ultima_leitura" },
    update: { valor: new Date().toISOString() },
    create: { chave: "agenda_ultima_leitura", valor: new Date().toISOString() },
  }).catch(() => {});
  return true;
}

function fontesDaVercel(): Fonte[] {
  return (process.env.AGENDAS_ICS ?? "")
    .split(/\n|;;/)
    .map(l => l.split("|").map(x => x.trim()))
    .filter(p => p.length >= 3 && /^https:\/\//.test(p[2]))
    .map(([nome, email, url]) => ({ id: null, nome, email, url, pilar: "posvenda" }));
}

export async function fontesConfiguradas(): Promise<Fonte[]> {
  const doBanco = await prisma.agendaFonte
    .findMany({ where: { ativo: true }, orderBy: { createdAt: "asc" } })
    .catch(() => []);
  const lista: Fonte[] = doBanco.map(f => ({ id: f.id, nome: f.nome, email: f.email ?? "", url: f.url, pilar: f.pilar }));
  for (const f of fontesDaVercel()) if (!lista.some(x => x.url === f.url)) lista.push(f);
  return lista;
}

const diaBrasil = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);

// Baixa e lê uma agenda. Erros em português para mostrar na tela.
export async function baixarAgenda(url: string, de: Date, ate: Date): Promise<EventoAgenda[]> {
  let res: Response;
  try {
    res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(20_000) });
  } catch {
    throw new Error("não consegui abrir o link (confira se copiou o endereço inteiro)");
  }
  if ((res.status === 404 || res.status === 403) && /\/public\//.test(url)) {
    throw new Error("esse é o “Endereço público”, e essa agenda não é pública — use o “Endereço secreto no formato iCal” (o que tem “private” no link)");
  }
  if (res.status === 404 || res.status === 403) throw new Error("o Google recusou o link — copie de novo o “Endereço secreto no formato iCal”");
  if (!res.ok) throw new Error(`a agenda respondeu ${res.status}`);
  const texto = await res.text();
  if (!texto.includes("BEGIN:VCALENDAR")) throw new Error("o link não é de uma agenda iCal (precisa terminar em .ics)");
  return lerIcal(texto, de, ate);
}

export async function sincronizarAgendas({ forcar = false } = {}): Promise<ResultadoAgenda> {
  const fontes = await fontesConfiguradas();
  const r: ResultadoAgenda = { configurado: fontes.length > 0, lidos: 0, encontros: 0, aplicados: [], naoEncontrados: [], erros: [] };
  if (!fontes.length) return r;
  if (!forcar && !(await podeLerAgora())) return r;

  const agora = Date.now();
  const hoje = Date.parse(hojeISO());
  const de = new Date(Math.min(agora - JANELA_MENTORIA * DIA, hoje - GUARDAR_ANTES * DIA));
  const ate = new Date(hoje + GUARDAR_DEPOIS * DIA);
  const guardarDe = new Date(hoje - GUARDAR_ANTES * DIA);
  const lista = await prisma.mentorada.findMany({
    select: { id: true, nome: true, email: true, status: true, tipo: true, pipelineFaseId: true },
  });
  const manuais = await carregarManuais();
  const leitor = await leitorGemini();

  for (const fonte of fontes) {
    let eventos: EventoAgenda[];
    try {
      eventos = await baixarAgenda(fonte.url, de, ate);
    } catch (e) {
      const msg = (e as Error).message;
      r.erros.push(`Agenda de ${fonte.nome}: ${msg}`);
      if (fonte.id) await prisma.agendaFonte.update({ where: { id: fonte.id }, data: { ultimaLeitura: new Date(), ultimoErro: msg } }).catch(() => {});
      continue;
    }
    const dona = { nome: fonte.nome, email: fonte.email };

    // 1. Guarda os encontros da janela (troca tudo o que havia dessa agenda nessa janela, mantendo o código de cada encontro).
    const daJanela = eventos.filter(ev => ev.inicio >= guardarDe && ev.inicio <= ate);
    const linhas = daJanela.map(ev => {
      const convidados = ev.emails.filter(e => e !== dona.email.toLowerCase()).length;
      const tipo = tipoFinal(ev, convidados, manuais, fonte.pilar);
      return {
        id: idDoEncontro(fonte.nome, ev.uid),
        agenda: fonte.nome, pilar: fonte.pilar, uid: ev.uid, titulo: ev.titulo.slice(0, 300), inicio: ev.inicio, fim: ev.fim, tipo,
        link: ev.link, convidados,
        mentoradaId: fonte.pilar === "posvenda" ? mentoradaDoEncontro(ev, dona, lista, tipo)?.id ?? null : null,
      };
    });
    await prisma.$transaction([
      prisma.eventoAgenda.deleteMany({ where: { agenda: fonte.nome, inicio: { gte: guardarDe, lte: ate } } }),
      prisma.eventoAgenda.createMany({ data: linhas, skipDuplicates: true }),
    ]);
    r.encontros += linhas.length;
    if (fonte.id) {
      await prisma.agendaFonte.update({ where: { id: fonte.id }, data: { ultimaLeitura: new Date(), ultimoErro: null, eventos: linhas.length } }).catch(() => {});
    }

    if (fonte.pilar !== "posvenda") continue; // agenda do Comercial não mexe na jornada das mentoradas

    // 2. Mentorias Estratégicas que já aconteceram marcam a Jornada e o Pipeline.
    const mentorias = eventos.filter(ev => ev.inicio.getTime() < agora && ev.inicio.getTime() >= agora - JANELA_MENTORIA * DIA && ehMentoriaEstrategica(ev.titulo)
      && !["pessoal", "outro", "grupo"].includes(tipoFinal(ev, 0, manuais)));
    r.lidos += mentorias.length;
    for (const ev of mentorias) {
      const data = diaBrasil(ev.inicio);
      const { mentorada: m, motivo } = acharMentorada(ev, dona, lista);
      if (!m) { r.naoEncontrados.push({ titulo: ev.titulo, data, motivo: motivo ?? "" }); continue; }
      try {
        const etapa = await aplicarMentoria(m, data, fonte.nome);
        if (etapa) r.aplicados.push({ mentorada: m.nome, data, etapa });
      } catch (e) {
        r.erros.push(`${m.nome}: ${(e as Error).message}`);
      }
    }

    // 3. Onboardings (data na Jornada) e resumos do Gemini (observação).
    await onboardingsEResumos(eventos, fonte, dona, lista, manuais, leitor, r);
  }
  return r;
}

type DaLista = { id: string; nome: string; email: string | null; status: string; tipo: string; pipelineFaseId: string | null };

async function onboardingsEResumos(
  eventos: EventoAgenda[], fonte: Fonte, dona: { nome: string; email: string }, lista: DaLista[], manuais: Manuais,
  leitor: Leitor | null, r: ResultadoAgenda,
) {
  const agora = Date.now();
  for (const ev of eventos) {
    const t = ev.inicio.getTime();
    if (t >= agora || t < agora - JANELA_MENTORIA * DIA) continue;
    const convidados = ev.emails.filter(e => e !== dona.email.toLowerCase()).length;
    const tipo = tipoFinal(ev, convidados, manuais, fonte.pilar);
    if (tipo !== "onboarding" && tipo !== "individual") continue;
    const m = mentoradaDoEncontro(ev, dona, lista, tipo);
    if (!m) continue;
    const data = diaBrasil(ev.inicio);

    if (tipo === "onboarding") {
      try {
        if (await aplicarOnboarding(m, data, fonte.nome)) r.aplicados.push({ mentorada: m.nome, data, etapa: "Onboarding" });
      } catch (e) {
        r.erros.push(`${m.nome}: ${(e as Error).message}`);
      }
    }

    // Resumo: só depois que a reunião terminou (o Gemini leva alguns minutos para anexar as anotações).
    if (!leitor || !ev.anotacoes || (r.resumos ?? 0) >= RESUMOS_POR_LEITURA) continue;
    if ((ev.fim?.getTime() ?? t + 60 * 60_000) > agora - 20 * 60_000) continue;
    const id = idDoEncontro(fonte.nome, ev.uid);
    if (!(await reservarResumo(id, { mentoradaId: m.id, agenda: fonte.nome, titulo: ev.titulo.slice(0, 300), data: new Date(data), tipo, documento: ev.anotacoes }))) continue;
    r.resumos = (r.resumos ?? 0) + 1;
    const { resumo, erro } = await resumoDoDocumento(leitor, ev.anotacoes);
    if (!resumo) {
      await prisma.resumoEncontro.update({ where: { id }, data: { situacao: erro ? "erro" : "sem_resumo", detalhe: erro ?? "documento sem a parte Resumo" } });
      continue;
    }
    const oque = tipo === "onboarding" ? "Onboarding" : "Encontro individual";
    await prisma.observacao.create({
      data: {
        mentoradaId: m.id, data: new Date(data), autor: `Anotações do Gemini (agenda de ${fonte.nome})`,
        texto: `${oque} em ${data.split("-").reverse().join("/")} · ${ev.titulo}\n\n${resumo}`,
      },
    });
    await prisma.resumoEncontro.update({ where: { id }, data: { situacao: "lancado", detalhe: null } });
    await registrarAtividade({ id: null, nome: `Agenda (${fonte.nome})` }, {
      acao: "criou", entidade: "observacao", mentoradaId: m.id,
      resumo: `Resumo do ${oque.toLowerCase()} de ${m.nome} (${data.split("-").reverse().join("/")}) lançado nas observações, das Anotações do Gemini`,
    });
  }
}

// Marca o encontro como "em leitura" para não lançar o mesmo resumo duas vezes (até 5 tentativas quando dá erro).
async function reservarResumo(id: string, dados: { mentoradaId: string; agenda: string; titulo: string; data: Date; tipo: string; documento: string }) {
  const ja = await prisma.resumoEncontro.findUnique({ where: { id } });
  if (!ja) {
    try {
      await prisma.resumoEncontro.create({ data: { id, ...dados, situacao: "lendo", tentativas: 1 } });
      return true;
    } catch { return false; } // outra leitura criou ao mesmo tempo
  }
  if (ja.situacao !== "erro" || ja.tentativas >= 5) return false;
  const r = await prisma.resumoEncontro.updateMany({
    where: { id, situacao: "erro", tentativas: ja.tentativas },
    data: { ...dados, situacao: "lendo", tentativas: { increment: 1 } },
  });
  return r.count === 1;
}

// Data do Onboarding na Jornada (se ainda não tinha).
async function aplicarOnboarding(m: DaLista, data: string, agenda: string): Promise<boolean> {
  const programa = m.tipo ?? "";
  if (!etapaFields(programa).some(f => f.key === "onboarding")) return false;
  const ja = await prisma.etapa.findFirst({ where: { mentoradaId: m.id, nome: "onboarding", programa: { in: [programa, ""] }, data: { not: null } } });
  if (ja) return false;
  await prisma.etapa.upsert({
    where: { mentoradaId_programa_nome: { mentoradaId: m.id, programa, nome: "onboarding" } },
    update: { data: new Date(data) },
    create: { mentoradaId: m.id, programa, nome: "onboarding", data: new Date(data) },
  });
  await registrarAtividade({ id: null, nome: `Agenda (${agenda})` }, {
    acao: "editou", entidade: "etapa", mentoradaId: m.id,
    resumo: `Marcou Onboarding em ${data.split("-").reverse().join("/")} para ${m.nome} (onboarding na agenda de ${agenda})`,
  });
  await recalcularSaude([m.id]);
  return true;
}

export async function carregarManuais(): Promise<Manuais> {
  const regras = await prisma.tipoEncontroManual.findMany().catch(() => []);
  return {
    porEvento: new Map(regras.filter(r => r.escopo === "evento").map(r => [r.chave, r.tipo])),
    porTitulo: new Map(regras.filter(r => r.escopo === "titulo").map(r => [r.chave, r.tipo])),
  };
}

// Grava a data (se ainda não tinha) e leva o card do Pipeline para a etapa certa.
async function aplicarMentoria(
  m: { id: string; nome: string; tipo: string; status: string; pipelineFaseId: string | null },
  data: string,
  mentora: string,
): Promise<string | null> {
  if (!etapaFields(m.tipo).some(f => f.key === "sessao")) return null;
  const programa = m.tipo ?? "";
  const ja = await prisma.etapa.findFirst({
    where: { mentoradaId: m.id, nome: "sessao", programa: { in: [programa, ""] }, data: { not: null } },
  });
  if (ja) return null;

  await prisma.etapa.upsert({
    where: { mentoradaId_programa_nome: { mentoradaId: m.id, programa, nome: "sessao" } },
    update: { data: new Date(data) },
    create: { mentoradaId: m.id, programa, nome: "sessao", data: new Date(data) },
  });
  const sistema = { id: null, nome: `Agenda (${mentora})` };
  await registrarAtividade(sistema, {
    acao: "editou", entidade: "etapa", mentoradaId: m.id,
    resumo: `Marcou Mentoria Individual em ${data.split("-").reverse().join("/")} para ${m.nome} (Mentoria Estratégica na agenda de ${mentora})`,
  });

  const etapa = (await aoMarcarMentoriaEstrategica(m, data, sistema)) ?? "Jornada";
  await recalcularSaude([m.id]);
  return etapa;
}
