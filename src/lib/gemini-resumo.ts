// "Anotações do Gemini" (Google Meet) → resumo para as observações da mentorada. Regras puras, sem banco.
// O documento tem as partes: Resumo, Decisões, Próximas etapas, Detalhes e, por fim, a Transcrição.
// Do cadastro só vão Resumo, Decisões e Próximas etapas (Detalhes e Transcrição ficam no documento).

const sem = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const titulo = (linha: string) => sem(linha.replace(/[*#_]/g, "").replace(/[^\p{L}\p{N}\s]/gu, "").trim());

const INICIO = /^(resumo|summary)$/;
const FIM = /^(detalhes|details|transcricao|transcript)$/;
const PARTES = /^(resumo|summary|decisoes|decisions|proximas etapas( sugeridas)?|suggested next steps|next steps)$/;

export function resumoDasAnotacoes(texto: string, limite = 6000): string | null {
  const linhas = texto.replace(/\r/g, "").split("\n");
  const ini = linhas.findIndex(l => INICIO.test(titulo(l)));
  if (ini < 0) return null;
  const saida: string[] = [];
  for (const l of linhas.slice(ini)) {
    const t = titulo(l);
    if (FIM.test(t)) break;
    const limpa = l.replace(/\*\*/g, "").replace(/^#+\s*/, "").trimEnd();
    if (PARTES.test(t)) {
      if (saida.length) saida.push("");
      saida.push(`${limpa.trim().toUpperCase()}`);
      continue;
    }
    if (!limpa.trim()) { if (saida[saida.length - 1] !== "") saida.push(""); continue; }
    saida.push(limpa);
  }
  const r = saida.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  if (r.replace(/^(RESUMO|SUMMARY)/, "").trim().length < 20) return null;
  return r.length > limite ? `${r.slice(0, limite).trimEnd()}…` : r;
}

// ---------- O que a mentorada trouxe (para as observações) ----------
// Em "Detalhes", o Gemini separa a conversa em tópicos ("Título: texto (00:01:45). Outra frase…").
// Ficam só as frases em que a mentorada conta algo dela (área, objetivo, salário, países, idiomas, rotina…);
// explicações da equipe sobre o programa, roadmap, ferramentas e agendamento ficam de fora.

const ASSUNTOS: { k: string; rotulo: string; re: RegExp }[] = [
  { k: "salario", rotulo: "Salário", re: /salar|remunera|pretens|\bpiso\b|moeda forte|€|\beuros?\b|d[oó]lar|us\$|r\$|\breais\b|\b\d+(?:[.,]\d+)?\s?(?:mil|k)\b/ },
  { k: "local", rotulo: "Onde mora e países", re: /\bresid|\bmora\b|\bmorar\b|mudar|mudan[cç]a|imigr|\bvisto\b|cidadania|passaporte|europa|\bpa[ií]s(es)?\b|portugal|espanha|alemanha|irlanda|holanda|pa[ií]ses baixos|canad[aá]|estados unidos|\beua\b|reino unido|inglaterra|fran[cç]a|it[aá]lia|su[ií][cç]a|dinamarca|su[eé]cia|noruega|b[eé]lgica|luxemburgo|austr[aá]lia|nova zel[aâ]ndia|dubai|emirados|jap[aã]o|[aá]ustria|finl[aâ]ndia|pol[oô]nia|malta|chile|argentina|m[eé]xico|lisboa|madri|barcelona|berlim|dublin|londres|amsterd/ },
  { k: "modelo", rotulo: "Modelo de trabalho", re: /remot|home office|h[ií]brid|presencial|escrit[oó]rio|freela|aut[oô]nom|clt|pj\b/ },
  { k: "area", rotulo: "Área e objetivo", re: /transi[cç]|\b[aá]rea\b|cargo|vaga|posi[cç][aã]o|carreira|objetivo|desej|\bmeta\b|gradua|forma[cç][aã]o|experi[eê]ncia|atua(ção|l|ou|va)?\b|trabalh(a|ou|ava)\b|empresa|setor|segmento/ },
  { k: "idioma", rotulo: "Idiomas", re: /ingl[eê]s|espanhol|alem[aã]o|franc[eê]s|italiano|flu[eê]n|idioma|\b[abc][12]\b/ },
  { k: "candidaturas", rotulo: "Candidaturas e entrevistas", re: /candidat|entrevist|processo seletivo|aplica[cç]|aplicou|recrutador|linkedin|curr[ií]culo/ },
  { k: "atencao", rotulo: "Rotina e pontos de atenção", re: /filh|fam[ií]lia|c[oô]njuge|marido|esposa|rede de apoio|rotina|disponib|horas por|tempo|esgot|burnout|ansied|medo|insegur|dificuldade|sa[uú]de|gestante|gr[aá]vida|motiva/ },
];

// Tópicos que são a equipe explicando o programa (não são informação da mentorada).
const TOPICO_DO_PROGRAMA = /roadmap|etapas d[aoe]|jornada|recursos|ferramentas|agendamento|agenda(r|mento)? d|comparativo|n[ií]veis|programas|diferencia[cç][aã]o|estrutura d|plataforma|conclus[aã]o|apresenta[cç][aã]o d[aoe] (mentoria|turney|programa)|boas[- ]vindas|testes comportamentais|din[aâ]mica d|base estrat[eé]gica|plano de a[cç][aã]o|sess[aã]o estrat[eé]gica|encontro individual|revise as anota|qualidade de/;
// Frases cujo sujeito é alguém da equipe ("Eduarda | Apoio ao aluno Turney explicou…").
const FALA_DA_EQUIPE = /^[^.,;]{0,60}\|\s*(apoio|suporte|mentor|turney)/i;

const limparFrase = (f: string) =>
  f.replace(/\s*\(\d{1,2}:\d{2}(?::\d{2})?\)/g, "").replace(/\s+/g, " ").replace(/^[,;\s]+/, "").trim();

function frases(paragrafo: string) {
  // Separa nas marcas de tempo do Gemini e nos pontos finais.
  return paragrafo
    .replace(/\((\d{1,2}:\d{2}(?::\d{2})?)\)\.?/g, "($1).§")
    .split(/§|(?<=[a-zà-ú)\]"”][.!?])\s+(?=\S)/)
    .map(limparFrase)
    .filter(f => f.length > 15);
}

function parte(texto: string, inicio: RegExp, fim: RegExp) {
  const linhas = texto.replace(/\r/g, "").split("\n");
  const i = linhas.findIndex(l => inicio.test(titulo(l)));
  if (i < 0) return [] as string[];
  const saida: string[] = [];
  for (const l of linhas.slice(i + 1)) {
    if (fim.test(titulo(l))) break;
    if (l.trim()) saida.push(l.replace(/\*\*/g, "").replace(/^[-*•]\s*/, "").trim());
  }
  return saida;
}

export type Ponto = { rotulo: string; frases: string[] };
const PRIORIDADE = ["salario", "idioma", "local", "modelo", "area", "candidaturas", "atencao"];

// Pontos da mentorada, por assunto (até 2 frases por assunto), e os próximos passos.
export function pontosDaMentorada(texto: string, mentorada?: string): { pontos: Ponto[]; proximos: string[] } {
  const topicos = parte(texto, /^(detalhes|details)$/, /^(revise as anotacoes|como esta a qualidade|transcricao|transcript)/);
  const porAssunto = new Map<string, string[]>();
  const vistas = new Set<string>();
  for (const tp of topicos) {
    const dois = tp.indexOf(":");
    const tit = dois > 0 && dois < 120 ? tp.slice(0, dois) : "";
    const corpo = dois > 0 && dois < 120 ? tp.slice(dois + 1) : tp;
    if (TOPICO_DO_PROGRAMA.test(sem(tit))) continue;
    for (const f of frases(corpo)) {
      if (FALA_DA_EQUIPE.test(f)) continue;
      const n = sem(f);
      if (vistas.has(n)) continue;
      // Assunto com mais palavras na frase (empate: o mais específico, na ordem de PRIORIDADE).
      let assunto: (typeof ASSUNTOS)[number] | null = null, melhor = 0;
      for (const k of PRIORIDADE) {
        const a = ASSUNTOS.find(x => x.k === k)!;
        const n2 = (n.match(new RegExp(a.re.source, "g")) ?? []).length;
        if (n2 > melhor) { melhor = n2; assunto = a; }
      }
      if (!assunto) continue;
      const lista = porAssunto.get(assunto.k) ?? [];
      if (lista.length >= 2) continue;
      lista.push(f.length > 320 ? `${f.slice(0, 320).trimEnd()}…` : f);
      porAssunto.set(assunto.k, lista);
      vistas.add(n);
    }
  }
  const ordem = ["area", "modelo", "local", "salario", "idioma", "candidaturas", "atencao"];
  const pontos = ordem.filter(k => porAssunto.has(k)).map(k => ({ rotulo: ASSUNTOS.find(a => a.k === k)!.rotulo, frases: porAssunto.get(k)! }));
  // Próximos passos só da mentorada ("[Fulana] Título: o que fazer"); os da equipe ficam de fora.
  const proximos = parte(texto, /^(proximas etapas( sugeridas)?|suggested next steps|next steps)$/, /^(detalhes|details|transcricao|transcript|decisoes|decisions)$/)
    .map(limparFrase)
    .filter(l => {
      const quem = l.match(/^\[([^\]]*)\]/)?.[1] ?? "";
      if (/\||turney|apoio|suporte/i.test(quem)) return false;
      if (!mentorada) return true;
      // "[Fulana Silva]" é a mentorada quando nome e sobrenome do colchete estão no nome dela.
      const nomes = sem(mentorada).split(/\s+/);
      const q = sem(quem).split(/\s+/).filter(Boolean);
      return q.length > 0 && q.every(p => nomes.includes(p));
    })
    .map(l => {
      const sem = l.replace(/^\[[^\]]*\]\s*/, "");
      const dois = sem.indexOf(":");
      const desc = dois > 0 && dois < 80 ? sem.slice(dois + 1).trim() : sem;
      return desc.length > 200 ? `${desc.slice(0, 200).trimEnd()}…` : desc;
    })
    .filter(Boolean).slice(0, 3);
  return { pontos, proximos };
}

// Tira o nome da mentorada das frases (todo mundo já sabe de quem é a observação):
// "Fulana Silva relatou que…" → "Relatou que…"; "Atualmente, Fulana Silva trabalha…" → "Atualmente, trabalha…".
// O nome sozinho no meio da frase (ex.: "com a mentora Amanda") só sai quando vem com o sobrenome.
export function semNome(frase: string, mentorada?: string): string {
  if (!mentorada?.trim()) return frase;
  const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const partes = mentorada.trim().split(/\s+/);
  const resto = partes.slice(1).map(esc).concat(["de", "da", "do", "dos", "das", "e"]);
  const nome = `${esc(partes[0])}(?:\\s+(?:${resto.join("|")}))*`;
  const comSobrenome = `${esc(partes[0])}(?:\\s+(?:${resto.join("|")}))+`;
  let f = frase
    .replace(new RegExp(`^${nome}\\s+`, "iu"), "")
    .replace(new RegExp(`([,;:]\\s+)${nome}\\s+(?=\\p{Ll})`, "giu"), "$1")
    .replace(new RegExp(`\\b(de|da|do)\\s+${comSobrenome}\\b`, "giu"), "dela")
    .replace(new RegExp(`\\b${comSobrenome}\\b`, "giu"), "ela");
  f = f.replace(/\s{2,}/g, " ").trim();
  return f ? f[0].toUpperCase() + f.slice(1) : f;
}

// Texto da observação: o que a mentorada trouxe, por assunto (sem o nome dela e sem próximos passos).
export function observacaoDoEncontro(texto: string, mentorada?: string): string | null {
  const { pontos } = pontosDaMentorada(texto, mentorada);
  if (!pontos.length) {
    // Sem tópicos da mentorada: fica só o começo do Resumo.
    const r = resumoDasAnotacoes(texto, 600);
    return r ? semNome(r.replace(/^RESUMO\n?/, "").trim(), mentorada) : null;
  }
  return pontos.map(p => `${p.rotulo}: ${p.frases.map(f => semNome(f, mentorada)).join(" ")}`).join("\n\n");
}

// Código do "leitor" que fica no Google da dona da agenda (Apps Script publicado como App da Web).
// Ele só devolve o texto de documentos com "Gemini" no nome, e só para quem manda a chave certa.
export function codigoDoLeitor(chave: string) {
  return `// Leitor das "Anotações do Gemini" para o Painel Turney.
// Só devolve o texto de documentos com "Gemini" no nome, e só para o painel (que tem a chave abaixo).
const CHAVE = "${chave}";

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.chave !== CHAVE) return responder({ erro: "chave" });
  if (p.teste) return responder({ ok: true });
  try {
    const doc = DocumentApp.openById(String(p.id || ""));
    const nome = doc.getName();
    if (!/gemini/i.test(nome)) return responder({ erro: "nao_e_gemini" });
    let texto = doc.getBody().getText();
    const fim = texto.search(/\\n[^\\n]{0,4}Transcri/);
    if (fim > 0) texto = texto.slice(0, fim);
    return responder({ titulo: nome, texto: texto.slice(0, 30000) });
  } catch (err) {
    return responder({ erro: "nao_abriu" });
  }
}

function responder(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
`;
}

// Conta pessoal: script.google.com/macros/s/…/exec · Google Workspace: script.google.com/a/macros/<domínio>/s/…/exec
export const ehEnderecoDoLeitor = (url: string) => /^https:\/\/script\.google\.com\/(a\/macros\/[^/\s]+|macros)\/s\/[\w-]+\/exec$/.test(url.trim());
