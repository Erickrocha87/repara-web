"use client";

import { useActionState, useId, useState } from "react";

import { Aviso } from "@/ui/Aviso";
import { Button } from "@/ui/Button";
import { classesDoControle, TextField } from "@/ui/Field";
import { Icon } from "@/ui/Icon";

import { entrarComSenha, entrarNaDemonstracao } from "./actions";
import { ESTADO_ENTRAR_INICIAL, type EstadoEntrar } from "./estado";

/**
 * Sign-in form: e-mail and password only. Staff access is by invitation (spec
 * 2026-12-04-acesso-por-convite, ADR-021): the password is created on the invitation page; there
 * is no Google sign-in in the panel. In demo mode a second button signs in the fictional manager
 * without typing anything.
 *
 * E-mail and password are controlled: React 19 resets uncontrolled fields after an action, and a
 * controlled e-mail keeps its value (its `value` attribute is the reset target). After any failure
 * the password is cleared and the e-mail stays. The password never comes back in the action
 * state, which is app-owned text only. While either action runs, both buttons ignore clicks.
 *
 * The message is hidden while a submit is pending and rendered under a key that changes on
 * every submission, so an identical failure is announced again by its own `role="alert"`
 * (the only live region of the form).
 */
export function FormularioEntrar({ modo }: { modo: "api" | "demo" }) {
  const idSenha = useId();
  // Counts submissions. Local to the form: the action states stay as the actions return them.
  const [tentativa, setTentativa] = useState(0);
  const [ultimo, setUltimo] = useState<"senha" | "demo">("senha");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [senhaVisivel, setSenhaVisivel] = useState(false);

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
  const [estadoDemo, acaoDemo, pendenteDemo] = useActionState(async () => {
    setTentativa((n) => n + 1);
    setUltimo("demo");
    return entrarNaDemonstracao();
  }, ESTADO_ENTRAR_INICIAL);

  const pendente = pendenteSenha || pendenteDemo;
  const atual = ultimo === "senha" ? estadoSenha : estadoDemo;
  const mensagem = atual.tipo === "erro" && !pendente ? atual.mensagem : "";
  const campoInvalido = atual.tipo === "erro" && !pendente ? atual.campo : undefined;

  return (
    <div className="flex flex-col gap-5">
      {mensagem === "" ? null : (
        <Aviso key={tentativa} variante="erro" role="alert" className="font-semibold">
          {mensagem}
        </Aviso>
      )}

      <form action={acaoSenha} noValidate className="flex flex-col gap-5">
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

        <div className="flex flex-col gap-2">
          <label htmlFor={idSenha} className="text-[14.5px] font-bold">
            Senha
          </label>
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
              className={classesDoControle(campoInvalido === "senha", "pr-14")}
            />
            <button
              type="button"
              aria-pressed={senhaVisivel}
              aria-label={senhaVisivel ? "Ocultar senha" : "Mostrar senha"}
              onClick={() => setSenhaVisivel((visivel) => !visivel)}
              className="absolute top-1 right-1 flex size-10 cursor-pointer items-center justify-center rounded-10 text-ink-2 hover:bg-soft hover:text-ink"
            >
              <Icon name={senhaVisivel ? "eye-off" : "eye"} size={20} />
            </button>
          </div>
        </div>

        <Button
          type="submit"
          variant="primary"
          size="lg"
          pending={pendenteSenha}
          softDisabled={pendenteDemo}
          className="w-full"
        >
          Entrar
        </Button>
      </form>

      {modo === "demo" ? (
        <form action={acaoDemo}>
          <Button
            type="submit"
            variant="secondary"
            size="lg"
            pending={pendenteDemo}
            softDisabled={pendenteSenha}
            className="w-full"
          >
            Entrar (demonstração)
          </Button>
        </form>
      ) : null}

      <p className="flex items-start gap-2.5 text-[14px] leading-[1.45] text-ink-3">
        <Icon name="lock" size={16} className="mt-0.5 shrink-0" />
        <span>Acesso só por convite de um administrador. As ações ficam registradas com seu nome.</span>
      </p>
    </div>
  );
}
