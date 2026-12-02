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
