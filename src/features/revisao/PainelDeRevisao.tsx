"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useId, useRef, useState } from "react";

import type { CandidataRevisao } from "@/server/painel/dominio";
import { Button } from "@/ui/Button";

import { decidirRevisao } from "./actions";
import { useAnunciarRevisao } from "./AvisosRevisao";
import { CandidataCard } from "./CandidataCard";
import { ESTADO_REVISAO_INICIAL, type DecisaoDaTela, type EstadoRevisao } from "./estado";

/**
 * Right column of the review plus the decision bar (spec AC-26, AC-27). The Server Component
 * hands over plain data only: the candidates (already sorted, highest score first), the days
 * open of each (the clock is read on the server) and where to go next. No token, no repository.
 *
 * - 0 candidates: "O sistema não conseguiu comparar esta ocorrência." and only "Criar nova
 *   demanda". 1 candidate: shown directly. N >= 2: the selector "Candidata i de N".
 * - "É o mesmo problema" associates to the SELECTED candidate; "São problemas diferentes" creates
 *   a new demanda. Both are plain forms of one Server Action. A second submit is blocked while
 *   sending (same-tick guard and `pendente`) and once the decision is made.
 * - Success, or "someone else already decided" (409): a notice (`AvisosRevisao`, which survives
 *   the navigation) and the screen moves to the next item (`replace`, so Back does not return to
 *   a decided item).
 * - Other failures stay here: a summary that takes focus (the one announcement; a focused group,
 *   not a live alert); a field error is also shown on the selector and cleared by choosing again.
 */

export type CandidataDaTela = { candidata: CandidataRevisao; dias: number | undefined };

export type PainelDeRevisaoProps = {
  ocorrenciaId: number;
  candidatas: readonly CandidataDaTela[];
  /** Where to go after a decision: the next item, else the previous one, else `/revisao`. */
  proximoHref: string;
};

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

export function PainelDeRevisao({ ocorrenciaId, candidatas, proximoHref }: PainelDeRevisaoProps) {
  const router = useRouter();
  const anunciar = useAnunciarRevisao();
  const idErro = useId();
  const [indice, setIndice] = useState(0);
  // The submission result whose field error the user already answered by choosing again.
  const [dispensado, setDispensado] = useState<EstadoRevisao | undefined>(undefined);
  const [enviando, setEnviando] = useState<DecisaoDaTela | undefined>(undefined);
  // Counts submissions: a repeated identical error is a new summary (and a new focus).
  const [tentativa, setTentativa] = useState(0);
  const emEnvio = useRef(false);
  // Persistent: set once the item is decided (success or conflict) and never reset. React queues
  // the actions of `useActionState`, so a second submit fired in the same tick would run after
  // the first one ended, when `emEnvio` is already false again.
  const decidida = useRef(false);

  const [estado, acao, pendente] = useActionState(
    async (anterior: EstadoRevisao, dados: FormData): Promise<EstadoRevisao> => {
      // Same-tick guard: `pendente` only changes on the next render.
      if (emEnvio.current || decidida.current) return anterior;
      emEnvio.current = true;
      setTentativa((n) => n + 1);
      try {
        const novo = await decidirRevisao(anterior, dados);
        if (novo.tipo === "sucesso") {
          decidida.current = true;
          anunciar({ mensagem: novo.mensagem, demandaId: novo.demandaId });
          router.replace(proximoHref);
        } else if (novo.tipo === "erro" && novo.causa === "conflito") {
          decidida.current = true;
          anunciar({ mensagem: novo.mensagem });
          router.replace(proximoHref);
        }
        return novo;
      } finally {
        emEnvio.current = false;
      }
    },
    ESTADO_REVISAO_INICIAL,
  );

  const total = candidatas.length;
  const atual = candidatas[Math.min(indice, Math.max(0, total - 1))];
  const concluido =
    estado.tipo === "sucesso" || (estado.tipo === "erro" && estado.causa === "conflito");

  // A field error is answered once the user chooses again: it is hidden, not left to mislead.
  const erro =
    estado.tipo === "erro" &&
    estado.causa !== "conflito" &&
    !pendente &&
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
    setIndice(novo);
    setDispensado(estado);
  }

  const rotuloNova = total === 0 ? "Criar nova demanda" : "São problemas diferentes";

  return (
    <div className="flex flex-col gap-4">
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

      {erroDoCampo === undefined ? null : (
        <p id={idErro} className="text-[13.5px] font-semibold text-warn">
          {erroDoCampo}
        </p>
      )}

      {erro === undefined ? null : (
        <ResumoDeErro key={tentativa} mensagem={erro.mensagem} />
      )}

      <div className="flex flex-wrap items-start justify-end gap-3 border-t border-line pt-4">
        {atual === undefined ? null : (
          <form
            action={acao}
            onSubmit={() => marcarEnvio("ASSOCIAR")}
            className="flex flex-col items-end gap-1"
          >
            <input type="hidden" name="decisao" value="ASSOCIAR" />
            <input type="hidden" name="ocorrenciaId" value={ocorrenciaId} />
            <input type="hidden" name="demandaId" value={atual.candidata.demanda.id} />
            <Button
              type="submit"
              variant="primary"
              aria-describedby={erroDoCampo === undefined ? undefined : idErro}
              softDisabled={concluido || (pendente && enviando !== "ASSOCIAR")}
              pending={pendente && enviando === "ASSOCIAR"}
            >
              É o mesmo problema
            </Button>
          </form>
        )}
        <form
          action={acao}
          onSubmit={() => marcarEnvio("NAO_ASSOCIAR")}
          className="flex flex-col items-end gap-1"
        >
          <input type="hidden" name="decisao" value="NAO_ASSOCIAR" />
          <input type="hidden" name="ocorrenciaId" value={ocorrenciaId} />
          <Button
            type="submit"
            variant={atual === undefined ? "primary" : "secondary"}
            softDisabled={concluido || (pendente && enviando !== "NAO_ASSOCIAR")}
            pending={pendente && enviando === "NAO_ASSOCIAR"}
          >
            {rotuloNova}
          </Button>
        </form>
      </div>
    </div>
  );
}
