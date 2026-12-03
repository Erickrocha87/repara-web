import path from "node:path";

import { BaseSequencer, type TestSpecification } from "vitest/node";

/**
 * File order of the WD8 suite (spec "Design": sessao-admin, leituras-foto, situacao, revisao,
 * ocorrencia, uniao). Files not in the list run last, by name.
 */
export const ORDEM_WD8 = [
  "sessao-admin",
  "leituras-foto",
  "situacao",
  "revisao",
  "ocorrencia",
  "uniao",
] as const;

function posicao(arquivo: string): number {
  const nome = path.basename(arquivo).replace(/\.local\.test\.ts$/, "");
  const indice = ORDEM_WD8.findIndex((item) => item === nome);
  return indice === -1 ? ORDEM_WD8.length : indice;
}

export class SequenciaWd8 extends BaseSequencer {
  override async sort(arquivos: TestSpecification[]): Promise<TestSpecification[]> {
    return [...arquivos].sort(
      (a, b) => posicao(a.moduleId) - posicao(b.moduleId) || a.moduleId.localeCompare(b.moduleId),
    );
  }
}
