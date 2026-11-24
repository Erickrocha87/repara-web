import { formatarDataHora } from "@/lib/format/datas";
import type { Servidor } from "@/server/painel/dominio";
import { Button } from "@/ui/Button";
import { Table, Td, Th } from "@/ui/Table";

import { ROTULO_DO_PAPEL } from "./estado";
import { ehLinhaDoGestor, ehUltimoAdministrador } from "./validacao";

function situacao(servidor: Servidor): string {
  if (!servidor.ativo) return "Desativado";
  return servidor.vinculado ? "Ativo" : "Ativo, aguardando o primeiro acesso";
}

/** Why "Desativar" is unavailable for this row, or `undefined` when it is available. */
function motivoDoBloqueio(
  lista: readonly Servidor[],
  servidor: Servidor,
  nomeDoGestor: string,
): string | undefined {
  if (ehLinhaDoGestor(lista, servidor, nomeDoGestor)) return "Esta é a sua conta.";
  if (ehUltimoAdministrador(lista, servidor)) return "Último administrador ativo.";
  return undefined;
}

/**
 * The allowlist as a table (headers declare `scope`). The "Desativar" button is `aria-disabled`
 * (not `disabled`, so it stays reachable) for the caller's own row and for the last active
 * administrator, with the reason as visible text linked by `aria-describedby`; a deactivated
 * member has no button (reactivation is "Autorizar" with the same e-mail). Each button is named
 * by the member ("Desativar Fulano"). Names and e-mails are rendered as text only.
 */
export function TabelaServidores({
  servidores,
  nomeDoGestor,
  onDesativar,
}: {
  servidores: readonly Servidor[];
  nomeDoGestor: string;
  onDesativar: (servidor: Servidor) => void;
}) {
  return (
    <div className="overflow-x-auto rounded-14 border border-line bg-white">
      <Table caption="Servidores autorizados">
        <thead>
          <tr>
            <Th scope="col">Nome</Th>
            <Th scope="col">E-mail</Th>
            <Th scope="col">Papel</Th>
            <Th scope="col">Situação</Th>
            <Th scope="col">Último acesso</Th>
            <Th scope="col">Ações</Th>
          </tr>
        </thead>
        <tbody>
          {servidores.map((servidor) => {
            const motivo = servidor.ativo ? motivoDoBloqueio(servidores, servidor, nomeDoGestor) : undefined;
            const idMotivo = `motivo-servidor-${servidor.id}`;
            return (
              <tr key={servidor.id}>
                <Th scope="row" className="text-[14.5px] font-bold text-ink">
                  {servidor.nome}
                </Th>
                <Td className="break-all">{servidor.email}</Td>
                <Td>{ROTULO_DO_PAPEL[servidor.papel]}</Td>
                <Td>{situacao(servidor)}</Td>
                <Td className="tabular-nums">
                  {(servidor.ultimoLoginEm === undefined
                    ? undefined
                    : formatarDataHora(servidor.ultimoLoginEm)) ?? "Ainda não entrou"}
                </Td>
                <Td>
                  {servidor.ativo ? (
                    <div className="flex flex-col items-start gap-1">
                      <Button
                        variant="danger"
                        softDisabled={motivo !== undefined}
                        aria-label={`Desativar ${servidor.nome}`}
                        aria-describedby={motivo === undefined ? undefined : idMotivo}
                        onClick={() => onDesativar(servidor)}
                      >
                        Desativar
                      </Button>
                      {motivo === undefined ? null : (
                        <p id={idMotivo} className="text-[13.5px] text-ink-3">
                          {motivo}
                        </p>
                      )}
                    </div>
                  ) : (
                    <>
                      <span aria-hidden="true">—</span>
                      <span className="sr-only">Sem ações</span>
                    </>
                  )}
                </Td>
              </tr>
            );
          })}
        </tbody>
      </Table>
    </div>
  );
}
