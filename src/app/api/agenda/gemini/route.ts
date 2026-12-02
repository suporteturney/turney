import { NextResponse } from "next/server";
import { exigirUsuario, semPermissao } from "@/lib/auth";
import { registrarAtividade } from "@/lib/atividade";
import { codigoDoLeitor, ehEnderecoDoLeitor } from "@/lib/gemini-resumo";
import { chaveDoLeitor, salvarLeitor, testarLeitor } from "@/lib/gemini-servidor";
import { sincronizarAgendas } from "@/lib/agenda-servidor";

export const maxDuration = 60;

// Código do leitor (com a chave) para colar no Apps Script.
export async function POST() {
  const usuario = await exigirUsuario();
  const negado = semPermissao(usuario, "equipe");
  if (negado) return negado;
  const chave = (await chaveDoLeitor(true))!;
  return NextResponse.json({ codigo: codigoDoLeitor(chave) });
}

// Salva (e testa) o endereço do leitor publicado; depois já lê a agenda.
export async function PUT(req: Request) {
  const usuario = await exigirUsuario();
  const negado = semPermissao(usuario, "equipe");
  if (negado) return negado;
  const b = await req.json().catch(() => ({}));
  const url = String(b.url ?? "").trim();
  if (!ehEnderecoDoLeitor(url)) {
    return NextResponse.json({ erro: "Cole o URL do App da Web: começa com https://script.google.com/ e termina com /exec." }, { status: 400 });
  }
  const chave = await chaveDoLeitor();
  if (!chave) return NextResponse.json({ erro: "Clique em \"Mostrar o código do leitor\" primeiro." }, { status: 400 });
  try {
    await testarLeitor({ url, chave });
  } catch (e) {
    return NextResponse.json({ erro: (e as Error).message }, { status: 400 });
  }
  await salvarLeitor(url, usuario.nome);
  await registrarAtividade(usuario, { acao: "editou", entidade: "configuracao", resumo: "Ligou o leitor das Anotações do Gemini (resumos dos encontros)" });
  const r = await sincronizarAgendas({ forcar: true });
  return NextResponse.json({ ok: true, resumos: r.resumos ?? 0, aplicados: r.aplicados.length });
}

export async function DELETE() {
  const usuario = await exigirUsuario();
  const negado = semPermissao(usuario, "equipe");
  if (negado) return negado;
  await salvarLeitor(null, usuario.nome);
  await registrarAtividade(usuario, { acao: "editou", entidade: "configuracao", resumo: "Desligou o leitor das Anotações do Gemini" });
  return NextResponse.json({ ok: true });
}
