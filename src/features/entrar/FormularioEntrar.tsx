"use client";

import { useActionState, useState } from "react";

import { Button } from "@/ui/Button";

import { entrarComGoogle } from "./actions";
import { ESTADO_ENTRAR_INICIAL, type EstadoEntrar } from "./estado";

/**
 * Sign-in form (spec AC-18, AC-19): one button. In `api` mode it starts the Google
 * flow (the Server Action redirects the browser to Google); in demo mode it signs
 * in the fictional manager without contacting Google. There is no password field.
 *
 * The message comes from the action (or, after the Google round trip, from the URL
 * through `estadoInicial`) and is always app-owned pt-BR text. It is hidden while a
 * submit is pending and rendered under a key that changes on every submission, so
 * an identical failure is announced again by its own `role="alert"` (the only live
 * region of the form).
 */
export function FormularioEntrar({
  modo,
  estadoInicial = ESTADO_ENTRAR_INICIAL,
}: {
  modo: "api" | "demo";
  estadoInicial?: EstadoEntrar;
}) {
  // Counts submissions. Local to the form: the action state stays as the action returns it.
  const [tentativa, setTentativa] = useState(0);
  const [estado, acao, pendente] = useActionState(
    async (_anterior: EstadoEntrar) => {
      setTentativa((n) => n + 1);
      return entrarComGoogle();
    },
    estadoInicial,
  );

  const mensagem = estado.tipo === "erro" && !pendente ? estado.mensagem : "";

  return (
    <form action={acao} className="flex flex-col gap-4">
      {mensagem === "" ? null : (
        <p key={tentativa} role="alert" className="text-[14.5px] font-semibold text-warn">
          {mensagem}
        </p>
      )}

      <Button type="submit" variant="primary" pending={pendente}>
        {modo === "demo" ? "Entrar (demonstração)" : "Entrar com Google"}
      </Button>

      <p className="text-[13.5px] text-ink-3">
        Acesso restrito a servidores autorizados. As ações ficam registradas com seu nome.
      </p>
    </form>
  );
}
