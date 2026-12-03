"use client";

import { useActionState, useId, useState } from "react";

import { Button } from "@/ui/Button";
import { Icon } from "@/ui/Icon";
import { TextField } from "@/ui/Field";

import { entrarComGoogle, entrarComSenha } from "./actions";
import { ESTADO_ENTRAR_INICIAL, type EstadoEntrar } from "./estado";
import { GoogleLogo } from "./GoogleLogo";

const MSG_ESQUECI = "Fale com o administrador do painel para redefinir sua senha.";

const CLASSES_SENHA =
  "w-full rounded-10 border bg-white py-2.5 pr-11 pl-3 text-[15px] text-ink disabled:opacity-50";

/**
 * Sign-in form (login e-mail/senha spec AC-12 to AC-15; staff login spec AC-18, AC-19).
 * E-mail and password on top, "ou", then the Google button. In `api` mode the Google
 * button starts the Google flow (the Server Action redirects the browser to Google); in
 * demo mode it signs in the fictional manager without contacting Google.
 *
 * Two forms share one "pending" state: while either runs, both buttons ignore clicks
 * (and Enter, which goes through the submit button), so there is no double submit and no
 * Google flow in parallel. E-mail and password are controlled: React 19 resets uncontrolled
 * fields after an action, and a controlled e-mail keeps its value (its `value` attribute is
 * the reset target). After any failure the password is cleared and the e-mail stays. The
 * password never comes back in the action state, which is app-owned text only.
 *
 * The message is hidden while a submit is pending and rendered under a key that changes on
 * every submission, so an identical failure is announced again by its own `role="alert"`
 * (the only live region of the form).
 */
export function FormularioEntrar({
  modo,
  estadoInicial = ESTADO_ENTRAR_INICIAL,
}: {
  modo: "api" | "demo";
  estadoInicial?: EstadoEntrar;
}) {
  const idSenha = useId();
  const idAjuda = `${idSenha}-ajuda`;
  // Counts submissions. Local to the form: the action states stay as the actions return them.
  const [tentativa, setTentativa] = useState(0);
  const [ultimo, setUltimo] = useState<"senha" | "google">("google");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [senhaVisivel, setSenhaVisivel] = useState(false);
  const [ajudaAberta, setAjudaAberta] = useState(false);

  const [estadoSenha, acaoSenha, pendenteSenha] = useActionState(
    async (anterior: EstadoEntrar, dados: FormData) => {
      setTentativa((n) => n + 1);
      setUltimo("senha");
      const proximo = await entrarComSenha(anterior, dados);
      // Every return is a failure (success redirects): the password never survives it.
      setSenha("");
      return proximo;
    },
    ESTADO_ENTRAR_INICIAL,
  );
  const [estadoGoogle, acaoGoogle, pendenteGoogle] = useActionState(
    async (_anterior: EstadoEntrar) => {
      setTentativa((n) => n + 1);
      setUltimo("google");
      return entrarComGoogle();
    },
    estadoInicial,
  );

  const pendente = pendenteSenha || pendenteGoogle;
  const atual = ultimo === "senha" ? estadoSenha : estadoGoogle;
  const mensagem = atual.tipo === "erro" && !pendente ? atual.mensagem : "";
  const campoInvalido = atual.tipo === "erro" && !pendente ? atual.campo : undefined;

  return (
    <div className="flex flex-col gap-4">
      {mensagem === "" ? null : (
        <p key={tentativa} role="alert" className="text-[14.5px] font-semibold text-warn">
          {mensagem}
        </p>
      )}

      <form action={acaoSenha} noValidate className="flex flex-col gap-4">
        <TextField
          label="E-mail"
          name="email"
          type="email"
          autoComplete="username"
          required
          placeholder="ana.souza@portoalegre.rs.gov.br"
          value={email}
          onChange={(evento) => setEmail(evento.target.value)}
          aria-invalid={campoInvalido === "email" ? true : undefined}
        />

        <div className="flex flex-col gap-1.5">
          <div className="flex items-baseline justify-between gap-3">
            <label htmlFor={idSenha} className="text-[14px] font-bold">
              Senha
            </label>
            <button
              type="button"
              aria-expanded={ajudaAberta}
              aria-controls={idAjuda}
              onClick={() => setAjudaAberta((aberta) => !aberta)}
              className="cursor-pointer text-[13px] font-semibold text-brand underline-offset-2 hover:underline"
            >
              Esqueci minha senha
            </button>
          </div>
          <div className="relative">
            <input
              id={idSenha}
              name="senha"
              type={senhaVisivel ? "text" : "password"}
              autoComplete="current-password"
              required
              value={senha}
              onChange={(evento) => setSenha(evento.target.value)}
              aria-invalid={campoInvalido === "senha" ? true : undefined}
              className={`${CLASSES_SENHA} ${campoInvalido === "senha" ? "border-warn" : "border-line-2"}`}
            />
            <button
              type="button"
              aria-pressed={senhaVisivel}
              aria-label={senhaVisivel ? "Ocultar senha" : "Mostrar senha"}
              onClick={() => setSenhaVisivel((visivel) => !visivel)}
              className="absolute inset-y-0 right-0 flex w-10 cursor-pointer items-center justify-center text-ink-3 hover:text-ink"
            >
              <Icon name="eye" size={18} />
            </button>
          </div>
          {ajudaAberta ? (
            <p id={idAjuda} className="text-[13.5px] text-ink-3">
              {MSG_ESQUECI}
            </p>
          ) : null}
        </div>

        <Button
          type="submit"
          variant="primary"
          size="lg"
          pending={pendenteSenha}
          softDisabled={pendenteGoogle}
          className="w-full"
        >
          Entrar
        </Button>
      </form>

      <div aria-hidden="true" className="flex items-center gap-3 text-[13.5px] text-ink-3">
        <span className="h-px flex-1 bg-line-2" />
        ou
        <span className="h-px flex-1 bg-line-2" />
      </div>

      <form action={acaoGoogle}>
        <Button
          type="submit"
          variant="ghost"
          pending={pendenteGoogle}
          softDisabled={pendenteSenha}
          className="w-full gap-2.5 bg-white font-[Roboto,Arial,sans-serif] font-medium text-[#1F1F1F] shadow-[inset_0_0_0_1px_#747775] hover:bg-[#F8FAFA]"
          size="lg"
        >
          {modo === "demo" ? (
            "Entrar (demonstração)"
          ) : (
            <>
              {pendenteGoogle ? null : <GoogleLogo />}
              Continuar com o Google
            </>
          )}
        </Button>
      </form>

      <p className="mt-4 flex items-start gap-2 text-[13.5px] leading-[1.45] text-ink-3">
        <Icon name="lock" size={16} className="mt-px shrink-0" />
        <span>Acesso restrito a servidores autorizados. As ações ficam registradas com seu nome.</span>
      </p>
    </div>
  );
}
