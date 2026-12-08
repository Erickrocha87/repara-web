import Link from "next/link";

import { diasEmAberto, LIMITE_ALERTA_DIAS, rotuloDias } from "@/lib/format/dias";
import type { DemandaResumo } from "@/server/painel/dominio";
import { cn } from "@/ui/cn";
import { CategoriaIcon } from "@/ui/CategoriaBadge";
import { Icon } from "@/ui/Icon";
import { StatusPill } from "@/ui/StatusPill";
import { Table, Td, Th } from "@/ui/Table";

function EmAberto({ demanda, agora }: { demanda: DemandaResumo; agora: Date }) {
  const encerrada = demanda.encerradoEm !== undefined;
  const dias = diasEmAberto(demanda.criadoEm, encerrada ? new Date(demanda.encerradoEm ?? "") : agora);
  if (dias === undefined) {
    // `aria-label` on a plain span is not reliably announced; real text is.
    return (
      <span>
        <span aria-hidden="true">—</span>
        <span className="sr-only">Indisponível</span>
      </span>
    );
  }
  if (!encerrada && dias >= LIMITE_ALERTA_DIAS) {
    // Icon and weight, not only color, mark the long waits (AC-29).
    return (
      <span className="inline-flex items-center gap-1.5 font-bold text-warn">
        <Icon name="clock" size={16} />
        {rotuloDias(dias)}
      </span>
    );
  }
  return <span>{rotuloDias(dias)}</span>;
}

/**
 * Rows of the queue (spec AC-14), in the order the repository gave. `inicio` is the
 * page offset, so the first column is the global position. `posicaoOrdinal` (C6) shows it as
 * "Posição" with "1º"; it is true only for the unfiltered open tab, where the page offset is the
 * queue rank. Anywhere else the column stays "#" with a plain row number. `agora` is injected (a
 * Server Component reads the clock after the session check). Closed demandas count the days up
 * to `encerradoEm`.
 */
export function TabelaFila({
  itens,
  inicio,
  agora,
  posicaoOrdinal = false,
}: {
  itens: readonly DemandaResumo[];
  inicio: number;
  agora: Date;
  posicaoOrdinal?: boolean;
}) {
  return (
    <div className="overflow-x-auto">
      <Table caption="Demandas" className="min-w-[1000px]">
        <thead>
          <tr>
            <Th scope="col">{posicaoOrdinal ? "Posição" : "#"}</Th>
            <Th scope="col">Problema</Th>
            <Th scope="col">Local</Th>
            <Th scope="col" className="text-right">
              Relatos
            </Th>
            <Th scope="col">Em aberto</Th>
            <Th scope="col">Situação</Th>
            <Th scope="col">Protocolo oficial</Th>
            <Th scope="col">
              <span className="sr-only">Abrir</span>
            </Th>
          </tr>
        </thead>
        <tbody>
          {itens.map((demanda, indice) => (
            // `bg-soft`, not `bg-hover`: that grey is almost the page canvas; not the brand tint either,
            // which is the sidebar's "selected" colour (owner, 2026-12-07).
            <tr key={demanda.id} className="relative hover:[&>td]:bg-soft [&:last-child>td]:border-b-0">
              <Td
                className={cn(
                  "w-28 tabular-nums",
                  posicaoOrdinal ? "text-[17px] font-extrabold" : "font-semibold text-ink-3",
                )}
              >
                {inicio + indice + 1}
                {posicaoOrdinal ? "º" : ""}
              </Td>
              <Td>
                <Link
                  href={`/demandas/${demanda.id}`}
                  aria-label={`Abrir demanda ${demanda.id}: ${demanda.categoria.nome}`}
                  // Stretched link: the ::after covers the whole row (the row is `relative`), so the row is the click target.
                  className="inline-flex items-center gap-3 font-bold after:absolute after:inset-0 after:content-[''] hover:underline"
                >
                  <CategoriaIcon codigo={demanda.categoria.codigo} size={34} />
                  {demanda.categoria.nome}
                </Link>
              </Td>
              <Td>
                {demanda.endereco ? (
                  <span className="flex flex-col gap-px">
                    <span className="font-semibold">{demanda.endereco}</span>
                    {demanda.bairro ? (
                      <span className="text-[13px] text-ink-3">{demanda.bairro}</span>
                    ) : null}
                  </span>
                ) : (
                  <span className="text-ink-3">Endereço indisponível</span>
                )}
              </Td>
              <Td className="text-right text-[17px] font-extrabold tabular-nums">{demanda.relatos}</Td>
              <Td className="text-ink-2">
                <EmAberto demanda={demanda} agora={agora} />
              </Td>
              <Td>
                <StatusPill status={demanda.status} />
              </Td>
              <Td>
                {demanda.numeroProtocolo ? (
                  <span className="font-semibold tabular-nums">{demanda.numeroProtocolo}</span>
                ) : (
                  <span className="text-ink-3">Não informado</span>
                )}
              </Td>
              <Td>
                <Link
                  href={`/demandas/${demanda.id}`}
                  aria-label={`Abrir demanda ${demanda.id}`}
                  className="inline-flex text-ink-3 hover:text-ink"
                >
                  <Icon name="chev" />
                </Link>
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </div>
  );
}
