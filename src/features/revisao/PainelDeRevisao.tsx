"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useId, useRef, useState } from "react";

import { MENSAGEM_RESULTADO_INCERTO } from "@/server/api/falhas";
import type { CandidataRevisao } from "@/server/painel/dominio";
import { Button } from "@/ui/Button";
import { Icon } from "@/ui/Icon";

import { decidirRevisao } from "./actions";
import { useAnunciarRevisao } from "./AvisosRevisao";
import { CandidataCard } from "./CandidataCard";
import { SinaisSemelhanca } from "./SinaisSemelhanca";
import {
  ESTADO_REVISAO_INICIAL,
  PREFIXO_DECISAO_ANTERIOR,
  type DecisaoDaTela,
  type EstadoRevisao,
} from "./estado";

/**
 * Right column of the review plus the decision bar (spec AC-26, AC-27; WD4). The Server
 * Component hands over plain data only: the candidates (already sorted, highest score first),
 * the days open of each (the clock is read on the server), the round and where to go next. No
 * token, no repository, no citizen data.
 *
 * - 0 candidates: "O sistema não conseguiu comparar esta ocorrência.", "Criar nova demanda"
 *   and "Reprocessar". 1 candidate: shown directly. N >= 2: the selector "Candidata i de N".
 *   The selection goes back to the first when the round or the set of candidates changes.
 * - "É o mesmo problema" associates to the SELECTED candidate; "São problemas diferentes" creates
 *   a new demanda; "Reprocessar" sends the occurrence back to the automatic comparison. All are
 *   plain forms of one Server Action. A second submit is blocked while sending (same-tick guard
 *   and `pendente`) and once the round is decided; a new round of the same occurrence can be
 *   decided again. After a 409 only the same offer (round and candidates) stays blocked.
 * - Success, or "decided or changed meanwhile" (409): a notice (`AvisosRevisao`, which survives
 *   the navigation) and the screen moves to the next item (`replace`, so Back does not return to
 *   a decided item).
 * - Unknown outcome (WD7): the refreshed screen may no longer show this item, so the message goes
 *   to `AvisosRevisao` as an alert. No move, nothing is blocked and no summary stays here.
 * - Other failures stay here, also across the refresh of the screen: a summary that takes focus
 *   (the one announcement; a focused group, not a live alert); a field error is also shown on the
 *   selector and cleared by choosing again, or by a new offer that no longer shows the candidate
 *   that was submitted.
 */

export type CandidataDaTela = { candidata: CandidataRevisao; dias: number | undefined };

export type PainelDeRevisaoProps = {
  ocorrenciaId: number;
  /** Matching round of these candidates; sent back with the decision. */
  rodada: number;
  candidatas: readonly CandidataDaTela[];
  /** Where to go after a decision: the next item, else the previous one, else `/revisao`. */
  proximoHref: string;
};

/** A submission result with what the user was looking at when sending it. */
type Envio = { estado: EstadoRevisao; oferta: string; demandaId: number | undefined };

const ENVIO_INICIAL: Envio = {
  estado: ESTADO_REVISAO_INICIAL,
  oferta: "",
  demandaId: undefined,
};

/** What cannot be sent again: a whole round (success) or one offer of it (409). */
type Trava = { rodada: number; oferta: string | undefined };

/** Keyed on the action's typed flag, never on the message text. */
function resultadoDesconhecido(estado: EstadoRevisao): boolean {
  return estado.tipo === "erro" && estado.incerto === true;
}

function travada(trava: Trava | undefined, rodada: number, oferta: string): boolean {
  if (trava === undefined) return false;
  return trava.oferta === undefined ? trava.rodada === rodada : trava.oferta === oferta;
}

/**
 * Summary of a failure. It takes focus when it mounts: give it a new `key` for a new failure. The
 * group is named by its message (`aria-labelledby`), so focusing it announces the text.
 */
function ResumoDeErro({ mensagem }: { mensagem: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const idMensagem = useId();
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return (
    <div
      ref={ref}
      role="group"
      aria-labelledby={idMensagem}
      tabIndex={-1}
      className="rounded-10 border border-warn bg-white p-3 text-[14px] font-semibold text-warn"
    >
      <p id={idMensagem}>{mensagem}</p>
    </div>
  );
}

export function PainelDeRevisao({
  ocorrenciaId,
  rodada,
  candidatas,
  proximoHref,
}: PainelDeRevisaoProps) {
  const router = useRouter();
  const anunciar = useAnunciarRevisao();
  const idErro = useId();
  const idDica = useId();
  // Identifies what the user is choosing from: the round and the set of candidates.
  const oferta = `${rodada}:${candidatas
    .map((c) => c.candidata.demanda.id)
    .sort((a, b) => a - b)
    .join(",")}`;
  const [selecao, setSelecao] = useState({ oferta, indice: 0 });
  // State adjusted while rendering (no effect): a new offer starts at its first candidate.
  if (selecao.oferta !== oferta) setSelecao({ oferta, indice: 0 });
  const indice = selecao.oferta === oferta ? selecao.indice : 0;
  // The submission result whose field error the user already answered by choosing again.
  const [dispensado, setDispensado] = useState<EstadoRevisao | undefined>(undefined);
  const [enviando, setEnviando] = useState<DecisaoDaTela | undefined>(undefined);
  // Counts submissions: a repeated identical error is a new summary (and a new focus).
  const [tentativa, setTentativa] = useState(0);
  const emEnvio = useRef(false);
  // What was already decided (success: the round; conflict: that offer of the round, since the
  // data may have changed). The ref is needed because React queues the actions of
  // `useActionState`: a second submit fired in the same tick would run after the first one ended,
  // when `emEnvio` is already false again. The state disables the buttons. Both name what was
  // decided: the same occurrence can come back with new data while this stays mounted.
  const travaRef = useRef<Trava | undefined>(undefined);
  const [trava, setTrava] = useState<Trava | undefined>(undefined);

  const [envio, acao, pendente] = useActionState(
    async (anterior: Envio, dados: FormData): Promise<Envio> => {
      const rodadaEnviada = Number(dados.get("rodada"));
      // Same-tick guard: `pendente` only changes on the next render.
      if (emEnvio.current || travada(travaRef.current, rodadaEnviada, oferta)) return anterior;
      emEnvio.current = true;
      setTentativa((n) => n + 1);
      try {
        const novo = await decidirRevisao(anterior.estado, dados);
        if (novo.tipo === "sucesso" || (novo.tipo === "erro" && novo.causa === "conflito")) {
          const decidida: Trava = {
            rodada: rodadaEnviada,
            oferta: novo.tipo === "sucesso" ? undefined : oferta,
          };
          travaRef.current = decidida;
          setTrava(decidida);
          anunciar(
            {
              mensagem: novo.mensagem,
              demandaId: novo.tipo === "sucesso" ? novo.demandaId : undefined,
            },
            proximoHref,
          );
          router.replace(proximoHref);
        } else if (resultadoDesconhecido(novo)) {
          anunciar({
            mensagem: `${PREFIXO_DECISAO_ANTERIOR}${MENSAGEM_RESULTADO_INCERTO}`,
            alerta: true,
          });
        }
        const demandaEnviada = dados.get("demandaId");
        return {
          estado: novo,
          oferta,
          demandaId: demandaEnviada === null ? undefined : Number(demandaEnviada),
        };
      } finally {
        emEnvio.current = false;
      }
    },
    ENVIO_INICIAL,
  );
  const { estado } = envio;

  const total = candidatas.length;
  const atual = candidatas[Math.min(indice, Math.max(0, total - 1))];
  const concluido = travada(trava, rodada, oferta);

  // A new offer that no longer shows the submitted candidate dismisses its field error, which
  // would otherwise sit on another one. State adjusted while rendering (no effect).
  if (
    estado.tipo === "erro" &&
    estado.causa === "campo" &&
    dispensado !== estado &&
    envio.demandaId !== undefined &&
    envio.oferta !== oferta &&
    atual?.candidata.demanda.id !== envio.demandaId
  ) {
    setDispensado(estado);
  }

  // A field error is answered once the user chooses again: it is hidden, not left to mislead.
  const erro =
    estado.tipo === "erro" &&
    estado.causa !== "conflito" &&
    !pendente &&
    !resultadoDesconhecido(estado) &&
    !(estado.causa === "campo" && dispensado === estado)
      ? estado
      : undefined;
  const erroDoCampo = erro?.causa === "campo" ? erro.campos.demandaId : undefined;

  // Set from the submit event (an urgent update): a state set inside the action itself would
  // only show once the whole action ends, so it could not tell which button is busy.
  function marcarEnvio(decisao: DecisaoDaTela): void {
    if (!emEnvio.current) setEnviando(decisao);
  }

  function escolher(novo: number): void {
    setSelecao({ oferta, indice: novo });
    setDispensado(estado);
  }

  const bloqueado = (decisao: DecisaoDaTela): boolean =>
    concluido || (pendente && enviando !== decisao);

  const rotuloNova = total === 0 ? "Criar nova demanda" : "São problemas diferentes";

  return (
    // `contents`: the parts sit in the page grid of `DetalheRevisao` (design: occurrence and candidate
    // side by side, the signals and the decision bar across the whole width).
    <div className="contents">
      <div className="flex min-w-0 flex-col gap-3 lg:col-start-2 lg:row-start-1">
      {total === 0 || atual === undefined ? (
        <p className="rounded-14 border border-dashed border-line-2 bg-white p-5 text-[14.5px] text-ink-2">
          O sistema não conseguiu comparar esta ocorrência.
        </p>
      ) : (
        <>
          {total >= 2 ? (
            <div
              role="group"
              aria-label="Candidatas"
              aria-describedby={erroDoCampo === undefined ? undefined : idErro}
              className="flex flex-wrap items-center gap-3"
            >
              <Button
                variant="secondary"
                softDisabled={indice <= 0}
                onClick={() => escolher(indice - 1)}
              >
                Candidata anterior
              </Button>
              <p className="text-[14.5px] font-bold tabular-nums text-ink">
                Candidata {Math.min(indice, total - 1) + 1} de {total}
              </p>
              <Button
                variant="secondary"
                softDisabled={indice >= total - 1}
                onClick={() => escolher(indice + 1)}
              >
                Próxima candidata
              </Button>
            </div>
          ) : null}
          <CandidataCard
            key={atual.candidata.demanda.id}
            candidata={atual.candidata}
            dias={atual.dias}
          />
        </>
      )}
      </div>

      {atual === undefined ? null : (
        <section
          aria-labelledby="titulo-sinais"
          className="flex flex-col gap-[18px] rounded-14 bg-white p-5 shadow-[inset_0_0_0_1px_var(--color-line)] lg:col-span-2"
        >
          <div className="flex flex-wrap items-baseline gap-2.5">
            <h2 id="titulo-sinais" className="text-[16px] font-bold tracking-[-0.01em] text-ink">
              Por que o sistema ficou em dúvida
            </h2>
            <p className="text-[13.5px] text-ink-3">Semelhança entre a ocorrência e a demanda, por sinal</p>
          </div>
          <SinaisSemelhanca candidata={atual.candidata} />
        </section>
      )}

      {erroDoCampo === undefined ? null : (
        <p id={idErro} className="text-[13.5px] font-semibold text-warn lg:col-span-2">
          {erroDoCampo}
        </p>
      )}

      {erro === undefined ? null : (
        <div className="lg:col-span-2">
          <ResumoDeErro key={tentativa} mensagem={erro.mensagem} />
        </div>
      )}

      <div className="sticky bottom-0 z-10 -mx-10 mt-auto flex flex-wrap items-center gap-3 border-t border-line bg-white px-10 py-5 lg:col-span-2">
        <p className="order-1 flex-1 text-[14px] text-ink-3">
          {atual === undefined
            ? "Sem candidata, a ocorrência vira uma nova demanda ou volta para a comparação."
            : "Se forem problemas diferentes, a ocorrência vira uma nova demanda."}
        </p>
        {atual === undefined ? null : (
          <form
            action={acao}
            onSubmit={() => marcarEnvio("ASSOCIAR")}
            className="order-4"
          >
            <input type="hidden" name="decisao" value="ASSOCIAR" />
            <input type="hidden" name="ocorrenciaId" value={ocorrenciaId} />
            <input type="hidden" name="rodada" value={rodada} />
            <input type="hidden" name="demandaId" value={atual.candidata.demanda.id} />
            <Button
              type="submit"
              variant="primary"
              aria-describedby={erroDoCampo === undefined ? undefined : idErro}
              softDisabled={bloqueado("ASSOCIAR")}
              pending={pendente && enviando === "ASSOCIAR"}
              size="lg"
            >
              {pendente && enviando === "ASSOCIAR" ? null : <Icon name="check" size={16} />}
              É o mesmo problema
            </Button>
          </form>
        )}
        <form
          action={acao}
          onSubmit={() => marcarEnvio("NOVA_DEMANDA")}
          className="order-3"
        >
          <input type="hidden" name="decisao" value="NOVA_DEMANDA" />
          <input type="hidden" name="ocorrenciaId" value={ocorrenciaId} />
          <input type="hidden" name="rodada" value={rodada} />
          <Button
            type="submit"
            variant={atual === undefined ? "primary" : "secondary"}
            softDisabled={bloqueado("NOVA_DEMANDA")}
            pending={pendente && enviando === "NOVA_DEMANDA"}
            size="lg"
          >
            {rotuloNova}
          </Button>
        </form>
        <form
          action={acao}
          onSubmit={() => marcarEnvio("REPROCESSAR")}
          className="order-2"
        >
          <input type="hidden" name="decisao" value="REPROCESSAR" />
          <input type="hidden" name="ocorrenciaId" value={ocorrenciaId} />
          <input type="hidden" name="rodada" value={rodada} />
          <Button
            type="submit"
            variant="text"
            title="Envia a ocorrência de volta à comparação automática."
            aria-describedby={idDica}
            softDisabled={bloqueado("REPROCESSAR")}
            pending={pendente && enviando === "REPROCESSAR"}
          >
            Reprocessar
          </Button>
          <p id={idDica} className="sr-only">
            Envia a ocorrência de volta à comparação automática. Ela sai desta fila e pode voltar
            com outras candidatas.
          </p>
        </form>
      </div>
    </div>
  );
}
