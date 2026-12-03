import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { PainelRepositorio } from "@/server/painel/portas";

import { estadoDoAmbiente, iniciarRodada } from "./ambiente";
import { demandaDoItem, obterCenario, type Cenario } from "./cenario";
import { encerrarSessoes, imprimirPedidos, painelDoTeste, totalDePedidos, type SessaoAberta } from "./contexto";
import { ADMIN, abrirSessao } from "./login";
import { confirmar, exigirOk, resultadoDe } from "./sigilo";

/**
 * WD8 T3: union (AC-12) through the panel's union adapter, with an admin session (S1 of the
 * spec; 7 mutations, 6 of them on the union route, under its 10/min). Three BURACO demandas of
 * the scenario: `unis` survives, `unia` is absorbed, `unic` is closed here first and used as the
 * closed origin. IRREVERSIBLE on the BE-0 database (synthetic data of this run only).
 */

const estado = estadoDoAmbiente();
const ativo = estado.ativo;

describe.skipIf(!ativo)("WD8 unir demandas (AC-12)", () => {
  let inicioDoArquivo = 0;
  let s1: SessaoAberta | undefined;
  let cenario: Cenario | undefined;

  function repositorio(): PainelRepositorio {
    if (s1 === undefined) throw new Error("sessão de união ausente");
    return painelDoTeste().repositorioPara(s1.token);
  }

  function id(chave: "unis" | "unia" | "unic" | "e3"): number {
    if (cenario === undefined) throw new Error("cenário ausente");
    return demandaDoItem(cenario, chave);
  }

  async function versaoDe(demandaId: number, passo: string): Promise<string> {
    return exigirOk(await repositorio().demanda(demandaId), passo).versao;
  }

  beforeAll(async () => {
    iniciarRodada();
    inicioDoArquivo = totalDePedidos();
    cenario = await obterCenario();
    s1 = await abrirSessao(ADMIN, "s1-uniao");
  }, 600_000);

  afterAll(async () => {
    await encerrarSessoes();
    imprimirPedidos("uniao", inicioDoArquivo);
  });

  it("preparo: unic fechada (ABERTA -> RESOLVIDA)", async () => {
    const detalhe = exigirOk(await repositorio().demanda(id("unic")), "demanda unic");
    expect(detalhe.status).toBe("ABERTA");
    const resultado = await repositorio().alterarSituacao({
      demandaId: id("unic"),
      status: "RESOLVIDA",
      versao: detalhe.versao,
    });
    expect(resultadoDe(resultado)).toBe("ok");
    expect(exigirOk(resultado, "alterarSituacao unic").status).toBe("RESOLVIDA");
  });

  it("candidatasUniao lista a parceira aberta e não a fechada", async () => {
    const semBusca = exigirOk(await repositorio().candidatasUniao(id("unis")), "candidatasUniao unis");
    confirmar(semBusca.length <= 20, "no máximo 20");
    confirmar(
      semBusca.every(
        (c) =>
          c.demanda.id !== id("unis") &&
          c.demanda.categoria.id === cenario?.categorias.BURACO &&
          (c.demanda.status === "ABERTA" || c.demanda.status === "EM_ANDAMENTO"),
      ),
      "mesma categoria, abertas, sem a própria",
    );
    confirmar(
      semBusca.every((c, i) => i === 0 || semBusca[i - 1].distanciaMetros <= c.distanciaMetros),
      "mais perto primeiro",
    );
    confirmar(!semBusca.some((c) => c.demanda.id === id("unic")), "unic (fechada) ausente sem busca");

    const parceira = exigirOk(
      await repositorio().candidatasUniao(id("unis"), String(id("unia"))),
      "candidatasUniao unis q=unia",
    );
    confirmar(parceira.some((c) => c.demanda.id === id("unia")), "unia listada pela busca do id");
    const fechada = exigirOk(
      await repositorio().candidatasUniao(id("unis"), String(id("unic"))),
      "candidatasUniao unis q=unic",
    );
    confirmar(!fechada.some((c) => c.demanda.id === id("unic")), "unic ausente mesmo pela busca do id");
  });

  it("versao antiga da sobrevivente é conflito", async () => {
    const resultado = await repositorio().unir({
      demandaId: id("unis"),
      origemId: id("unia"),
      versao: String(Number(await versaoDe(id("unis"), "demanda unis")) + 1),
      versaoOrigem: await versaoDe(id("unia"), "demanda unia"),
    });
    expect(resultadoDe(resultado)).toBe("conflito");
  });

  it("versaoOrigem antiga é conflito", async () => {
    const resultado = await repositorio().unir({
      demandaId: id("unis"),
      origemId: id("unia"),
      versao: await versaoDe(id("unis"), "demanda unis"),
      versaoOrigem: String(Number(await versaoDe(id("unia"), "demanda unia")) + 5),
    });
    expect(resultadoDe(resultado)).toBe("conflito");
  });

  it("origem de outra categoria é requisicaoInvalida em origemId", async () => {
    const resultado = await repositorio().unir({
      demandaId: id("unis"),
      origemId: id("e3"),
      versao: await versaoDe(id("unis"), "demanda unis"),
      versaoOrigem: await versaoDe(id("e3"), "demanda e3"),
    });
    expect(resultadoDe(resultado)).toBe("requisicaoInvalida[origemId]");
  });

  it("origem fechada é conflito demandaEncerrada", async () => {
    const resultado = await repositorio().unir({
      demandaId: id("unis"),
      origemId: id("unic"),
      versao: await versaoDe(id("unis"), "demanda unis"),
      versaoOrigem: await versaoDe(id("unic"), "demanda unic"),
    });
    expect(resultadoDe(resultado)).toBe("conflito/demandaEncerrada");
  });

  it("unir devolve a sobrevivente com um item em unioes; repetir é naoEncontrado; a absorvida some", async () => {
    const versao = await versaoDe(id("unis"), "demanda unis");
    const pedido = {
      demandaId: id("unis"),
      origemId: id("unia"),
      versao,
      versaoOrigem: await versaoDe(id("unia"), "demanda unia"),
    };
    const resultado = await repositorio().unir(pedido);
    expect(resultadoDe(resultado)).toBe("ok");
    const sobrevivente = exigirOk(resultado, "unir");
    expect(sobrevivente.id).toBe(id("unis"));
    expect(Number(sobrevivente.versao)).toBe(Number(versao) + 1);
    expect(`${sobrevivente.totalOcorrencias}:${sobrevivente.relatos}`).toBe("2:2");
    expect(sobrevivente.unioes.length).toBe(1);
    expect(sobrevivente.unioes[0].demandaId).toBe(id("unia"));
    confirmar(sobrevivente.unioes[0].gestorNome === s1?.nome, "unioes: gestorNome do administrador");
    confirmar(sobrevivente.unioes[0].numeroProtocolo === undefined, "unioes: sem protocolo (a absorvida não tinha)");

    expect(resultadoDe(await repositorio().unir(pedido))).toBe("naoEncontrado");
    expect(resultadoDe(await repositorio().demanda(id("unia")))).toBe("naoEncontrado");
    expect(resultadoDe(await repositorio().candidatasUniao(id("unia")))).toBe("naoEncontrado");
    const relida = exigirOk(await repositorio().demanda(id("unis")), "demanda unis (relida)");
    expect(relida.unioes.map((u) => u.demandaId).join(",")).toBe(String(id("unia")));
    const ocorrencias = exigirOk(
      await repositorio().ocorrencias(id("unis"), { pagina: 1, tamanho: 10 }),
      "ocorrencias unis",
    );
    const movida = ocorrencias.itens.find((o) => o.id === cenario?.itens.unia.ocorrenciaId);
    expect(movida?.origem ?? "ausente").toBe("MANUAL");
  });
});
