"use client";

import type { ChangeEvent } from "react";

import type { Categoria } from "@/server/painel/dominio";
import { Icon } from "@/ui/Icon";
import { rotuloSituacao } from "@/ui/StatusPill";

import { ROTA_FILA, statusDaAba, type ParametrosFila } from "./parametros";

/** Design "chip": a 38 px pill-shaped native select with an inset ring; the text is the current choice. */
function Seletor({
  rotulo,
  name,
  valor,
  opcoes,
}: {
  rotulo: string;
  name: string;
  valor: string;
  opcoes: readonly { value: string; label: string }[];
}) {
  const aoMudar = (evento: ChangeEvent<HTMLSelectElement>) => evento.currentTarget.form?.requestSubmit();
  return (
    <label className="relative">
      <span className="sr-only">{rotulo}</span>
      <select
        name={name}
        defaultValue={valor}
        onChange={aoMudar}
        className="h-[38px] cursor-pointer appearance-none rounded-pill bg-white pr-9 pl-3.5 text-[14.5px] font-semibold text-ink shadow-[inset_0_0_0_1px_var(--color-ctl)] hover:bg-hover hover:shadow-[inset_0_0_0_1px_var(--color-ctl)]"
      >
        {opcoes.map((opcao) => (
          <option key={opcao.value} value={opcao.value}>
            {opcao.label}
          </option>
        ))}
      </select>
      <Icon name="down" size={16} className="pointer-events-none absolute top-[11px] right-3 text-ink-2" />
    </label>
  );
}

/**
 * Filters of the queue (spec AC-13): situacao (within the tab), categoria (from the repository) and
 * bairro (only when the repository backs it, B9). A plain GET form: a change submits it, and the
 * "Aplicar filtros" button (visible on focus) keeps it usable without JavaScript. The state stays in
 * the URL; the search text rides along as a hidden field; the page goes back to 1 because the form
 * drops `pagina`. "Limpar filtros" lives in the filtered empty state (AC-16).
 */
export function FiltrosFila({
  parametros,
  categorias,
  suportaBairro,
}: {
  parametros: ParametrosFila;
  categorias: readonly Categoria[];
  suportaBairro: boolean;
}) {
  return (
    <form method="get" action={ROTA_FILA} aria-label="Filtros" className="flex flex-wrap items-center gap-2.5">
      {parametros.aba === "encerradas" ? <input type="hidden" name="aba" value="encerradas" /> : null}
      {parametros.q ? <input type="hidden" name="q" value={parametros.q} /> : null}
      {parametros.tamanho === undefined ? null : (
        <input type="hidden" name="tamanho" value={parametros.tamanho} />
      )}

      <Seletor
        rotulo="Situação"
        name="situacao"
        valor={parametros.situacao ?? ""}
        opcoes={[
          { value: "", label: "Todas as situações" },
          ...statusDaAba(parametros.aba).map((status) => ({
            value: status,
            label: rotuloSituacao(status),
          })),
        ]}
      />
      {categorias.length > 0 ? (
        <Seletor
          rotulo="Categoria"
          name="categoria"
          valor={parametros.categoria === undefined ? "" : String(parametros.categoria)}
          opcoes={[
            { value: "", label: "Todas as categorias" },
            ...categorias.map((categoria) => ({ value: String(categoria.id), label: categoria.nome })),
          ]}
        />
      ) : null}
      {suportaBairro ? (
        <label className="relative">
          <span className="sr-only">Bairro</span>
          <input
            name="bairro"
            defaultValue={parametros.bairro ?? ""}
            maxLength={80}
            placeholder="Bairro"
            className="h-[38px] w-44 rounded-pill bg-white px-3.5 text-[14.5px] font-semibold text-ink shadow-[inset_0_0_0_1px_var(--color-ctl)] placeholder:font-normal placeholder:text-ink-3"
          />
        </label>
      ) : null}

      <button
        type="submit"
        className="sr-only cursor-pointer rounded-pill bg-white text-[14.5px] font-bold text-ink shadow-[inset_0_0_0_1px_var(--color-ctl)] focus:not-sr-only focus:h-[38px] focus:px-3.5"
      >
        Aplicar filtros
      </button>
    </form>
  );
}
