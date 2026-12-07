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
    <form action={acao} role="search" aria-label="Buscar demanda" className="flex flex-[0_1_380px] flex-col gap-1.5">
      {parametros.aba === "encerradas" ? <input type="hidden" name="aba" value="encerradas" /> : null}
      {parametros.situacao ? <input type="hidden" name="situacao" value={parametros.situacao} /> : null}
      {parametros.categoria !== undefined ? (
        <input type="hidden" name="categoria" value={parametros.categoria} />
      ) : null}
      {parametros.bairro ? <input type="hidden" name="bairro" value={parametros.bairro} /> : null}
      {parametros.tamanho === undefined ? null : (
        <input type="hidden" name="tamanho" value={parametros.tamanho} />
      )}

      {/* Design ".search": 46 px box with the icon inside; the ring follows the focus of the input. */}
      <div className="flex h-[46px] items-center gap-2.5 rounded-10 bg-white pr-1.5 pl-3.5 text-ink-3 shadow-[inset_0_0_0_1px_var(--color-line-2)] hover:shadow-[inset_0_0_0_1px_var(--color-ctl)] focus-within:shadow-[inset_0_0_0_2px_var(--color-foco)]!">
        <Icon name="search" size={16} className="shrink-0" />
        <input
          key={valor}
          type="search"
          name="q"
          aria-label={
            buscaPorEndereco
              ? "Buscar por código, protocolo, número da demanda ou endereço"
              : "Buscar por código, protocolo ou número da demanda"
          }
          placeholder={
            // Owner decision (2026-12-04): the visible hint names only código and protocolo; the number of the
            // demanda still works and stays in the accessible name above.
            buscaPorEndereco ? "Código, protocolo ou endereço" : "Código ou protocolo"
          }
          defaultValue={valor}
          maxLength={100}
          aria-invalid={mensagem ? true : undefined}
          aria-describedby={mensagem ? "busca-erro" : undefined}
          className="h-full min-w-0 flex-1 bg-transparent text-[15.5px] text-ink outline-none placeholder:text-ink-3"
        />
        <Button type="submit" variant="secondary" size="sm" pending={pendente}>
          Buscar
        </Button>
      </div>
      {mensagem ? (
        <p id="busca-erro" role="alert" className="text-[14px] font-semibold text-erro">
          {mensagem}
        </p>
      ) : null}
    </form>
  );
}
