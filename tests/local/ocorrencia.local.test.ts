import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { PainelRepositorio } from "@/server/painel/portas";

import { estadoDoAmbiente, iniciarRodada } from "./ambiente";
import { demandaDoItem, obterCenario, pausa, type Cenario } from "./cenario";
import { encerrarSessoes, imprimirPedidos, painelDoTeste, totalDePedidos, type SessaoAberta } from "./contexto";
import { abrirSessaoDoServidor } from "./login";
import { confirmar, exigirOk, resultadoDe } from "./sigilo";

/**
 * WD8 T3: split and category correction (AC-11) through the panel's occurrence adapter, with
 * the run's servant session (V2 of the spec; 7 mutations). Layout as `SmokePainel` P-13/P-14:
 * `c1`+`c2` (split), `d1` alone (category: `reavaliacao` false), `e1`+`e2` with an ESGOTO
 * demanda `e3` at the same point (category of `e2`: `reavaliacao` true, then back in review in
 * round 2 with `e3`'s demanda as the candidate).
 */

const estado = estadoDoAmbiente();
const ativo = estado.ativo;

const ESPERA_REAVALIACAO_MS = 90_000;
const INTERVALO_LEITURA_MS = 5_000;

describe.skipIf(!ativo)("WD8 separar e corrigir categoria (AC-11)", () => {
  let inicioDoArquivo = 0;
  let v2: SessaoAberta | undefined;
  let cenario: Cenario | undefined;

  function repositorio(): PainelRepositorio {
    if (v2 === undefined) throw new Error("sessão v2 ausente");
    return painelDoTeste().repositorioPara(v2.token);
  }

  function dados(): Cenario {
    if (cenario === undefined) throw new Error("cenário ausente");
    return cenario;
  }

  beforeAll(async () => {
    iniciarRodada();
    inicioDoArquivo = totalDePedidos();
    cenario = await obterCenario();
    v2 = await abrirSessaoDoServidor("v2-ocorrencia");
  }, 600_000);

  afterAll(async () => {
    await encerrarSessoes();
    imprimirPedidos("ocorrencia", inicioDoArquivo);
  });

  describe("separar (c1 + c2)", () => {
    it("versao antiga é conflito (nada separado)", async () => {
      const demandaId = demandaDoItem(dados(), "c1");
      const detalhe = exigirOk(await repositorio().demanda(demandaId), "demanda c1");
      expect(detalhe.totalOcorrencias).toBe(2);
      const resultado = await repositorio().separar({
        ocorrenciaId: dados().itens.c2.ocorrenciaId,
        demandaId,
        versao: String(Number(detalhe.versao) + 1),
      });
      expect(resultadoDe(resultado)).toBe("conflito");
      const depois = exigirOk(await repositorio().demanda(demandaId), "demanda c1 (depois do conflito)");
      expect(`${depois.versao}:${depois.totalOcorrencias}`).toBe(`${detalhe.versao}:2`);
    });

    it("separar a segunda ocorrência dá demandaNovaId diferente; a antiga fica com uma", async () => {
      const demandaId = demandaDoItem(dados(), "c1");
      const detalhe = exigirOk(await repositorio().demanda(demandaId), "demanda c1");
      const resultado = await repositorio().separar({
        ocorrenciaId: dados().itens.c2.ocorrenciaId,
        demandaId,
        versao: detalhe.versao,
      });
      expect(resultadoDe(resultado)).toBe("ok");
      const { demandaNovaId } = exigirOk(resultado, "separar c2");
      confirmar(demandaNovaId > 0 && demandaNovaId !== demandaId, "demandaNovaId diferente de demandaId");
      const antiga = exigirOk(await repositorio().demanda(demandaId), "demanda c1 (depois)");
      expect(`${antiga.totalOcorrencias}:${antiga.relatos}`).toBe("1:1");
      expect(Number(antiga.versao)).toBe(Number(detalhe.versao) + 1);
      const nova = exigirOk(await repositorio().demanda(demandaNovaId), "demanda nova");
      expect(`${nova.status}:${nova.versao}:${nova.totalOcorrencias}`).toBe("ABERTA:0:1");
      expect(nova.categoria.id).toBe(dados().categorias.DEJETO);
      const ocorrencias = exigirOk(
        await repositorio().ocorrencias(demandaNovaId, { pagina: 1, tamanho: 10 }),
        "ocorrencias da nova",
      );
      expect(ocorrencias.itens.map((o) => o.id).join(",")).toBe(String(dados().itens.c2.ocorrenciaId));
      expect(ocorrencias.itens[0].origem ?? "ausente").toBe("MANUAL");
      const porCodigo = exigirOk(await repositorio().demandaPorCodigo(dados().itens.c2.codigo), "demandaPorCodigo c2");
      expect(porCodigo.id).toBe(demandaNovaId);
    });

    it("separar a única ocorrência é conflito ocorrenciaUnica", async () => {
      const demandaId = demandaDoItem(dados(), "c1");
      const detalhe = exigirOk(await repositorio().demanda(demandaId), "demanda c1 (uma ocorrência)");
      const resultado = await repositorio().separar({
        ocorrenciaId: dados().itens.c1.ocorrenciaId,
        demandaId,
        versao: detalhe.versao,
      });
      expect(resultadoDe(resultado)).toBe("conflito/ocorrenciaUnica");
    });
  });

  describe("corrigir categoria", () => {
    it("ocorrência única (d1): reavaliacao false com a mesma demanda; a demanda muda de categoria", async () => {
      const demandaId = demandaDoItem(dados(), "d1");
      const detalhe = exigirOk(await repositorio().demanda(demandaId), "demanda d1");
      expect(detalhe.categoria.id).toBe(dados().categorias.POSTE_CAIDO);
      const resultado = await repositorio().corrigirCategoria({
        ocorrenciaId: dados().itens.d1.ocorrenciaId,
        demandaId,
        versao: detalhe.versao,
        categoriaId: dados().categorias.DEJETO,
      });
      expect(resultadoDe(resultado)).toBe("ok");
      const valor = exigirOk(resultado, "corrigirCategoria d1");
      expect(valor.reavaliacao).toBe(false);
      expect(valor.reavaliacao ? "sem demanda" : valor.demandaId).toBe(demandaId);
      const depois = exigirOk(await repositorio().demanda(demandaId), "demanda d1 (depois)");
      expect(depois.categoria.id).toBe(dados().categorias.DEJETO);
      expect(Number(depois.versao)).toBe(Number(detalhe.versao) + 1);
      expect(depois.historico.length).toBe(detalhe.historico.length);
    });

    it("categoria inalterada é requisicaoInvalida em categoriaId", async () => {
      const demandaId = demandaDoItem(dados(), "d1");
      const detalhe = exigirOk(await repositorio().demanda(demandaId), "demanda d1");
      const resultado = await repositorio().corrigirCategoria({
        ocorrenciaId: dados().itens.d1.ocorrenciaId,
        demandaId,
        versao: detalhe.versao,
        categoriaId: dados().categorias.DEJETO,
      });
      expect(resultadoDe(resultado)).toBe("requisicaoInvalida[categoriaId]");
    });

    it("versao antiga é conflito", async () => {
      const demandaId = demandaDoItem(dados(), "d1");
      const detalhe = exigirOk(await repositorio().demanda(demandaId), "demanda d1");
      const resultado = await repositorio().corrigirCategoria({
        ocorrenciaId: dados().itens.d1.ocorrenciaId,
        demandaId,
        versao: String(Number(detalhe.versao) - 1),
        categoriaId: dados().categorias.POSTE_CAIDO,
      });
      expect(resultadoDe(resultado)).toBe("conflito");
    });

    it(
      "ocorrência com outras (e2): reavaliacao true; a antiga mantém a categoria; e2 volta à revisão na rodada 2",
      async () => {
        const demandaId = demandaDoItem(dados(), "e1");
        const detalhe = exigirOk(await repositorio().demanda(demandaId), "demanda e1");
        expect(detalhe.totalOcorrencias).toBe(2);
        const resultado = await repositorio().corrigirCategoria({
          ocorrenciaId: dados().itens.e2.ocorrenciaId,
          demandaId,
          versao: detalhe.versao,
          categoriaId: dados().categorias.ESGOTO,
        });
        expect(resultadoDe(resultado)).toBe("ok");
        expect(exigirOk(resultado, "corrigirCategoria e2").reavaliacao).toBe(true);
        const antiga = exigirOk(await repositorio().demanda(demandaId), "demanda e1 (depois)");
        expect(`${antiga.totalOcorrencias}:${antiga.relatos}`).toBe("1:1");
        expect(antiga.categoria.id).toBe(dados().categorias.BURACO);
        expect(Number(antiga.versao)).toBe(Number(detalhe.versao) + 1);

        // P-14: matched again with the new category, it lands in review in round 2 with the
        // ESGOTO demanda of the same point (`e3`) as its only candidate.
        const alvo = demandaDoItem(dados(), "e3");
        const limite = Date.now() + ESPERA_REAVALIACAO_MS;
        let detalheRevisao: Awaited<ReturnType<PainelRepositorio["revisao"]>> | undefined;
        while (Date.now() < limite) {
          const lido = await repositorio().revisao(dados().itens.e2.ocorrenciaId);
          if (lido.ok) {
            detalheRevisao = lido;
            break;
          }
          expect(resultadoDe(lido)).toBe("naoEncontrado");
          await pausa(INTERVALO_LEITURA_MS);
        }
        confirmar(detalheRevisao?.ok === true, "e2 em revisão em até 90 s");
        if (detalheRevisao === undefined || !detalheRevisao.ok) return;
        const revisao = detalheRevisao.valor;
        expect(revisao.rodada).toBe(2);
        expect(revisao.ocorrencia.categoria.id).toBe(dados().categorias.ESGOTO);
        expect(revisao.candidatas.map((c) => c.demanda.id).join(",")).toBe(String(alvo));
      },
      180_000,
    );
  });
});
