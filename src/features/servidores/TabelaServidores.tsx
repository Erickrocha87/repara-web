import { formatarDataHora } from "@/lib/format/datas";
import type { Servidor } from "@/server/painel/dominio";
import { Button } from "@/ui/Button";
import { Icon } from "@/ui/Icon";
import { cn } from "@/ui/cn";
import { Table, Td, Th } from "@/ui/Table";

import { ROTULO_DO_PAPEL, type AcaoServidor } from "./estado";
import { acoesDisponiveis, ehUltimoAdministrador, podeEntrar } from "./validacao";

type Situacao = {
  texto: string;
  icone: "check" | "clock" | "s-rej" | "alert";
  cor: string;
  /** The invitation's expiry, shown in a tooltip beside the pill. */
  detalhe?: string;
};

/** Each state has its own glyph and colour (never colour alone). */
export function situacao(servidor: Servidor): Situacao {
  if (!servidor.ativo) {
    // Never accepted: the invitation was cancelled; accepted once: the account was deactivated.
    return {
      texto: servidor.vinculado ? "Desativado" : "Convite cancelado",
      icone: "s-rej",
      cor: "bg-soft text-situacao-rejeitada-fg",
    };
  }
  if (servidor.vinculado) {
    return { texto: "Ativo", icone: "check", cor: "bg-situacao-resolvida-bg text-situacao-resolvida-fg" };
  }
  const convite = servidor.convite;
  if (convite?.valido === true && convite.expiraEm !== undefined) {
    const expira = formatarDataHora(convite.expiraEm);
    return {
      texto: "Convite pendente",
      icone: "clock",
      cor: "bg-situacao-aberta-bg text-situacao-aberta-fg",
      ...(expira === undefined ? {} : { detalhe: `Vale até ${expira}` }),
    };
  }
  const venceu = convite?.expiraEm === undefined ? undefined : formatarDataHora(convite.expiraEm);
  return {
    texto: convite?.expiraEm === undefined ? "Sem convite válido" : "Convite expirado",
    icone: "alert",
    cor: "bg-erro-bg text-erro-ink",
    ...(venceu === undefined ? {} : { detalhe: `Venceu em ${venceu}. Reenvie o convite.` }),
  };
}

function SituacaoDoServidor({ servidor }: { servidor: Servidor }) {
  const { texto, icone, cor, detalhe } = situacao(servidor);
  return (
    <div className="flex items-center gap-1">
      <span
        className={cn(
          "inline-flex min-h-7 items-center gap-1.5 rounded-pill px-3 text-[13.5px] font-bold whitespace-nowrap",
          cor,
        )}
      >
        <Icon name={icone} size={14} />
        {texto}
      </span>
      {detalhe === undefined ? null : <Dica texto={detalhe} />}
    </div>
  );
}

/**
 * An info icon with a tooltip: shown on hover and on keyboard focus (the icon is a focusable
 * button named by the text, so a screen reader reads it without the visual bubble).
 */
function Dica({ texto }: { texto: string }) {
  return (
    <span className="group relative inline-flex">
      <button
        type="button"
        aria-label={texto}
        className="flex size-7 cursor-help items-center justify-center rounded-pill text-ink-3 hover:bg-soft hover:text-ink"
      >
        <Icon name="info" size={16} />
      </button>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1.5 -translate-x-1/2 rounded-10 bg-ink px-2.5 py-1.5 text-[12.5px] font-semibold whitespace-nowrap text-white tabular-nums opacity-0 shadow-md transition-opacity group-focus-within:opacity-100 group-hover:opacity-100"
      >
        {texto}
      </span>
    </span>
  );
}

/** Button text of each row action; the accessible name adds the member's name. */
export const ROTULO_DA_ACAO: Readonly<Record<AcaoServidor, string>> = {
  reenviar: "Reenviar convite",
  cancelar: "Cancelar convite",
  redefinir: "Nova senha",
  reconvidar: "Convidar de novo",
  desativar: "Desativar",
};

/** Why a row that can sign in has no action, or `undefined`. */
function motivoSemAcao(lista: readonly Servidor[], servidor: Servidor): string | undefined {
  // `eu` comes from the backend (derived from the token), so the own row is certain.
  if (servidor.eu) return "Sua conta";
  if (ehUltimoAdministrador(lista, servidor)) return "Único administrador ativo";
  return undefined;
}

/**
 * The allowlist as a table (headers declare `scope`). The actions follow the row's state (access
 * by invitation): a pending invitation can be resent or cancelled; a member who accepted can get a
 * new-password link; a deactivated one can be invited again; "Desativar" is everywhere except the
 * caller's own row and the last administrator, where the cell says why, with a lock. Every action
 * opens a confirmation (`onAcao`). Each button is named by the member ("Desativar Fulano"). Names
 * and e-mails are rendered as text only.
 */
export function TabelaServidores({
  servidores,
  onAcao,
}: {
  servidores: readonly Servidor[];
  onAcao: (servidor: Servidor, acao: AcaoServidor) => void;
}) {
  return (
    <div className="overflow-x-auto rounded-14 bg-white shadow-[inset_0_0_0_1px_var(--color-line)]">
      <Table caption="Servidores com acesso ou convidados">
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
            const acoes = acoesDisponiveis(servidores, servidor);
            // Why "Desativar" is missing on a row that can sign in (own row, last administrator).
            const motivo =
              podeEntrar(servidor) && !acoes.includes("desativar")
                ? motivoSemAcao(servidores, servidor)
                : undefined;
            return (
              <tr key={servidor.id} className="hover:bg-hover">
                {/* The own row is said once, in the actions cell ("Sua conta"). */}
                <Th scope="row">{servidor.nome}</Th>
                <Td className="min-w-[200px] break-all">{servidor.email}</Td>
                <Td>{ROTULO_DO_PAPEL[servidor.papel]}</Td>
                <Td>
                  <SituacaoDoServidor servidor={servidor} />
                </Td>
                <Td className="tabular-nums">
                  {(servidor.ultimoLoginEm === undefined
                    ? undefined
                    : formatarDataHora(servidor.ultimoLoginEm)) ?? "Ainda não entrou"}
                </Td>
                <Td>
                  {acoes.length > 0 || motivo !== undefined ? (
                    <div className="flex flex-wrap items-center gap-2">
                      {acoes.map((acao) => (
                        <Button
                          key={acao}
                          variant={acao === "desativar" ? "danger" : "secondary"}
                          size="sm"
                          aria-label={`${ROTULO_DA_ACAO[acao]}: ${servidor.nome}`}
                          onClick={() => onAcao(servidor, acao)}
                        >
                          {ROTULO_DA_ACAO[acao]}
                        </Button>
                      ))}
                      {motivo === undefined ? null : (
                        <span className="inline-flex items-center gap-1.5 text-[13.5px] whitespace-nowrap text-ink-3">
                          <Icon name="lock" size={14} />
                          {motivo}
                        </span>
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
