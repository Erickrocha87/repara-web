"use client";

import { useActionState, useEffect, useId, useRef, useState, type ReactNode } from "react";

import { MapaDaEntrada } from "@/features/entrar/MapaDaEntrada";
import { formatarDataHora } from "@/lib/format/datas";
import type { ConsultaConvite } from "@/server/painel/dominio";
import { Aviso } from "@/ui/Aviso";
import { Button } from "@/ui/Button";
import { cn } from "@/ui/cn";
import { classesDoControle } from "@/ui/Field";
import { Icon } from "@/ui/Icon";
import { MarcaRepara } from "@/ui/MarcaRepara";

import { aceitarConvite, consultarConvite } from "./actions";
import {
  bytesUtf8,
  ESTADO_ACEITE_INICIAL,
  ROTULO_DO_PAPEL_CONVITE,
  SENHA_MAX_BYTES,
  SENHA_MIN_BYTES,
  type EstadoAceite,
  type EstadoConsulta,
} from "./estado";

/** Where the token waits while this tab is open (a reload must not lose it). */
export const CHAVE_TOKEN_DA_ABA = "repara.convite";

/**
 * The link's token: taken out of the URL fragment and erased from the address bar and history
 * (`replaceState`, so it does not stay visible, in a screenshot or in the history), and kept in
 * this tab only (`sessionStorage`, gone when the tab closes) so a reload still works. Without a
 * fragment, the one this tab kept.
 */
function lerTokenDoLink(): string | undefined {
  const fragmento = window.location.hash.slice(1);
  if (fragmento !== "") {
    window.history.replaceState(null, "", window.location.pathname);
    try {
      window.sessionStorage.setItem(CHAVE_TOKEN_DA_ABA, fragmento);
    } catch {
      // Storage refused (private mode): the page still works until a reload.
    }
    return fragmento;
  }
  try {
    return window.sessionStorage.getItem(CHAVE_TOKEN_DA_ABA) ?? undefined;
  } catch {
    return undefined;
  }
}

/** The token is used (or useless): nothing of it stays in the tab. */
export function esquecerTokenDoLink(): void {
  try {
    window.sessionStorage.removeItem(CHAVE_TOKEN_DA_ABA);
  } catch {
    // Nothing to forget.
  }
}

type Tela = { tipo: "carregando" } | (EstadoConsulta & { token?: string });

/** "até 06/12 às 01:14", from the expiry; `undefined` when unknown or unreadable. */
export function validadeDoLink(expiraEm: string | undefined): string | undefined {
  const texto = expiraEm === undefined ? undefined : formatarDataHora(expiraEm);
  if (texto === undefined) return undefined;
  const [data, hora] = texto.split(" ");
  return `até ${data?.slice(0, 5)} às ${hora}`;
}

/**
 * The staff link page (spec 2026-12-04-acesso-por-convite, P3; design "Página do convite",
 * approved 2026-12-05): the brand panel of the sign-in screen with the three steps on one side,
 * and on the other the invitation (or new-password link) with the masked e-mail, the new password
 * twice with its rules ticked as they are met, and the way in. A link that cannot be used shows
 * one message for every cause and no form.
 */
export function TelaConvite() {
  const [tela, setTela] = useState<Tela>({ tipo: "carregando" });
  // Read once: the fragment is erased right after, and React may run the effect twice
  // (development Strict Mode); the ref survives that and keeps the token for the second run.
  const lido = useRef<{ token: string | undefined } | null>(null);

  useEffect(() => {
    lido.current ??= { token: lerTokenDoLink() };
    const { token } = lido.current;
    // No link at all (the address typed or a bookmark): this page has nothing to show; the person
    // most likely has a password already.
    if (token === undefined) {
      window.location.replace("/entrar");
      return;
    }
    let ativo = true;
    void consultarConvite(token).then((estado) => {
      if (estado.tipo === "invalido") esquecerTokenDoLink();
      if (ativo) setTela({ ...estado, token });
    });
    return () => {
      ativo = false;
    };
  }, []);

  return (
    <main className="flex min-h-screen flex-col bg-white lg:flex-row">
      <PainelDeBoasVindas />
      <div className="order-1 flex flex-1 flex-col justify-center gap-6 px-8 py-12 lg:order-2 lg:w-[600px] lg:flex-none lg:px-[88px] lg:py-14">
        {/* The brand above the content, as on the sign-in screen. */}
        <div className="mb-3 flex items-center gap-3">
          <MarcaRepara size={40} />
          <span className="text-[24px] font-extrabold tracking-[-0.03em] text-ink">Repara</span>
        </div>
        <Conteudo tela={tela} />
      </div>
    </main>
  );
}

/** The sign-in screen's brand panel, with the three steps of an invitation. */
function PainelDeBoasVindas() {
  const passos: readonly { texto: ReactNode; atual: boolean }[] = [
    { texto: <><strong>Crie sua senha</strong> nesta página.</>, atual: true },
    { texto: "Você entra direto, sem outro login.", atual: false },
    { texto: "Depois, entre sempre com este e-mail e a senha.", atual: false },
  ];
  return (
    <div className="relative order-2 flex min-h-[420px] flex-col justify-end gap-12 overflow-hidden bg-brand-deep px-8 py-12 text-white lg:order-1 lg:min-h-0 lg:flex-1 lg:px-16 lg:py-14">
      <MapaDaEntrada />
      <div className="relative flex max-w-[520px] flex-col gap-7">
        <p className="text-[36px] leading-[1.1] font-extrabold tracking-[-0.03em] text-balance lg:text-[40px]">
          Bem-vindo ao painel da prefeitura.
        </p>
        <ol className="flex flex-col gap-4">
          {passos.map((passo, indice) => (
            <li key={indice} className="flex items-start gap-3.5">
              <span
                aria-hidden="true"
                className={cn(
                  "flex size-[30px] shrink-0 items-center justify-center rounded-full font-extrabold",
                  passo.atual ? "bg-sun text-brand-deep" : "border-2 border-white/50",
                )}
              >
                {indice + 1}
              </span>
              <span className={cn("pt-[3px] text-[17px] leading-[1.5]", !passo.atual && "text-white/85")}>
                {passo.texto}
              </span>
            </li>
          ))}
        </ol>
      </div>
      <p className="relative text-[14px] text-white/70">
        Acesso só por convite de um administrador. As ações ficam registradas com seu nome.
      </p>
    </div>
  );
}

function Indisponivel({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <div role="alert" className="flex flex-col gap-4">
      <div className="flex size-[52px] items-center justify-center rounded-14 bg-erro-bg text-erro-ink">
        <Icon name="alert" size={26} />
      </div>
      <h1 className="text-[34px] leading-[1.12] font-extrabold tracking-[-0.03em] text-ink">{titulo}</h1>
      <p className="text-[16.5px] leading-[1.55] text-ink-2">{texto}</p>
      <a href="/entrar" className="text-[15.5px] font-bold text-brand-ink underline-offset-2 hover:underline">
        Já tenho senha: ir para a tela de entrada
      </a>
    </div>
  );
}

function Conteudo({ tela }: { tela: Tela }) {
  if (tela.tipo === "carregando") {
    return (
      <p role="status" className="text-[15.5px] text-ink-2">
        Conferindo o link…
      </p>
    );
  }
  if (tela.tipo === "invalido") {
    return <Indisponivel titulo="Este link não funciona mais" texto={tela.mensagem} />;
  }
  if (tela.tipo === "erro") {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-[34px] leading-[1.12] font-extrabold tracking-[-0.03em] text-ink">
          Não foi possível conferir o link
        </h1>
        <Aviso variante="erro" role="alert" className="font-semibold">
          {tela.mensagem}
        </Aviso>
        <p className="text-[14.5px] text-ink-2">
          O link continua guardado no seu e-mail: abra-o de novo daqui a pouco.
        </p>
      </div>
    );
  }
  return <FormularioSenha token={tela.token ?? ""} convite={tela.convite} />;
}

function Regra({ ok, children }: { ok: boolean; children: ReactNode }) {
  return (
    <li className={cn("flex items-center gap-2.5 text-[14.5px]", ok ? "text-situacao-resolvida-fg" : "text-ink-2")}>
      <span
        aria-hidden="true"
        className={cn(
          "flex size-5 shrink-0 items-center justify-center rounded-full text-white",
          ok ? "bg-brand" : "bg-line-2",
        )}
      >
        {ok ? <Icon name="check" size={12} /> : null}
      </span>
      <span>
        {children}
        <span className="sr-only">{ok ? " (cumprido)" : " (falta)"}</span>
      </span>
    </li>
  );
}

function FormularioSenha({ token, convite }: { token: string; convite: ConsultaConvite }) {
  const [senha, setSenha] = useState("");
  const [confirmacao, setConfirmacao] = useState("");
  const [visivel, setVisivel] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const emEnvio = useRef(false);
  const idSenha = useId();
  const idConfirmacao = useId();
  const idRegras = useId();

  const [estado, acao, pendente] = useActionState(
    async (anterior: EstadoAceite, dados: FormData): Promise<EstadoAceite> => {
      if (emEnvio.current) return anterior;
      emEnvio.current = true;
      setTentativa((n) => n + 1);
      // A link works once: it leaves the tab as it is used, and comes back only if the server
      // answered something other than "this link is gone" (so a reload can retry).
      esquecerTokenDoLink();
      try {
        const novo = await aceitarConvite(anterior, dados);
        if (novo.tipo === "erro" && novo.invalido !== true) {
          try {
            window.sessionStorage.setItem(CHAVE_TOKEN_DA_ABA, token);
          } catch {
            // Storage refused: only a reload is affected.
          }
        }
        return novo;
      } finally {
        emEnvio.current = false;
      }
    },
    ESTADO_ACEITE_INICIAL,
  );

  const novaSenha = convite.tipo === "REDEFINICAO";
  const bytes = bytesUtf8(senha);
  const longaDemais = bytes > SENHA_MAX_BYTES;
  const okTamanho = bytes >= SENHA_MIN_BYTES && !longaDemais;
  const okIguais = senha !== "" && senha === confirmacao;
  const podeEnviar = okTamanho && okIguais;
  const erro = estado.tipo === "erro" && !pendente ? estado : undefined;
  const validade = validadeDoLink(convite.expiraEm);

  if (erro?.invalido === true) {
    return <Indisponivel titulo="Este link não funciona mais" texto={erro.mensagem} />;
  }

  return (
    <>
      <div className="flex flex-col gap-2.5">
        <span className="self-start rounded-pill bg-brand-tint px-3 py-1 text-[13px] font-bold text-brand-ink">
          {novaSenha ? "Nova senha" : "Convite"} · {ROTULO_DO_PAPEL_CONVITE[convite.papel]}
        </span>
        <h1 className="text-[34px] leading-[1.1] font-extrabold tracking-[-0.03em] text-ink lg:text-[36px]">
          {novaSenha ? "Crie sua nova senha" : "Crie sua senha"}
        </h1>
        <p className="text-[16px] leading-[1.55] text-ink-2">
          Para entrar como <strong className="text-ink">{convite.emailMascarado}</strong>.
        </p>
      </div>

      {erro ? (
        <Aviso key={tentativa} variante="erro" role="alert" className="font-semibold">
          {erro.mensagem}
        </Aviso>
      ) : null}

      <form action={acao} noValidate className="flex flex-col gap-[18px]">
        <input type="hidden" name="token" value={token} />

        <div className="flex flex-col gap-2">
          <label htmlFor={idSenha} className="text-[14.5px] font-bold">
            Nova senha
          </label>
          <input
            id={idSenha}
            name="senha"
            type={visivel ? "text" : "password"}
            autoComplete="new-password"
            required
            value={senha}
            onChange={(evento) => setSenha(evento.target.value)}
            aria-describedby={idRegras}
            aria-invalid={longaDemais || erro?.campo === "senha" ? true : undefined}
            className={classesDoControle(longaDemais)}
          />
        </div>

        <div className="flex flex-col gap-2">
          <label htmlFor={idConfirmacao} className="text-[14.5px] font-bold">
            Repita a senha
          </label>
          <input
            id={idConfirmacao}
            name="confirmacao"
            type={visivel ? "text" : "password"}
            autoComplete="new-password"
            required
            value={confirmacao}
            onChange={(evento) => setConfirmacao(evento.target.value)}
            aria-describedby={idRegras}
            aria-invalid={erro?.campo === "confirmacao" ? true : undefined}
            className={classesDoControle(false)}
          />
        </div>

        <button
          type="button"
          aria-pressed={visivel}
          onClick={() => setVisivel((v) => !v)}
          className="flex cursor-pointer items-center gap-2 self-start rounded-10 py-1 text-[14.5px] font-semibold text-brand-ink hover:underline"
        >
          <Icon name={visivel ? "eye-off" : "eye"} size={18} />
          {visivel ? "Ocultar senhas" : "Mostrar senhas"}
        </button>

        <ul id={idRegras} aria-label="Requisitos da senha" className="flex flex-col gap-2 rounded-12 bg-canvas px-4 py-3.5">
          <Regra ok={okTamanho}>
            {longaDemais ? `No máximo ${SENHA_MAX_BYTES} caracteres sem acento` : `Pelo menos ${SENHA_MIN_BYTES} caracteres`}
          </Regra>
          <Regra ok={okIguais}>As duas senhas iguais</Regra>
        </ul>

        <Button type="submit" variant="primary" size="lg" pending={pendente} disabled={!podeEnviar} className="w-full">
          {novaSenha ? "Salvar senha e entrar" : "Criar senha e entrar"}
        </Button>
      </form>

      <p className="text-[13.5px] leading-[1.5] text-ink-3">
        O link vale {validade ?? "1 dia"} e funciona uma vez.
      </p>
    </>
  );
}
