"use client";

import { useActionState, useEffect, useRef, useState } from "react";

import { PAPEIS_AUTORIZAVEIS, type PapelAutorizavel } from "@/server/painel/dominio";
import { Button } from "@/ui/Button";
import { Select, TextField } from "@/ui/Field";

import { autorizarServidor } from "./actions";
import { ESTADO_AUTORIZACAO_INICIAL, ROTULO_DO_PAPEL, type EstadoAutorizacao } from "./estado";
import { erroDeEmail, lerPapel } from "./validacao";

const OPCOES_DE_PAPEL = PAPEIS_AUTORIZAVEIS.map((valor) => ({
  value: valor,
  label: ROTULO_DO_PAPEL[valor],
}));

/**
 * "Autorizar servidor" (spec AC-21): e-mail plus role. The role starts at the least privileged
 * one. "Autorizar" is disabled while the e-mail does not follow the backend's rule (the same
 * rule runs again on the server) and while sending, and a second submit in the same tick is
 * ignored. Failures stay on the form: a field error takes focus on that field, the others go to
 * a summary (`role="alert"`) that takes focus. Success clears the e-mail and tells the page
 * (`onSucesso`), which owns the focused notice, because this form's data is refreshed by the
 * action. Reactivation of a deactivated member uses the same form (same e-mail).
 */
export function FormularioAutorizacao({ onSucesso }: { onSucesso: (mensagem: string) => void }) {
  const [email, setEmail] = useState("");
  const [papel, setPapel] = useState<PapelAutorizavel>("SERVIDOR_PUBLICO");
  // Counts submissions: a repeated identical error is a new live-region content.
  const [tentativa, setTentativa] = useState(0);
  const emEnvio = useRef(false);
  const formulario = useRef<HTMLFormElement>(null);
  const resumo = useRef<HTMLDivElement>(null);

  const [estado, acao, pendente] = useActionState(
    async (anterior: EstadoAutorizacao, dados: FormData): Promise<EstadoAutorizacao> => {
      // Same-tick guard: `pendente` only changes on the next render.
      if (emEnvio.current) return anterior;
      emEnvio.current = true;
      setTentativa((n) => n + 1);
      try {
        const novo = await autorizarServidor(anterior, dados);
        if (novo.tipo === "sucesso") {
          setEmail("");
          setPapel("SERVIDOR_PUBLICO");
          onSucesso(novo.mensagem);
        }
        return novo;
      } finally {
        emEnvio.current = false;
      }
    },
    ESTADO_AUTORIZACAO_INICIAL,
  );

  const valido = erroDeEmail(email.trim()) === undefined;
  const erro = estado.tipo === "erro" && !pendente ? estado : undefined;
  const campos = erro?.causa === "campo" ? erro.campos : undefined;

  useEffect(() => {
    if (estado.tipo !== "erro") return;
    if (estado.causa === "campo") {
      const nome = estado.campos.email !== undefined ? "email" : "papel";
      const campo = formulario.current?.querySelector<HTMLElement>(`[name="${nome}"]`);
      if (campo) {
        campo.focus();
        return;
      }
    }
    resumo.current?.focus();
  }, [estado]);

  return (
    <form
      ref={formulario}
      action={acao}
      aria-labelledby="titulo-autorizar"
      className="flex flex-col gap-4 rounded-14 border border-line bg-white p-5"
    >
      <h2 id="titulo-autorizar" className="text-[18px] font-extrabold">
        Autorizar servidor
      </h2>

      {erro && erro.causa !== "campo" ? (
        <div
          key={tentativa}
          ref={resumo}
          role="alert"
          tabIndex={-1}
          className="rounded-10 border border-warn bg-white p-3 text-[14px] font-semibold text-warn"
        >
          <p>{erro.mensagem}</p>
        </div>
      ) : null}

      <div className="grid gap-4 md:grid-cols-[2fr_1fr]">
        <TextField
          label="E-mail da conta Google"
          name="email"
          type="text"
          inputMode="email"
          value={email}
          onChange={(evento) => setEmail(evento.target.value)}
          required
          autoComplete="off"
          spellCheck={false}
          hint="Letras sem acento, números e . _ % + - (até 160 caracteres). Para reativar um servidor desativado, use o mesmo e-mail."
          error={campos?.email}
        />
        <Select
          label="Papel"
          name="papel"
          value={papel}
          onChange={(evento) => setPapel(lerPapel(evento.target.value) ?? "SERVIDOR_PUBLICO")}
          options={OPCOES_DE_PAPEL}
          required
          error={campos?.papel}
        />
      </div>

      <div className="flex justify-end">
        <Button type="submit" variant="primary" disabled={!valido} pending={pendente}>
          Autorizar
        </Button>
      </div>
    </form>
  );
}
