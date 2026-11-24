"use client";

import { useActionState, useEffect, useRef, useState } from "react";

import type { Servidor } from "@/server/painel/dominio";
import { Button } from "@/ui/Button";
import { Dialog } from "@/ui/Dialog";

import { desativarServidor } from "./actions";
import { ESTADO_DESATIVACAO_INICIAL, type EstadoDesativacao } from "./estado";

/**
 * Confirmation of "Desativar" (spec AC-21: the deactivation asks for confirmation). One dialog
 * for the whole list, opened for the chosen member; it names the member and says what happens
 * (access ends and open sessions are revoked). Same behavior as the other panel dialogs: the
 * dialog cannot be closed while the action runs, a second submit in the same tick is ignored,
 * and a failure stays inside it (`role="alert"`, which takes focus). Success closes it and tells
 * the page (`onSucesso`), which owns the focused notice.
 */
export function DialogoDesativar({
  servidor,
  onFechar,
  onSucesso,
}: {
  /** The member being confirmed; the dialog is closed when there is none. */
  servidor: Pick<Servidor, "id" | "nome"> | undefined;
  onFechar: () => void;
  onSucesso: (mensagem: string) => void;
}) {
  // True while the action runs: the dialog must not unmount (and lose the answer) meanwhile.
  const ocupado = useRef(false);
  const fechar = () => {
    if (!ocupado.current) onFechar();
  };
  return (
    <Dialog open={servidor !== undefined} onClose={fechar} title="Desativar servidor">
      {servidor === undefined ? null : (
        <Formulario
          // A new target starts a clean form (no error of the previous one).
          key={servidor.id}
          servidor={servidor}
          onOcupado={(valor) => {
            ocupado.current = valor;
          }}
          onSucesso={onSucesso}
          onCancelar={fechar}
        />
      )}
    </Dialog>
  );
}

function Formulario({
  servidor,
  onOcupado,
  onSucesso,
  onCancelar,
}: {
  servidor: Pick<Servidor, "id" | "nome">;
  onOcupado: (ocupado: boolean) => void;
  onSucesso: (mensagem: string) => void;
  onCancelar: () => void;
}) {
  const [tentativa, setTentativa] = useState(0);
  const emEnvio = useRef(false);
  const resumo = useRef<HTMLDivElement>(null);

  const [estado, acao, pendente] = useActionState(
    async (anterior: EstadoDesativacao, dados: FormData): Promise<EstadoDesativacao> => {
      // Same-tick guard: `pendente` only changes on the next render.
      if (emEnvio.current) return anterior;
      emEnvio.current = true;
      setTentativa((n) => n + 1);
      onOcupado(true);
      try {
        const novo = await desativarServidor(anterior, dados);
        if (novo.tipo === "sucesso") onSucesso(novo.mensagem);
        return novo;
      } finally {
        emEnvio.current = false;
        onOcupado(false);
      }
    },
    ESTADO_DESATIVACAO_INICIAL,
  );

  const erro = estado.tipo === "erro" && !pendente ? estado : undefined;
  useEffect(() => {
    if (estado.tipo === "erro") resumo.current?.focus();
  }, [estado]);

  return (
    <form action={acao} className="flex flex-col gap-4">
      <input type="hidden" name="id" value={servidor.id} />

      {erro ? (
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

      <p className="text-[14.5px] text-ink-2">
        Desativar <strong className="text-ink">{servidor.nome}</strong>? A pessoa perde o acesso ao
        painel e as sessões abertas são encerradas na próxima requisição.
      </p>

      <div className="flex justify-end gap-3 border-t border-line pt-4">
        <Button variant="secondary" onClick={onCancelar}>
          Cancelar
        </Button>
        <Button type="submit" variant="danger" pending={pendente}>
          Desativar
        </Button>
      </div>
    </form>
  );
}
