"use client";
import { useState, type ReactNode } from "react";
import j from "./Jornada.module.css";

export type Etapa = { id: string; nome: string; data: string | null; programa?: string; titulo?: string | null; obs?: string | null };
export type Presenca = { id: string; encontro: string; presente: boolean };
export type Acomp = {
  id: string; data: string; tipo: string | null; texto: string; autor: string | null;
  marco: boolean; marcoTitulo: string | null;
};
export type Obs = { id: string; data: string; texto: string; autor: string | null };
export type Renov = { id: string; acao: string; destino: string; data: string; novoPrazo: string | null; obs: string | null; programaAnterior?: string | null };

export type Detalhe = {
  id: string; codigo: string | null; nome: string; tipo: string; status: string; saude: string | null;
  email: string | null; whatsapp: string | null; area: string | null; localizacao: string | null;
  turma: string | null; produtoAnterior: string | null; origem: string | null; origemDetalhe: string | null; resp: string | null;
  tutora?: string | null; jornadaEtapa?: string | null; jornadaEtapaEm?: string | null;
  obs: string | null; linkedin: string | null; drive: string | null; disc: string | null;
  duracao: number | null; mesesAntes: number | null;
  inicio: string | null; prazo: string | null; cancelamento: string | null;
  congelamentoPedido?: string | null; congelamentoAte?: string | null; congelamentoMotivo?: string | null;
  vagaCargo: string | null; vagaEmpresa: string | null; vagaData: string | null;
  negociacao: string | null; negociacaoEm: string | null;
  saudeMotivo: string | null; saudeMotivoEm: string | null;
  saudeNota?: number | null; saudeCalculada?: string | null; saudeAjusteEm?: string | null;
  saudeDetalhe?: { partes?: Record<string, { nota: number | null; detalhe: string }>; trava?: string | null } | null;
  etapas: Etapa[]; presencas: Presenca[]; acompanhamentos: Acomp[]; observacoes: Obs[]; renovacoes: Renov[];
  eventosHubla?: EventoHubla[];
  consumoHubla?: AulaHubla[];
  aulasPorModulo?: Record<string, number>;
  consumoImportadoEm?: string | null;
};
export type AulaHubla = {
  id: string; modulo: string; conteudo: string; tipo: string; visualizacoes: number; conclusao: number;
  primeiro: string | null; ultimo: string | null;
};

// Avisos da área de membros da Hubla (entram sozinhos, não contam como acompanhamento da equipe).
export type EventoHubla = { id: string; tipo: string; produto: string | null; modulo: string | null; data: string };
export function textoHubla(h: EventoHubla) {
  if (h.tipo === "modulo_concluido") return { titulo: `Concluiu o módulo “${h.modulo ?? "—"}”`, texto: h.produto ?? undefined, icone: "✅" };
  if (h.tipo === "curso_concluido") return { titulo: `Concluiu o curso${h.produto ? ` ${h.produto}` : ""}`, texto: undefined, icone: "🎓" };
  if (h.tipo === "acesso_removido") return { titulo: "Acesso à área de membros removido", texto: h.produto ?? undefined, icone: "🔒" };
  return { titulo: "Acesso à área de membros liberado", texto: h.produto ?? undefined, icone: "🔓" };
}

import {
  MUDANCAS, dataEtapa, diasEntre, ehExtra, etapaFields, extrasDoPrograma, fmt, hojeISO, inicioCiclo, mudancaDePrograma,
} from "@/lib/jornada";

export * from "@/lib/jornada";

type Evento = {
  key: string;
  data: string;
  titulo: string;
  texto?: string;
  meta?: string;
  nivel: "marco" | "etapa" | "rotina" | "futuro" | "alerta" | "entrada";
  acompId?: string;
};

const ETAPA_LABEL: Record<string, string> = {
  onboarding: "Onboarding concluído",
  sessao: "Mentoria Individual realizada",
  devolutiva: "Devolutiva Comportamental realizada",
  correcao: "Correção de Materiais entregue",
  analise: "Análise Integrativa de Perfil realizada",
  entrevista: "1ª entrevista",
};

function montarJornada(d: Detalhe): Evento[] {
  const ev: Evento[] = [];
  const mudanca = mudancaDePrograma(d);
  if (d.inicio) {
    const antes = mudanca ? mudanca.programaAnterior ?? "programa anterior" : d.tipo;
    ev.push({ key: "inicio", data: d.inicio, titulo: `Início no ${antes}`, nivel: "etapa" });
  }
  const anterior = d.produtoAnterior?.trim();
  if (anterior && !/^[-.]$/.test(anterior)) {
    const o = (d.origem ?? "").toLowerCase();
    const movimento = /downgrade/.test(o) ? "Downgrade" : /upsell|upgrade/.test(o) ? "Upsell" : /cross/.test(o) ? "Cross-sell" : null;
    ev.push({
      key: "entrada",
      data: d.inicio ?? d.prazo ?? new Date().toISOString(),
      titulo: movimento ? `${movimento}: ${anterior} → ${d.tipo}` : `Veio do ${anterior} para o ${d.tipo}`,
      texto: (d.mesesAntes ?? 0) > 0 ? `${d.mesesAntes} meses em programas anteriores da Turney.` : undefined,
      meta: d.origem ? `Origem: ${d.origem}${d.origemDetalhe ? ` — ${d.origemDetalhe}` : ""}` : undefined,
      nivel: movimento === "Upsell" ? "marco" : "entrada",
    });
  }
  for (const e of d.etapas) {
    if (!e.data) continue;
    const label = ehExtra(e.nome)
      ? `${e.titulo || "Encontro extra"} · encontro extra`
      : ETAPA_LABEL[e.nome] ?? (e.nome.startsWith("encontro") ? `Encontro Individual ${e.nome.slice(8)}` : e.nome);
    const outro = e.programa && e.programa !== d.tipo;
    ev.push({
      key: `et-${e.id}`, data: e.data, titulo: outro ? `${label} · ${e.programa}` : label,
      texto: ehExtra(e.nome) ? e.obs ?? undefined : undefined, nivel: "etapa",
    });
  }
  for (const a of d.acompanhamentos) {
    ev.push({
      key: `ac-${a.id}`,
      data: a.data,
      titulo: a.marco ? a.marcoTitulo || "Evolução significativa" : `Acompanhamento${a.tipo ? ` · ${a.tipo}` : ""}`,
      texto: a.texto,
      meta: [a.marco && a.tipo ? a.tipo : null, a.autor].filter(Boolean).join(" · ") || undefined,
      nivel: a.marco ? "marco" : "rotina",
      acompId: a.id,
    });
  }
  for (const h of d.eventosHubla ?? []) {
    const t = textoHubla(h);
    ev.push({
      key: `hb-${h.id}`, data: h.data, titulo: `${t.icone} ${t.titulo}`, texto: t.texto, meta: "Hubla · automático",
      nivel: h.tipo === "curso_concluido" ? "marco" : h.tipo === "acesso_removido" ? "alerta" : "rotina",
    });
  }
  for (const o of d.observacoes) {
    ev.push({ key: `ob-${o.id}`, data: o.data, titulo: "Observação", texto: o.texto, meta: o.autor ?? undefined, nivel: "rotina" });
  }
  for (const r of d.renovacoes) {
    ev.push({
      key: `rn-${r.id}`, data: r.data,
      titulo: MUDANCAS.includes(r.acao) && r.programaAnterior
        ? `${r.acao[0]}${r.acao.slice(1).toLowerCase()}: ${r.programaAnterior} → ${r.destino} · nova jornada começa`
        : `${r.acao[0]}${r.acao.slice(1).toLowerCase()} → ${r.destino}`,
      texto: r.obs ?? undefined, meta: r.novoPrazo ? `Novo prazo ${fmt(r.novoPrazo)}` : undefined,
      nivel: r.acao === "DOWNGRADE" || r.acao === "CROSS" ? "entrada" : "marco",
    });
  }
  if (d.negociacao && d.negociacaoEm) {
    ev.push({ key: "negociacao", data: d.negociacaoEm, titulo: "Negociação de renovação", texto: d.negociacao, nivel: "rotina" });
  }
  if (d.vagaData || d.vagaCargo || d.vagaEmpresa) {
    ev.push({
      key: "vaga", data: d.vagaData ?? d.prazo ?? new Date().toISOString(),
      titulo: "Aprovada em vaga", texto: [d.vagaCargo, d.vagaEmpresa].filter(Boolean).join(" · ") || undefined, nivel: "marco",
    });
  }
  if (d.congelamentoPedido) {
    ev.push({
      key: "congela", data: d.congelamentoPedido, titulo: "Pediu congelamento", texto: d.congelamentoMotivo ?? undefined,
      meta: d.congelamentoAte ? `Congelada até ${fmt(d.congelamentoAte)}` : undefined, nivel: "alerta",
    });
  }
  if (d.congelamentoAte) {
    const futuro = d.congelamentoAte.slice(0, 10) > hojeISO();
    ev.push({ key: "descongela", data: d.congelamentoAte, titulo: futuro ? "Fim do congelamento previsto" : "Fim do congelamento", nivel: futuro ? "futuro" : "etapa" });
  }
  if (d.cancelamento) ev.push({ key: "cancel", data: d.cancelamento, titulo: "Cancelamento", nivel: "alerta" });
  if (d.prazo) {
    const futuro = d.prazo.slice(0, 10) > hojeISO();
    ev.push({ key: "prazo", data: d.prazo, titulo: futuro ? "Encerramento previsto" : "Fim do programa", nivel: futuro ? "futuro" : "etapa" });
  }
  const ordem = (e: Evento) => (e.key === "inicio" ? 0 : e.key === "entrada" ? 1 : 2);
  return ev.sort((a, b) => a.data.slice(0, 10).localeCompare(b.data.slice(0, 10)) || ordem(a) - ordem(b));
}

type Fase = { key: string; label: string; data: string | null; estado: "feito" | "pendente" | "futuro" };

function montarFases(d: Detalhe): Fase[] {
  const hoje = hojeISO();
  const ciclo = inicioCiclo(d);
  const mudou = !!mudancaDePrograma(d);
  const fases: Fase[] = [{ key: "inicio", label: mudou ? `Início no ${d.tipo}` : "Início", data: ciclo, estado: ciclo ? "feito" : "pendente" }];
  for (const f of etapaFields(d.tipo)) {
    const data = dataEtapa(d, f);
    fases.push({ key: f.key, label: f.label, data, estado: data ? "feito" : "pendente" });
  }
  for (const e of extrasDoPrograma(d)) {
    fases.push({ key: e.id, label: `${e.titulo || "Encontro extra"} (extra)`, data: e.data, estado: e.data ? "feito" : "pendente" });
  }
  const fim = d.cancelamento ?? d.prazo;
  const encerrou = !!fim && fim.slice(0, 10) <= hoje;
  fases.push({
    key: "fim",
    label: d.cancelamento ? "Cancelamento" : "Encerramento",
    data: fim,
    estado: encerrou ? "feito" : "futuro",
  });
  return fases;
}

export default function Jornada({
  d,
  acoes,
  onToggleMarco,
  compacto = false,
}: {
  d: Detalhe;
  acoes?: ReactNode;
  onToggleMarco?: (a: Acomp) => void;
  compacto?: boolean;
}) {
  const [soMarcos, setSoMarcos] = useState(false);

  const todos = montarJornada(d);
  const eventos = soMarcos ? todos.filter(e => e.nivel !== "rotina") : todos;
  const fases = montarFases(d);
  const fasesFeitas = fases.filter(f => f.estado === "feito").length;
  const marcos = d.acompanhamentos.filter(a => a.marco).length + d.renovacoes.length + (d.vagaData || d.vagaCargo ? 1 : 0);
  const ultimo = d.acompanhamentos[0]?.data ?? null;
  const diasSemAcomp = ultimo ? diasEntre(ultimo, hojeISO()) : null;
  const ativa = d.status === "Ativo" || d.status === "Em Andamento" || d.status === "Em Renovação";
  const ciclo = inicioCiclo(d);
  const semanaAtual = ciclo ? Math.max(1, Math.floor(diasEntre(ciclo, hojeISO()) / 7) + 1) : null;
  const semanasTotal = ciclo && d.prazo ? Math.max(1, Math.round(diasEntre(ciclo, d.prazo) / 7)) : null;
  const hoje = hojeISO();
  const idxHoje = eventos.findIndex(e => e.data.slice(0, 10) > hoje);
  const semanaTxt =
    semanaAtual === null ? "—"
      : semanasTotal && semanaAtual > semanasTotal ? `${semanasTotal}/${semanasTotal}`
      : `${semanaAtual}${semanasTotal ? `/${semanasTotal}` : ""}`;

  return (
    <div className={compacto ? j.compacto : undefined}>
      <div className={j.stats}>
        <div><span>Semana</span><strong>{semanaTxt}</strong></div>
        <div><span>Fases concluídas</span><strong>{fasesFeitas}/{fases.length}</strong></div>
        <div><span>Evoluções</span><strong className={j.gold}>{marcos}</strong></div>
        <div>
          <span>Último contato</span>
          <strong className={ativa && (diasSemAcomp === null || diasSemAcomp > 7) ? j.warn : ""}>
            {diasSemAcomp === null ? "Nunca" : diasSemAcomp === 0 ? "Hoje" : `há ${diasSemAcomp}d`}
          </strong>
        </div>
      </div>

      <div className={j.fasesWrap}>
        <div className={j.blockLabel}>Fases do programa · {d.tipo}</div>
        <ol className={j.fases}>
          {fases.map(f => (
            <li key={f.key} className={j[`f_${f.estado}`]}>
              <span className={j.fDot}>{f.estado === "feito" ? "✓" : ""}</span>
              <span className={j.fLabel}>{f.label}</span>
              <span className={j.fData}>{f.data ? fmt(f.data) : "pendente"}</span>
            </li>
          ))}
        </ol>
        {(d.produtoAnterior || (d.mesesAntes ?? 0) > 0 || d.vagaCargo || d.vagaEmpresa || d.origemDetalhe) && (
          <div className={j.chips}>
            {d.origemDetalhe && <span className={j.chip}>Chegou por: <strong>{d.origemDetalhe}</strong></span>}
            {d.produtoAnterior && <span className={j.chip}>Veio de: <strong>{d.produtoAnterior}</strong></span>}
            {(d.mesesAntes ?? 0) > 0 && <span className={j.chip}><strong>{d.mesesAntes}</strong> meses em programas anteriores</span>}
            {(d.vagaCargo || d.vagaEmpresa) && (
              <span className={`${j.chip} ${j.chipGold}`}>
                ★ Aprovada: <strong>{[d.vagaCargo, d.vagaEmpresa].filter(Boolean).join(" · ")}</strong>
                {d.vagaData && ` em ${fmt(d.vagaData)}`}
              </span>
            )}
          </div>
        )}
      </div>

      {ativa && (diasSemAcomp === null || diasSemAcomp > 7) && (
        <div className={j.alert}>
          {diasSemAcomp === null
            ? "Nenhum acompanhamento registrado ainda."
            : `Sem acompanhamento há ${diasSemAcomp} dias — o ritmo combinado é semanal.`}
        </div>
      )}

      <div className={j.toolbar}>
        <div className={j.seg}>
          <button className={!soMarcos ? j.segOn : ""} onClick={() => setSoMarcos(false)}>Tudo</button>
          <button className={soMarcos ? j.segOn : ""} onClick={() => setSoMarcos(true)}>Só marcos</button>
        </div>
        {acoes && <div className={j.acoes}>{acoes}</div>}
      </div>

      {eventos.length === 0 ? (
        <div className={j.empty}>A jornada ainda está vazia.<br />Registre o primeiro acompanhamento para começar a linha do tempo.</div>
      ) : (
        <ol className={j.timeline}>
          {eventos.map((e, i) => (
            <li key={e.key} className={`${j.tItem} ${j[`t_${e.nivel}`]}`}>
              {i === idxHoje && <div className={j.tHoje}><span>Hoje · {fmt(hoje)}</span></div>}
              <span className={j.tDot}>{e.nivel === "marco" ? "★" : ""}</span>
              <div className={j.tCard}>
                <div className={j.tHead}>
                  <span className={j.tTitle}>{e.titulo}</span>
                  <span className={j.tDate}>{fmt(e.data)}</span>
                </div>
                {e.texto && <TextoLongo texto={e.texto} />}
                {(e.meta || (e.acompId && onToggleMarco)) && (
                  <div className={j.tMeta}>
                    {e.meta && <span>{e.meta}</span>}
                    {e.acompId && onToggleMarco && (
                      <button
                        className={j.tStar}
                        onClick={() => {
                          const a = d.acompanhamentos.find(x => x.id === e.acompId);
                          if (a) onToggleMarco(a);
                        }}
                      >
                        {e.nivel === "marco" ? "Desmarcar evolução" : "★ Marcar como evolução"}
                      </button>
                    )}
                  </div>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

// Texto do card: mostra as primeiras linhas e, se for longo, um botão para abrir tudo.
function TextoLongo({ texto }: { texto: string }) {
  const [aberto, setAberto] = useState(false);
  const longo = texto.length > 260 || texto.split("\n").length > 4;
  return (
    <>
      <div className={`${j.tText} ${aberto ? j.tTextAberto : ""}`}>{texto}</div>
      {longo && (
        <button type="button" className={j.tMais} onClick={() => setAberto(v => !v)} aria-expanded={aberto}>
          {aberto ? "Ver menos" : "Ver tudo"}
        </button>
      )}
    </>
  );
}
