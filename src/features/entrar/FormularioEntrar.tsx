"use client";

import { useActionState, useEffect, useRef, useState } from "react";

import { Button } from "@/ui/Button";
import { TextField } from "@/ui/Field";

import { entrar } from "./actions";
import { ESTADO_ENTRAR_INICIAL, type EstadoEntrar } from "./estado";

/**
 * Login form (spec AC-11). The Server Action returns app-owned messages only;
 * the password is never returned, so it is never rendered back (the form
 * resets after each submit). The e-mail is refilled from the state.
 *
 * The failure is shown as the error of the field to fix (e-mail for a rejected
 * input, password otherwise), so `aria-invalid`/`aria-describedby` tie it to the
 * field and its own `role="alert"` announces it. A repeated identical failure is
 * announced again: the message is hidden while a submit is pending and rendered
 * under a key that changes on every submission, so the live region gets new content.
 */
export function FormularioEntrar() {
  // Counts submissions. Local to the form: the action state stays as the action returns it.
  const [tentativa, setTentativa] = useState(0);
  // The password is visible only until the next submission (a new attempt resets it).
  const [visivelNaTentativa, setVisivelNaTentativa] = useState<number | null>(null);
  const formulario = useRef<HTMLFormElement>(null);
  const alternar = useRef<HTMLButtonElement>(null);

  const [estado, acao, pendente] = useActionState(
    async (anterior: EstadoEntrar, dados: FormData) => {
      setTentativa((n) => n + 1);
      return entrar(anterior, dados);
    },
    ESTADO_ENTRAR_INICIAL,
  );

  const senhaVisivel = visivelNaTentativa === tentativa;
  const mensagem = estado.tipo === "erro" && !pendente ? estado.mensagem : "";
  const erro = mensagem === "" ? undefined : <span key={tentativa}>{mensagem}</span>;
  const erroNoEmail = estado.tipo === "erro" && estado.causa === "validacao";

  // Focus the first field to fix: e-mail for a rejected input, otherwise the password.
  useEffect(() => {
    if (estado.tipo !== "erro") return;
    const nome = estado.causa === "validacao" ? "email" : "senha";
    const campo = formulario.current?.elements.namedItem(nome);
    if (campo instanceof HTMLInputElement) campo.focus();
  }, [estado]);

  // `TextField` owns the generated id of its input, so the toggle learns it from the DOM.
  useEffect(() => {
    const campo = formulario.current?.elements.namedItem("senha");
    if (campo instanceof HTMLInputElement) alternar.current?.setAttribute("aria-controls", campo.id);
  }, []);

  return (
    <form ref={formulario} action={acao} className="flex flex-col gap-4">
      <TextField
        label="E-mail"
        name="email"
        type="email"
        autoComplete="username"
        required
        maxLength={254}
        defaultValue={estado.tipo === "erro" ? estado.email : ""}
        key={estado.tipo === "erro" ? `email-${estado.email}` : "email"}
        error={erroNoEmail ? erro : undefined}
      />

      <div className="flex flex-col gap-1.5">
        <TextField
          label="Senha"
          name="senha"
          type={senhaVisivel ? "text" : "password"}
          autoComplete="current-password"
          required
          maxLength={256}
          error={erroNoEmail ? undefined : erro}
        />
        <button
          ref={alternar}
          type="button"
          aria-pressed={senhaVisivel}
          onClick={() => setVisivelNaTentativa(senhaVisivel ? null : tentativa)}
          className="self-start text-[13.5px] font-bold text-brand underline"
        >
          {senhaVisivel ? "Ocultar senha" : "Mostrar senha"}
        </button>
      </div>

      <Button type="submit" variant="primary" pending={pendente}>
        Entrar
      </Button>

      <p className="text-[13.5px] text-ink-3">
        Acesso restrito. As ações ficam registradas com seu nome.
      </p>
      <details className="text-[13.5px] text-ink-2">
        <summary className="cursor-pointer font-bold">Esqueci minha senha</summary>
        <p className="mt-2">Fale com o administrador do painel para redefinir sua senha.</p>
      </details>
    </form>
  );
}
