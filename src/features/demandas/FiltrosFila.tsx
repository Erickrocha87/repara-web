import type { Categoria } from "@/server/painel/dominio";
import { Button } from "@/ui/Button";
import { Select, TextField } from "@/ui/Field";
import { rotuloSituacao } from "@/ui/StatusPill";

import { ROTA_FILA, statusDaAba, type ParametrosFila } from "./parametros";

/**
 * Filters of the queue (spec AC-13): situacao (within the tab), categoria (from the
 * repository) and bairro (only when the repository backs it, B9). A plain GET form:
 * it works without JavaScript and the state stays in the URL. The search text rides
 * along as a hidden field; the page goes back to 1 because the form drops `pagina`.
 * "Limpar filtros" lives in the filtered empty state (AC-16).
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
    <form method="get" action={ROTA_FILA} aria-label="Filtros" className="flex flex-wrap items-end gap-4">
      {parametros.aba === "encerradas" ? <input type="hidden" name="aba" value="encerradas" /> : null}
      {parametros.q ? <input type="hidden" name="q" value={parametros.q} /> : null}
      {parametros.q && parametros.textoLivre ? <input type="hidden" name="literal" value="1" /> : null}

      <Select
        label="Situação"
        name="situacao"
        defaultValue={parametros.situacao ?? ""}
        options={[
          { value: "", label: "Todas" },
          ...statusDaAba(parametros.aba).map((status) => ({
            value: status,
            label: rotuloSituacao(status),
          })),
        ]}
      />
      {categorias.length > 0 ? (
        <Select
          label="Categoria"
          name="categoria"
          defaultValue={parametros.categoria === undefined ? "" : String(parametros.categoria)}
          options={[
            { value: "", label: "Todas" },
            ...categorias.map((categoria) => ({ value: String(categoria.id), label: categoria.nome })),
          ]}
        />
      ) : null}
      {suportaBairro ? (
        <TextField label="Bairro" name="bairro" defaultValue={parametros.bairro ?? ""} maxLength={80} />
      ) : null}

      <Button type="submit" variant="secondary">
        Aplicar filtros
      </Button>
    </form>
  );
}
