import Link from "next/link";

import { diasEmAberto, LIMITE_ALERTA_DIAS, rotuloDias } from "@/lib/format/dias";
import type { DemandaResumo } from "@/server/painel/dominio";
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
 * page offset, so `#` is the global position. `agora` is injected (a Server
 * Component reads the clock after the session check). Closed demandas count the days
 * up to `encerradoEm`.
 */
export function TabelaFila({
  itens,
  inicio,
  agora,
}: {
  itens: readonly DemandaResumo[];
  inicio: number;
  agora: Date;
}) {
  return (
    <div className="overflow-x-auto rounded-14 bg-white shadow-[inset_0_0_0_1px_var(--color-line)]">
      <Table caption="Demandas">
        <thead>
          <tr>
            <Th scope="col">#</Th>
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
            <tr key={demanda.id} className="hover:[&>td]:bg-[#F8FAF9] [&:last-child>td]:border-b-0">
              <Td className="w-14 font-semibold tabular-nums text-ink-3">{inicio + indice + 1}</Td>
              <Td>
                <Link
                  href={`/demandas/${demanda.id}`}
                  aria-label={`Abrir demanda ${demanda.id}: ${demanda.categoria.nome}`}
                  className="inline-flex items-center gap-3 font-bold hover:underline"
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
              <Td className="text-right text-[16px] font-extrabold tabular-nums">{demanda.relatos}</Td>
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
