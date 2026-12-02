"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import a from "./agendas.module.css";
import g from "./gemini.module.css";

export type ResumoItem = { id: string; mentorada: string; titulo: string; data: string; tipo: string; situacao: string; detalhe: string | null };

const SITUACAO: Record<string, string> = { lancado: "Lançado", sem_resumo: "Sem resumo", erro: "Não abriu", lendo: "Lendo" };
const dataBr = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");

async function enviar(method: string, body?: unknown) {
  const res = await fetch("/api/agenda/gemini", { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.erro ?? "Não foi possível. Tente de novo.");
  return j;
}

export default function ResumosGemini({ ligado, contagem, recentes }: {
  ligado: boolean; contagem: Record<string, number>; recentes: ResumoItem[];
}) {
  const router = useRouter();
  const [codigo, setCodigo] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [url, setUrl] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [msg, setMsg] = useState<{ txt: string; erro?: boolean } | null>(null);
  const [passos, setPassos] = useState(!ligado);

  async function acao(fn: () => Promise<string>) {
    setOcupado(true); setMsg(null);
    try { setMsg({ txt: await fn() }); router.refresh(); } catch (e) { setMsg({ txt: (e as Error).message, erro: true }); }
    setOcupado(false);
  }
  const mostrarCodigo = () => acao(async () => { const r = await enviar("POST"); setCodigo(r.codigo); return "Código pronto: copie e siga os passos."; });
  async function copiar() {
    if (!codigo) return;
    await navigator.clipboard.writeText(codigo).catch(() => {});
    setCopiado(true); setTimeout(() => setCopiado(false), 2500);
  }
  const salvar = (e: React.FormEvent) => {
    e.preventDefault();
    acao(async () => {
      const r = await enviar("PUT", { url });
      setUrl(""); setCodigo(null); setPassos(false);
      return `Leitor ligado. ${r.resumos ? `${r.resumos} ${r.resumos === 1 ? "anotação lida" : "anotações lidas"} agora` : "Nenhuma anotação nova agora"}${r.aplicados ? `; ${r.aplicados} ${r.aplicados === 1 ? "data marcada" : "datas marcadas"} na jornada` : ""}. O restante entra nas próximas leituras da agenda.`;
    });
  };
  const desligar = () => { if (window.confirm("Desligar a leitura dos resumos do Gemini? O que já foi lançado continua nas observações.")) acao(async () => { await enviar("DELETE"); return "Leitor desligado."; }); };

  const lancados = contagem.lancado ?? 0, falhas = (contagem.erro ?? 0) + (contagem.sem_resumo ?? 0);

  return (
    <section className={`${a.bloco} ${g.bloco}`}>
      <h2 className={a.titulo}>Resumos dos encontros (Anotações do Gemini)</h2>
      <p className={a.nota} style={{ marginTop: 0 }}>
        Onboardings e encontros individuais da agenda que já aconteceram entram sozinhos no cadastro da mentorada:
        a <b>data do Onboarding</b> na Jornada (quando estava vazia) e, se o Google Meet anexou as <b>Anotações do Gemini</b>,
        uma <b>observação</b> só com o que a mentorada trouxe (área e objetivo, modelo de trabalho, onde mora e países,
        salário, idiomas, candidaturas, rotina e pontos de atenção), sem repetir o nome dela. Explicações da equipe, próximos passos e a transcrição não entram.
      </p>

      <div className={a.item}>
        <div className={a.itemTopo}>
          <span className={`${a.status} ${ligado ? a.sOk : a.sPausa}`} aria-hidden="true" />
          <div className={a.itemNome}>
            <b>{ligado ? "Leitor ligado" : "Leitor ainda não ligado"}</b>
            <small>
              {ligado ? `${lancados} ${lancados === 1 ? "resumo lançado" : "resumos lançados"}${falhas ? ` · ${falhas} sem resumo ou sem acesso` : ""}`
                : "Sem o leitor, só a data do onboarding entra. Para os resumos, siga os passos abaixo (uma vez só)."}
            </small>
          </div>
          <div className={a.itemAcoes}>
            {ligado && <button className={a.btnMini} onClick={() => setPassos(p => !p)}>{passos ? "Esconder passos" : "Trocar o leitor"}</button>}
            {ligado && <button className={a.btnPerigo} onClick={desligar} disabled={ocupado}>Desligar</button>}
          </div>
        </div>
      </div>
      {msg && <p className={msg.erro ? a.msgErro : a.msgOk} role={msg.erro ? "alert" : "status"}>{msg.txt}</p>}

      {passos && (
        <div className={g.passosWrap}>
          <ol className={a.passos}>
            <li>Clique em <b>Mostrar o código do leitor</b> e depois em <b>Copiar código</b>.</li>
            <li>Abra <b>script.google.com</b> logada na conta Google da agenda (a mesma das reuniões) e clique em <b>Novo projeto</b>.</li>
            <li>Apague o que estiver escrito, cole o código e clique no disquete (<b>Salvar</b>). Dê o nome “Leitor Painel Turney”.</li>
            <li>Clique em <b>Implantar › Nova implantação</b>. Na engrenagem, escolha <b>App da Web</b>. Em “Executar como”, deixe <b>Eu</b>; em “Quem pode acessar”, escolha <b>Qualquer pessoa</b>. Clique em <b>Implantar</b>.</li>
            <li>O Google vai pedir autorização: clique em <b>Autorizar acesso</b>, escolha a sua conta e permita (se aparecer “app não verificado”, clique em <b>Avançado</b> › <b>Acessar Leitor Painel Turney</b>). O leitor só lê documentos com “Gemini” no nome.</li>
            <li>Copie o <b>URL do App da Web</b> (termina com <b>/exec</b>), cole aqui embaixo e clique em <b>Salvar e testar</b>.</li>
          </ol>
          {!codigo
            ? <button className={a.btn} onClick={mostrarCodigo} disabled={ocupado}>Mostrar o código do leitor</button>
            : (
              <div className={g.codigo}>
                <textarea readOnly value={codigo} rows={8} aria-label="Código do leitor" onFocus={e => e.currentTarget.select()} />
                <button className={a.btnPrim} onClick={copiar}>{copiado ? "Copiado!" : "Copiar código"}</button>
                <small>Esse código tem a chave do painel: não mande por WhatsApp nem e-mail.</small>
              </div>
            )}
          <form className={a.form} onSubmit={salvar} style={{ marginTop: 12 }}>
            <label className={a.campo}>URL do App da Web
              <input value={url} onChange={e => setUrl(e.target.value)} placeholder="https://script.google.com/macros/s/…/exec" autoComplete="off" spellCheck={false} required />
            </label>
            <button className={a.btnPrim} disabled={ocupado || !url.trim()}>{ocupado ? "Testando…" : "Salvar e testar"}</button>
          </form>
        </div>
      )}

      {recentes.length > 0 && (
        <>
          <h3 className={g.sub}>Últimos encontros lidos</h3>
          <ul className={g.lista}>
            {recentes.map(r => (
              <li key={r.id}>
                <span className={`${g.sit} ${g[`s_${r.situacao}`] ?? ""}`}>{SITUACAO[r.situacao] ?? r.situacao}</span>
                <div>
                  <b>{r.mentorada}</b>
                  <small>{r.tipo === "onboarding" ? "Onboarding" : "Encontro individual"} · {dataBr(r.data)}{r.detalhe ? ` · ${r.detalhe}` : ""}</small>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
