import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { ItemFilaRevisao } from "@/server/painel/dominio";
import type { PainelRepositorio } from "@/server/painel/portas";

import { estadoDoAmbiente, iniciarRodada } from "./ambiente";
import { demandaDoItem, obterCenario, pausa, type Cenario } from "./cenario";
import { encerrarSessoes, imprimirPedidos, painelDoTeste, totalDePedidos, type SessaoAberta } from "./contexto";
import { abrirSessaoDoServidor } from "./login";
import { confirmar, exigirOk, resultadoDe } from "./sigilo";

/**
 * WD8 T3: review (AC-10) through the panel's review adapter, on the scenario's items under
 * review: `a2` (ASSOCIAR into `a1`'s demanda), `b2` (NOVA_DEMANDA) and `r2` (REPROCESSAR). Own
 * servant session (6 mutations). Tracking codes are compared as booleans only (AC-3).
 */

const estado = estadoDoAmbiente();
const ativo = estado.ativo;

const ESPERA_REPROCESSAR_MS = 90_000;
const INTERVALO_LEITURA_MS = 5_000;

describe.skipIf(!ativo)("WD8 revisão (AC-10)", () => {
  let inicioDoArquivo = 0;
  let v1: SessaoAberta | undefined;
  let cenario: Cenario | undefined;

  function repositorio(): PainelRepositorio {
    if (v1 === undefined) throw new Error("sessão de revisão ausente");
    return painelDoTeste().repositorioPara(v1.token);
  }

  function dados(): Cenario {
    if (cenario === undefined) throw new Error("cenário ausente");
    return cenario;
  }

  beforeAll(async () => {
    iniciarRodada();
    inicioDoArquivo = totalDePedidos();
    cenario = await obterCenario();
    v1 = await abrirSessaoDoServidor("v1-revisao");
  }, 600_000);

  afterAll(async () => {
    await encerrarSessoes();
    imprimirPedidos("revisao", inicioDoArquivo);
  });

  it("revisoes lista os itens do cenário (a2, b2, r2) com candidatas", async () => {
    const primeira = exigirOk(await repositorio().revisoes({ pagina: 1, tamanho: 1 }), "revisoes (total)");
    confirmar(primeira.total >= 3, "total >= 3");
    const ultima = Math.max(1, Math.ceil(primeira.total / 100));
    confirmar((ultima - 1) * 100 <= 10_000, "última página dentro do deslocamento 10 000");
    const itens: ItemFilaRevisao[] = [];
    for (const pagina of ultima > 1 ? [ultima - 1, ultima] : [ultima]) {
      const lida = exigirOk(await repositorio().revisoes({ pagina, tamanho: 100 }), "revisoes (últimas páginas)");
      confirmar(lida.itens.length <= 100, "no máximo tamanho itens");
      itens.push(...lida.itens);
    }
    confirmar(
      itens.every((item, i) => i === 0 || Date.parse(itens[i - 1].criadoEm) <= Date.parse(item.criadoEm)),
      "mais antigo primeiro",
    );
    for (const chave of ["a2", "b2", "r2"] as const) {
      const item = itens.find((i) => i.ocorrenciaId === dados().itens[chave].ocorrenciaId);
      confirmar(item !== undefined, `${chave} listado`);
      confirmar((item?.candidatas ?? 0) >= 1, `${chave} com ao menos uma candidata`);
      expect(`${chave}:${item?.categoria.codigo ?? "ausente"}`).toBe(`${chave}:${dados().itens[chave].categoria}`);
    }
  });

  describe("ASSOCIAR (a2 na demanda de a1)", () => {
    let rodada = 0;
    /** Candidate demanda ids of a2's review detail; undefined until it was read. */
    let candidatasA2: readonly number[] | undefined;

    it("revisao: rodada, a ocorrência do cenário e a demanda de a1 entre as candidatas", async () => {
      const { a2 } = dados().itens;
      const detalhe = exigirOk(await repositorio().revisao(a2.ocorrenciaId), "revisao a2");
      expect(detalhe.ocorrencia.id).toBe(a2.ocorrenciaId);
      confirmar(detalhe.ocorrencia.codigoRastreio === a2.codigo, "codigoRastreio igual ao do relato");
      confirmar(detalhe.ocorrencia.descricao === a2.descricao, "descricao igual à enviada");
      confirmar(detalhe.rodada >= 1 && detalhe.rodada <= 32_767, "rodada em 1..32767");
      const alvo = demandaDoItem(dados(), "a1");
      confirmar(detalhe.candidatas.some((c) => c.demanda.id === alvo), "demanda de a1 é candidata");
      confirmar(
        detalhe.candidatas.every(
          (c, i) => i === 0 || detalhe.candidatas[i - 1].scoreFinal >= c.scoreFinal,
        ),
        "candidatas por scoreFinal decrescente",
      );
      rodada = detalhe.rodada;
      candidatasA2 = detalhe.candidatas.map((c) => c.demanda.id);
    });

    it("ASSOCIAR a uma demanda que não é candidata é requisicaoInvalida em demandaId", async () => {
      const naoCandidata = demandaDoItem(dados(), "sit");
      // Guard: if `sit` were a candidate of a2 this ASSOCIAR would succeed and move a2. A failed
      // check throws here, so the mutation below is never sent.
      confirmar(candidatasA2 !== undefined && rodada >= 1, "candidatas de a2 lidas");
      confirmar(!(candidatasA2 ?? []).includes(naoCandidata), "demanda de sit não é candidata de a2");
      const resultado = await repositorio().decidirRevisao({
        decisao: "ASSOCIAR",
        ocorrenciaId: dados().itens.a2.ocorrenciaId,
        demandaId: naoCandidata,
        rodada,
      });
      expect(resultadoDe(resultado)).toBe("requisicaoInvalida[demandaId]");
    });

    it("rodada antiga (outra rodada) é conflito", async () => {
      confirmar(rodada >= 1, "rodada conhecida");
      const resultado = await repositorio().decidirRevisao({
        decisao: "ASSOCIAR",
        ocorrenciaId: dados().itens.a2.ocorrenciaId,
        demandaId: demandaDoItem(dados(), "a1"),
        rodada: rodada + 1,
      });
      expect(resultadoDe(resultado)).toBe("conflito");
    });

    it("ASSOCIAR devolve a demanda escolhida; repetir é conflito; o item sai da revisão", async () => {
      const alvo = demandaDoItem(dados(), "a1");
      const pedido = {
        decisao: "ASSOCIAR" as const,
        ocorrenciaId: dados().itens.a2.ocorrenciaId,
        demandaId: alvo,
        rodada,
      };
      const resultado = await repositorio().decidirRevisao(pedido);
      expect(resultadoDe(resultado)).toBe("ok");
      const valor = exigirOk(resultado, "decidirRevisao ASSOCIAR");
      expect(valor.decisao).toBe("ASSOCIAR");
      expect(valor.decisao === "REPROCESSAR" ? "sem demanda" : valor.demandaId).toBe(alvo);
      expect(resultadoDe(await repositorio().decidirRevisao(pedido))).toBe("conflito");
      expect(resultadoDe(await repositorio().revisao(pedido.ocorrenciaId))).toBe("naoEncontrado");
      const demanda = exigirOk(await repositorio().demanda(alvo), "demanda de a1 (depois)");
      expect(demanda.totalOcorrencias).toBe(2);
      const ocorrencias = exigirOk(
        await repositorio().ocorrencias(alvo, { pagina: 1, tamanho: 100 }),
        "ocorrencias de a1 (depois)",
      );
      const movida = ocorrencias.itens.find((o) => o.id === pedido.ocorrenciaId);
      expect(movida?.origem ?? "ausente").toBe("REVISAO");
      confirmar(movida?.revisadaPor === v1?.nome, "revisadaPor = nome do servidor que decidiu");
    });
  });

  it("NOVA_DEMANDA (b2) devolve uma demanda nova, ABERTA, versao 0", async () => {
    const { b2 } = dados().itens;
    const detalhe = exigirOk(await repositorio().revisao(b2.ocorrenciaId), "revisao b2");
    confirmar(detalhe.candidatas.some((c) => c.demanda.id === demandaDoItem(dados(), "b1")), "demanda de b1 é candidata");
    const resultado = await repositorio().decidirRevisao({
      decisao: "NOVA_DEMANDA",
      ocorrenciaId: b2.ocorrenciaId,
      rodada: detalhe.rodada,
    });
    expect(resultadoDe(resultado)).toBe("ok");
    const valor = exigirOk(resultado, "decidirRevisao NOVA_DEMANDA");
    expect(valor.decisao).toBe("NOVA_DEMANDA");
    const nova = valor.decisao === "REPROCESSAR" ? 0 : valor.demandaId;
    confirmar(nova > 0 && nova !== demandaDoItem(dados(), "b1"), "id novo, diferente da demanda de b1");
    const demanda = exigirOk(await repositorio().demanda(nova), "demanda nova");
    expect(`${demanda.status}:${demanda.versao}:${demanda.totalOcorrencias}`).toBe("ABERTA:0:1");
    expect(demanda.categoria.codigo).toBe("ESGOTO");
    confirmar(demanda.historico.length === 1, "historico com a criação");
    confirmar(demanda.historico[0].gestorNome === v1?.nome, "criação com gestorNome do servidor");
    expect(resultadoDe(await repositorio().revisao(b2.ocorrenciaId))).toBe("naoEncontrado");
  });

  it("REPROCESSAR (r2) é aceito; depois o item é naoEncontrado ou volta numa rodada maior", async () => {
    const { r2 } = dados().itens;
    const detalhe = exigirOk(await repositorio().revisao(r2.ocorrenciaId), "revisao r2");
    confirmar(detalhe.candidatas.some((c) => c.demanda.id === demandaDoItem(dados(), "r1")), "demanda de r1 é candidata");
    const rodada = detalhe.rodada;
    const resultado = await repositorio().decidirRevisao({
      decisao: "REPROCESSAR",
      ocorrenciaId: r2.ocorrenciaId,
      rodada,
    });
    expect(resultadoDe(resultado)).toBe("ok");
    expect(exigirOk(resultado, "decidirRevisao REPROCESSAR").decisao).toBe("REPROCESSAR");

    // Each read after it must be one of the two outcomes the contract allows.
    const vistos = new Set<string>();
    let voltou = false;
    const limite = Date.now() + ESPERA_REPROCESSAR_MS;
    while (!voltou && Date.now() < limite) {
      const lido = await repositorio().revisao(r2.ocorrenciaId);
      if (lido.ok) {
        confirmar(lido.valor.rodada > rodada, "de volta à revisão só numa rodada maior");
        voltou = true;
        vistos.add("rodada maior");
      } else {
        expect(resultadoDe(lido)).toBe("naoEncontrado");
        vistos.add("naoEncontrado");
        await pausa(INTERVALO_LEITURA_MS);
      }
    }
    console.log(`[wd8] REPROCESSAR r2: observado ${[...vistos].join(", ")}; voltou à revisão em 90 s: ${voltou}`);
  }, 180_000);
});
