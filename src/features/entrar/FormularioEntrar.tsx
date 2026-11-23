"use client";

import { useActionState, useEffect, useRef, useState } from "react";

import { Button } from "@/ui/Button";
import { TextField } from "@/ui/Field";

import { entrar } from "./actions";
import { ESTADO_ENTRAR_INICIAL } from "./estado";

/**
 * Login form (spec AC-11). The Server Action returns app-owned messages only;
 * the password is never returned, so it is never rendered back (the form
 * resets after each submit). The e-mail is refilled from the state.
 */
export function FormularioEntrar() {
  const [estado, acao, pendente] = useActionState(entrar, ESTADO_ENTRAR_INICIAL);
  const [senhaVisivel, setSenhaVisivel] = useState(false);
  const formulario = useRef<HTMLFormElement>(null);

  const mensagem = estado.tipo === "erro" ? estado.mensagem : "";

  // Focus the first field to fix: e-mail for a rejected input, otherwise the password.
  useEffect(() => {
    if (estado.tipo !== "erro") return;
    const nome = estado.causa === "validacao" ? "email" : "senha";
    const campo = formulario.current?.elements.namedItem(nome);
    if (campo instanceof HTMLInputElement) campo.focus();
  }, [estado]);

  return (
    <form ref={formulario} action={acao} className="flex flex-col gap-4">
      <div role="alert" aria-live="assertive" className="text-[14px] font-semibold text-warn">
        {mensagem}
      </div>

      <TextField
        label="E-mail"
        name="email"
        type="email"
        autoComplete="username"
        required
        maxLength={254}
        defaultValue={estado.tipo === "erro" ? estado.email : ""}
        key={estado.tipo === "erro" ? `email-${estado.email}` : "email"}
      />

      <div className="flex flex-col gap-1.5">
        <TextField
          label="Senha"
          name="senha"
          type={senhaVisivel ? "text" : "password"}
          autoComplete="current-password"
          required
          maxLength={256}
        />
        <button
          type="button"
          aria-pressed={senhaVisivel}
          onClick={() => setSenhaVisivel((visivel) => !visivel)}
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
