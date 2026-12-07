"use client";

import { useId, type ChangeEvent } from "react";

import { Icon } from "@/ui/Icon";

import { OPCOES_TAMANHO_PAGINA, ROTA_FILA, tamanhoDaPagina, type ParametrosFila } from "./parametros";

/**
 * "Exibir [10] por página" in the queue footer. A plain GET form like the filters: a change submits
 * it, and the "Aplicar" button (visible on focus) keeps it usable without JavaScript. Every other
 * filter rides along as a hidden field; `pagina` is dropped, so a new size starts on page 1.
 */
export function TamanhoDaPagina({ parametros }: { parametros: ParametrosFila }) {
  return (
    <SeletorDeTamanho
      acao={ROTA_FILA}
      valor={tamanhoDaPagina(parametros)}
      opcoes={OPCOES_TAMANHO_PAGINA}
      ocultos={{
        aba: parametros.aba === "encerradas" ? "encerradas" : undefined,
        situacao: parametros.situacao || undefined,
        categoria: parametros.categoria === undefined ? undefined : String(parametros.categoria),
        bairro: parametros.bairro || undefined,
        q: parametros.q || undefined,
      }}
    />
  );
}

/**
 * "Exibir [N] por página" as a GET form to `acao` (field `tamanho`), shared by the queue and the
 * occurrences of a demanda. `ocultos` are the other parameters to keep (absent ones are skipped);
 * the page is never kept, so a new size starts on page 1.
 */
export function SeletorDeTamanho({
  acao,
  valor,
  opcoes,
  ocultos = {},
  aoEscolher,
}: {
  acao: string;
  valor: number;
  opcoes: readonly number[];
  ocultos?: Readonly<Record<string, string | undefined>>;
  /** What a change does; by default it submits the form (a full page load). */
  aoEscolher?: (formulario: HTMLFormElement) => void;
}) {
  const id = useId();
  const aoMudar = (evento: ChangeEvent<HTMLSelectElement>) => {
    const formulario = evento.currentTarget.form;
    if (formulario === null) return;
    if (aoEscolher === undefined) formulario.requestSubmit();
    else aoEscolher(formulario);
  };
  return (
    <form
      method="get"
      action={acao}
      aria-label="Itens por página"
      className="flex items-center gap-2 text-[14.5px] text-ink-2"
    >
      {Object.entries(ocultos).map(([nome, v]) =>
        v === undefined ? null : <input key={nome} type="hidden" name={nome} value={v} />,
      )}

      <label htmlFor={id}>Exibir</label>
      <span className="relative">
        <select
          id={id}
          name="tamanho"
          defaultValue={String(valor)}
          onChange={aoMudar}
          // `field-sizing-content`: as wide as the chosen value, not the widest option ("100").
          className="h-[38px] cursor-pointer appearance-none rounded-10 bg-white pr-7 pl-3 text-[14.5px] font-bold text-ink tabular-nums shadow-[inset_0_0_0_1px_var(--color-ctl)] field-sizing-content hover:bg-hover"
        >
          {opcoes.map((opcao) => (
            <option key={opcao} value={opcao}>
              {opcao}
            </option>
          ))}
        </select>
        <Icon name="down" size={16} className="pointer-events-none absolute top-[11px] right-2 text-ink-2" />
      </span>
      <span aria-hidden="true">por página</span>

      <button
        type="submit"
        className="sr-only cursor-pointer rounded-10 bg-white text-[14.5px] font-bold text-ink shadow-[inset_0_0_0_1px_var(--color-ctl)] focus:not-sr-only focus:h-[38px] focus:px-3"
      >
        Aplicar
      </button>
    </form>
  );
}
