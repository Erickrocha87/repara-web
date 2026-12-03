import type { StatusDemanda } from "@/server/painel/dominio";

/**
 * Panel guard of "Unir demandas" (WD6 AC-7, assumption W-1; owner decision 2 is pending).
 *
 * After a union, whoever follows the absorbed demanda sees the survivor's status and protocol
 * (`docs/API_CONTRACT.md`, "Union effects"). The panel refuses a union in which they would lose
 * a protocol or see the status move backwards.
 *
 * This is a PRODUCT RULE of the panel's server (BFF), NOT a security boundary (ADR-011): the
 * backend still accepts such unions, and another client can make them. The dialog applies it for
 * display; the action applies it again to a fresh read. The versions close the race between that
 * read and the merge: any status or protocol change raises `versao`, so the backend answers
 * `409`. Delete this file and its two call sites when the backend decides the rule.
 */

export type DemandaDaRegra = {
  id: number;
  status: StatusDemanda;
  numeroProtocolo?: string;
};

export type BloqueioDeUniao = "protocolo" | "maisAvancada";

/** Only open demandas are ranked: a closed one cannot be merged at all (refused elsewhere). */
const AVANCO: Readonly<Partial<Record<StatusDemanda, number>>> = {
  ABERTA: 0,
  EM_ANDAMENTO: 1,
};

/** Why `absorvida` cannot be merged into `sobrevivente`; `undefined` when it can. */
export function bloqueioDeUniao(
  sobrevivente: DemandaDaRegra,
  absorvida: DemandaDaRegra,
): BloqueioDeUniao | undefined {
  if (absorvida.numeroProtocolo !== undefined) return "protocolo";
  const dela = AVANCO[absorvida.status];
  const desta = AVANCO[sobrevivente.status];
  return dela !== undefined && desta !== undefined && dela > desta ? "maisAvancada" : undefined;
}

/** Whether the union in the opposite direction (the absorbed demanda survives) is allowed. */
export function podeInverter(sobrevivente: DemandaDaRegra, absorvida: DemandaDaRegra): boolean {
  return bloqueioDeUniao(absorvida, sobrevivente) === undefined;
}

/** pt-BR text of a refusal. Ids only: never the protocol. */
export function mensagemDeBloqueio(
  bloqueio: BloqueioDeUniao,
  absorvidaId: number,
  inversaPermitida: boolean,
): string {
  if (!inversaPermitida) {
    return "Não é possível unir estas demandas pelo painel: nos dois sentidos, quem acompanha uma delas perderia o protocolo ou veria a situação voltar.";
  }
  return bloqueio === "protocolo"
    ? `A demanda ${absorvidaId} tem protocolo. Para quem a acompanha não perder o protocolo, faça a união a partir da demanda ${absorvidaId}.`
    : `A demanda ${absorvidaId} está em andamento e esta está aberta. Para quem a acompanha não ver a situação voltar, faça a união a partir da demanda ${absorvidaId}.`;
}
