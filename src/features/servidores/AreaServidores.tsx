"use client";

import { useEffect, useId, useRef, useState } from "react";

import type { Servidor } from "@/server/painel/dominio";
import { EmptyState } from "@/ui/States";

import { DialogoDesativar } from "./DialogoDesativar";
import { FormularioAutorizacao } from "./FormularioAutorizacao";
import { TabelaServidores } from "./TabelaServidores";

type Aviso = { numero: number; mensagem: string };

/**
 * Interactive part of `/admin/servidores`: the authorization form, the list and the single
 * confirmation dialog. It receives plain data only (never a token or a repository); the
 * mutations are Server Actions that re-check the session and the role.
 *
 * The success notice lives here, not in a form or a row: the action refreshes the list and a
 * deactivated row loses its button, so the element that had focus may be gone. A focused group
 * named by its message (`aria-labelledby`) is the one announcement (it is not also a live
 * region) and gives focus a place to land; a new notice is a new element, so it takes focus again.
 */
export function AreaServidores({
  servidores,
  nomeDoGestor,
}: {
  servidores: readonly Servidor[];
  nomeDoGestor: string;
}) {
  const [aviso, setAviso] = useState<Aviso | undefined>(undefined);
  const [alvo, setAlvo] = useState<Servidor | undefined>(undefined);
  const contador = useRef(0);
  const regiao = useRef<HTMLDivElement>(null);
  const idMensagem = useId();

  const anunciar = (mensagem: string) => {
    contador.current += 1;
    setAviso({ numero: contador.current, mensagem });
  };

  useEffect(() => {
    if (aviso !== undefined) regiao.current?.focus();
  }, [aviso]);

  return (
    <div className="flex flex-col gap-6">
      {aviso === undefined ? null : (
        <div
          key={aviso.numero}
          ref={regiao}
          role="group"
          aria-labelledby={idMensagem}
          tabIndex={-1}
          className="rounded-12 border border-line bg-canvas p-4 text-[14.5px] font-bold text-brand"
        >
          <p id={idMensagem}>{aviso.mensagem}</p>
        </div>
      )}

      <FormularioAutorizacao onSucesso={anunciar} />

      {servidores.length === 0 ? (
        <EmptyState title="Nenhum servidor autorizado." />
      ) : (
        <TabelaServidores
          servidores={servidores}
          nomeDoGestor={nomeDoGestor}
          onDesativar={(servidor) => {
            setAviso(undefined);
            setAlvo(servidor);
          }}
        />
      )}

      <DialogoDesativar
        servidor={alvo}
        onFechar={() => setAlvo(undefined)}
        onSucesso={(mensagem) => {
          setAlvo(undefined);
          anunciar(mensagem);
        }}
      />
    </div>
  );
}
