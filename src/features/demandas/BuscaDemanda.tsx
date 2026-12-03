"use client";

import { useActionState } from "react";

import { Button } from "@/ui/Button";
import { Icon } from "@/ui/Icon";

import { buscarDemanda } from "./actions";
import { ESTADO_BUSCA_INICIAL, type EstadoBusca } from "./estado-busca";
import type { ParametrosFila } from "./parametros";

/**
 * Search box of the queue (spec AC-15): tracking code, official protocol and, when the
 * repository has it, address (otherwise the demanda number). Works without JavaScript
 * (a form posting to the Server Action). The current filters travel as hidden fields;
 * only plain values cross into this Client Component, never the repository or the session.
 */
export function BuscaDemanda({
  parametros,
  buscaPorEndereco = true,
}: {
  parametros: ParametrosFila;
  /** Whether the repository searches by address (the labels must not promise it otherwise). */
  buscaPorEndereco?: boolean;
}) {
  // The URL is the source of truth: when it changes (tab, filter, page, a new `q`)
  // the form starts over, so an old error message or typed text never outlives the
  // state it was about. `useActionState` keeps its state across prop changes, hence the key.
  return (
    <FormularioDeBusca
      key={JSON.stringify(parametros)}
      parametros={parametros}
      buscaPorEndereco={buscaPorEndereco}
    />
  );
}

function FormularioDeBusca({
  parametros,
  buscaPorEndereco,
}: {
  parametros: ParametrosFila;
  buscaPorEndereco: boolean;
}) {
  const [estado, acao, pendente] = useActionState<EstadoBusca, FormData>(
    buscarDemanda,
    ESTADO_BUSCA_INICIAL,
  );
  const valor = estado.tipo === "erro" ? estado.q : (parametros.q ?? "");
  const mensagem = estado.tipo === "erro" && !pendente ? estado.mensagem : undefined;

  return (
    <form action={acao} role="search" aria-label="Buscar demanda" className="flex flex-col gap-1.5">
      {parametros.aba === "encerradas" ? <input type="hidden" name="aba" value="encerradas" /> : null}
      {parametros.situacao ? <input type="hidden" name="situacao" value={parametros.situacao} /> : null}
      {parametros.categoria !== undefined ? (
        <input type="hidden" name="categoria" value={parametros.categoria} />
      ) : null}
      {parametros.bairro ? <input type="hidden" name="bairro" value={parametros.bairro} /> : null}

      <div className="flex gap-2">
        <div className="relative">
          <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-ink-3">
            <Icon name="search" size={16} />
          </span>
          <input
            key={valor}
            type="search"
            name="q"
            aria-label={
              buscaPorEndereco
                ? "Buscar por código, protocolo ou endereço"
                : "Buscar por código, protocolo ou número da demanda"
            }
            placeholder={
              buscaPorEndereco ? "Código, protocolo ou endereço" : "Código, protocolo ou número"
            }
            defaultValue={valor}
            maxLength={100}
            aria-invalid={mensagem ? true : undefined}
            aria-describedby={mensagem ? "busca-erro" : undefined}
            className="h-11 w-[340px] rounded-11 bg-white pr-3 pl-10 text-[14.5px] text-ink shadow-[inset_0_0_0_1px_var(--color-line-2)] outline-none focus:shadow-[inset_0_0_0_2px_var(--color-brand)]"
          />
        </div>
        <Button type="submit" variant="secondary" pending={pendente}>
          Buscar
        </Button>
      </div>
      {mensagem ? (
        <p id="busca-erro" role="alert" className="text-[13.5px] font-semibold text-warn">
          {mensagem}
        </p>
      ) : null}
    </form>
  );
}
