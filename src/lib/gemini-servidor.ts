import "server-only";
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { observacaoDoEncontro } from "@/lib/gemini-resumo";

// Leitor das "Anotações do Gemini": um Apps Script publicado no Google da dona da agenda.
// O painel guarda o endereço dele e uma chave; o código do leitor (com a chave) é mostrado em Administração › Agendas.

const CHAVE_LEITOR = "gemini_leitor"; // { url }
const CHAVE_SEGREDO = "gemini_chave";

export type Leitor = { url: string; chave: string };

export async function chaveDoLeitor(criar = false): Promise<string | null> {
  const c = await prisma.configuracao.findUnique({ where: { chave: CHAVE_SEGREDO } }).catch(() => null);
  if (c?.valor) return c.valor;
  if (!criar) return null;
  const nova = randomBytes(24).toString("base64url");
  await prisma.configuracao.upsert({ where: { chave: CHAVE_SEGREDO }, update: {}, create: { chave: CHAVE_SEGREDO, valor: nova } });
  return (await prisma.configuracao.findUnique({ where: { chave: CHAVE_SEGREDO } }))!.valor;
}

export async function leitorGemini(): Promise<Leitor | null> {
  const [c, chave] = await Promise.all([prisma.configuracao.findUnique({ where: { chave: CHAVE_LEITOR } }).catch(() => null), chaveDoLeitor()]);
  if (!c || !chave) return null;
  try {
    const { url } = JSON.parse(c.valor) as { url: string };
    return url ? { url, chave } : null;
  } catch { return null; }
}

export async function salvarLeitor(url: string | null, por: string) {
  if (!url) { await prisma.configuracao.deleteMany({ where: { chave: CHAVE_LEITOR } }); return; }
  const valor = JSON.stringify({ url });
  await prisma.configuracao.upsert({ where: { chave: CHAVE_LEITOR }, update: { valor, atualizadaPor: por }, create: { chave: CHAVE_LEITOR, valor, atualizadaPor: por } });
}

async function chamar(leitor: Leitor, params: Record<string, string>): Promise<Record<string, unknown>> {
  const u = new URL(leitor.url);
  u.searchParams.set("chave", leitor.chave);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  const r = await fetch(u, { redirect: "follow", cache: "no-store", signal: AbortSignal.timeout(25_000) });
  if (!r.ok) throw new Error(`O leitor respondeu com erro (${r.status}).`);
  const j = await r.json().catch(() => null);
  if (!j || typeof j !== "object") {
    throw new Error("O leitor pediu login. Na publicação do App da Web, \"Quem pode acessar\" precisa ser \"Qualquer pessoa\".");
  }
  return j as Record<string, unknown>;
}

// Confere se o leitor responde com a chave certa (usado ao salvar o endereço).
export async function testarLeitor(leitor: Leitor) {
  const j = await chamar(leitor, { teste: "1" });
  if (j.erro === "chave") throw new Error("O leitor respondeu, mas a chave não confere. Copie o código de novo (ele mudou?) e publique uma nova versão.");
  if (!j.ok) throw new Error("O leitor respondeu de um jeito inesperado. Confira se colou o código inteiro.");
}

const ERROS: Record<string, string> = {
  chave: "chave do leitor não confere",
  nao_e_gemini: "o anexo não é um documento do Gemini",
  nao_abriu: "o Google não deixou abrir o documento (sem acesso?)",
};

// O que a mentorada trouxe no encontro, tirado do documento do Gemini (ou o motivo de não ter conseguido).
export async function resumoDoDocumento(leitor: Leitor, documento: string, mentorada: string): Promise<{ resumo: string | null; erro?: string }> {
  try {
    const j = await chamar(leitor, { id: documento });
    if (typeof j.erro === "string") return { resumo: null, erro: ERROS[j.erro] ?? j.erro };
    const texto = typeof j.texto === "string" ? j.texto : "";
    return { resumo: observacaoDoEncontro(texto, mentorada) };
  } catch (e) {
    return { resumo: null, erro: (e as Error).message };
  }
}
