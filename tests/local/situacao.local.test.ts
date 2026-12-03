import { randomBytes } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { PainelRepositorio } from "@/server/painel/portas";

import { ambiente, estadoDoAmbiente, iniciarRodada } from "./ambiente";
import { demandaDoItem, obterCenario, type Cenario } from "./cenario";
import { encerrarSessoes, imprimirPedidos, painelDoTeste, totalDePedidos, type SessaoAberta } from "./contexto";
import { abrirSessaoDoServidor } from "./login";
import { confirmar, exigirOk, registrarSentinela, resultadoDe } from "./sigilo";

/**
 * WD8 T3: status change (AC-9) through the panel's `alterarSituacao` adapter, on the scenario's
 * single-report demanda `sit`, with the run's servant session (V1 of the spec; its own session,
 * so its 20/min mutation bucket holds the 8 mutations of this file). Protocols and the reason
 * are unique per run, registered as sentinels and compared as booleans only (AC-3).
 */

const estado = estadoDoAmbiente();
const ativo = estado.ativo;

/** A protocol unique to this run (ASCII, one line: stored as sent after canonicalization). */
function protocoloDaRodada(prefixo: string): string {
  const valor = `${prefixo}-R${ambiente().rodada}-${randomBytes(5).toString("hex").toUpperCase()}`;
  registrarSentinela(valor);
  return valor;
}

describe.skipIf(!ativo)("WD8 mudança de situação (AC-9)", () => {
  let inicioDoArquivo = 0;
  let v1: SessaoAberta | undefined;
  let cenario: Cenario | undefined;
  let protocolo = "";
  let versao = "";

  function repositorio(): PainelRepositorio {
    if (v1 === undefined) throw new Error("sessão v1 ausente");
    return painelDoTeste().repositorioPara(v1.token);
  }

  function sit(): number {
    if (cenario === undefined) throw new Error("cenário ausente");
    return demandaDoItem(cenario, "sit");
  }

  beforeAll(async () => {
    iniciarRodada();
    inicioDoArquivo = totalDePedidos();
    cenario = await obterCenario();
    v1 = await abrirSessaoDoServidor("v1-situacao");
    protocolo = protocoloDaRodada("WD8");
  }, 600_000);

  afterAll(async () => {
    await encerrarSessoes();
    imprimirPedidos("situacao", inicioDoArquivo);
  });

  it("ABERTA -> EM_ANDAMENTO com protocolo da rodada: versao +1 e protocolo devolvido", async () => {
    const antes = exigirOk(await repositorio().demanda(sit()), "demanda sit (antes)");
    expect(antes.status).toBe("ABERTA");
    confirmar(antes.numeroProtocolo === undefined, "sit ainda sem protocolo");
    const resultado = await repositorio().alterarSituacao({
      demandaId: sit(),
      status: "EM_ANDAMENTO",
      versao: antes.versao,
      numeroProtocolo: protocolo,
    });
    expect(resultadoDe(resultado)).toBe("ok");
    const detalhe = exigirOk(resultado, "alterarSituacao EM_ANDAMENTO");
    expect(detalhe.id).toBe(sit());
    expect(detalhe.status).toBe("EM_ANDAMENTO");
    expect(Number(detalhe.versao)).toBe(Number(antes.versao) + 1);
    confirmar(detalhe.numeroProtocolo === protocolo, "protocolo devolvido igual ao enviado");
    expect([...detalhe.transicoesPermitidas].sort().join(",")).toBe("REJEITADA,RESOLVIDA");
    const ultimo = detalhe.historico[detalhe.historico.length - 1];
    expect(`${ultimo.statusAnterior ?? "ausente"}->${ultimo.status}`).toBe("ABERTA->EM_ANDAMENTO");
    confirmar(ultimo.gestorNome === v1?.nome, "historico: gestorNome do servidor");
    confirmar(ultimo.motivo === undefined, "historico: sem motivo fora de reabertura");
    versao = detalhe.versao;
  });

  it("fila com q = trecho do protocolo da rodada (AC-7): sit encontrada, sem diferença de caixa", async () => {
    confirmar(versao !== "", "sit em EM_ANDAMENTO com o protocolo da rodada");
    // `WD8-R<N>-<10 hex>`: the slice after `WD8-` keeps the run and the random part (13 chars),
    // so only this run's protocol can contain it. Letters make it a protocol search, not an id.
    const trecho = protocolo.slice(4);
    confirmar([...trecho].length >= 8 && /[A-Z]/.test(trecho), "trecho com 8+ caracteres e letras");
    registrarSentinela(trecho, trecho.toLowerCase());
    for (const [rotulo, q] of [
      ["como gravado", trecho],
      ["em minúsculas", trecho.toLowerCase()],
    ] as const) {
      const pagina = exigirOk(
        await repositorio().fila({ aba: "abertas", q, pagina: 1, tamanho: 100 }),
        `fila q por protocolo (${rotulo})`,
      );
      confirmar(pagina.itens.some((d) => d.id === sit()), `sit encontrada pelo trecho (${rotulo})`);
      confirmar(
        pagina.itens.every((d) => (d.numeroProtocolo ?? "").toLowerCase().includes(trecho.toLowerCase())),
        `todo item contém o trecho no protocolo (${rotulo})`,
      );
      confirmar(pagina.total === pagina.itens.length, `total igual aos itens listados (${rotulo})`);
    }
  });

  it("versao antiga é conflito", async () => {
    confirmar(versao !== "", "versao atual conhecida");
    const antiga = String(Number(versao) - 1);
    const resultado = await repositorio().alterarSituacao({ demandaId: sit(), status: "RESOLVIDA", versao: antiga });
    expect(resultadoDe(resultado)).toBe("conflito");
  });

  it("o mesmo status é requisicaoInvalida transicaoInvalida", async () => {
    const resultado = await repositorio().alterarSituacao({ demandaId: sit(), status: "EM_ANDAMENTO", versao });
    expect(resultadoDe(resultado)).toBe("requisicaoInvalida/transicaoInvalida[]");
  });

  it("um protocolo diferente é conflito protocoloDefinido", async () => {
    const outro = protocoloDaRodada("OUTRO");
    const resultado = await repositorio().alterarSituacao({
      demandaId: sit(),
      status: "RESOLVIDA",
      versao,
      numeroProtocolo: outro,
    });
    expect(resultadoDe(resultado)).toBe("conflito/protocoloDefinido");
  });

  it("o mesmo protocolo em outra demanda é conflito protocoloEmUso", async () => {
    if (cenario === undefined) throw new Error("cenário ausente");
    const outraId = demandaDoItem(cenario, "a1");
    const outra = exigirOk(await repositorio().demanda(outraId), "demanda a1");
    expect(outra.status).toBe("ABERTA");
    const resultado = await repositorio().alterarSituacao({
      demandaId: outraId,
      status: "EM_ANDAMENTO",
      versao: outra.versao,
      numeroProtocolo: protocolo,
    });
    expect(resultadoDe(resultado)).toBe("conflito/protocoloEmUso");
    const depois = exigirOk(await repositorio().demanda(outraId), "demanda a1 (depois)");
    expect(`${depois.status}:${depois.versao}`).toBe(`ABERTA:${outra.versao}`);
    confirmar(depois.numeroProtocolo === undefined, "a1 continua sem protocolo");
  });

  it("-> RESOLVIDA: encerradoEm presente, protocolo mantido, transições de reabertura", async () => {
    const resultado = await repositorio().alterarSituacao({ demandaId: sit(), status: "RESOLVIDA", versao });
    expect(resultadoDe(resultado)).toBe("ok");
    const detalhe = exigirOk(resultado, "alterarSituacao RESOLVIDA");
    expect(detalhe.status).toBe("RESOLVIDA");
    expect(Number(detalhe.versao)).toBe(Number(versao) + 1);
    confirmar(detalhe.encerradoEm !== undefined, "encerradoEm presente");
    confirmar(detalhe.numeroProtocolo === protocolo, "protocolo mantido");
    expect([...detalhe.transicoesPermitidas].sort().join(",")).toBe("ABERTA,EM_ANDAMENTO");
    versao = detalhe.versao;
  });

  it("reabrir sem motivo é recusado (motivo)", async () => {
    const resultado = await repositorio().alterarSituacao({ demandaId: sit(), status: "ABERTA", versao });
    expect(resultadoDe(resultado)).toBe("requisicaoInvalida[motivo]");
  });

  it("reabrir com motivo: ABERTA, sem encerradoEm, motivo no historico", async () => {
    const motivo = `Reaberta WD8 R${ambiente().rodada} ${randomBytes(5).toString("hex")}`;
    registrarSentinela(motivo);
    const resultado = await repositorio().alterarSituacao({ demandaId: sit(), status: "ABERTA", versao, motivo });
    expect(resultadoDe(resultado)).toBe("ok");
    const detalhe = exigirOk(resultado, "alterarSituacao reabertura");
    expect(detalhe.status).toBe("ABERTA");
    expect(Number(detalhe.versao)).toBe(Number(versao) + 1);
    confirmar(detalhe.encerradoEm === undefined, "encerradoEm ausente após reabrir");
    confirmar(detalhe.numeroProtocolo === protocolo, "protocolo mantido após reabrir");
    const ultimo = detalhe.historico[detalhe.historico.length - 1];
    expect(`${ultimo.statusAnterior ?? "ausente"}->${ultimo.status}`).toBe("RESOLVIDA->ABERTA");
    confirmar(ultimo.motivo === motivo, "historico: motivo da reabertura igual ao enviado");
    confirmar(
      detalhe.historico.slice(0, -1).every((evento) => evento.motivo === undefined),
      "motivo só na linha da reabertura",
    );
    const relido = exigirOk(await repositorio().demanda(sit()), "demanda sit (relida)");
    expect(relido.versao).toBe(detalhe.versao);
    confirmar(relido.historico[relido.historico.length - 1].motivo === motivo, "motivo também na releitura");
  });
});
