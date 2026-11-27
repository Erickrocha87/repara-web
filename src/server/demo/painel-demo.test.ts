// @vitest-environment node
import { describe, expect, it } from "vitest";

import type { Resultado } from "@/server/api/falhas";
import { ID_TOKEN_DEMO, type FiltroFila, type StatusDemanda } from "@/server/painel/dominio";
import type { Painel, PainelRepositorio } from "@/server/painel/portas";

import { CATEGORIAS_DEMO, FOTO_DEMO_PNG_BASE64 } from "./fixtures";
import { criarPainelDemo } from "./painel-demo";

const AGORA = new Date("2026-11-22T12:00:00Z");

const TRANSICAO_RECUSADA = {
  tipo: "requisicaoInvalida",
  campos: [],
  causa: "transicaoInvalida",
} as const;

function valor<T>(r: Resultado<T>): T {
  if (!r.ok) throw new Error(`falha inesperada: ${r.falha.tipo}`);
  return r.valor;
}

function tipoDaFalha<T>(r: Resultado<T>): string {
  return r.ok ? "ok" : r.falha.tipo;
}

/** The demo's equivalent of the Google flow: a fresh `vinculo` plus the stand-in ID token. */
async function entrarNaDemo(painel: Painel) {
  const inicio = valor(await painel.autenticacao.iniciar());
  return valor(await painel.autenticacao.entrar({ idToken: ID_TOKEN_DEMO, vinculo: inicio.vinculo }));
}

async function preparar(relogio: () => Date = () => AGORA) {
  const painel = criarPainelDemo({ agora: relogio });
  const sessao = await entrarNaDemo(painel);
  return { painel, sessao, repo: painel.repositorioPara(sessao.token) };
}

const ABERTAS: FiltroFila = { aba: "abertas", pagina: 1, tamanho: 50 };

async function ids(repo: PainelRepositorio, filtro: FiltroFila): Promise<number[]> {
  return valor(await repo.fila(filtro)).itens.map((d) => d.id);
}

describe("autenticacao demo", () => {
  it("iniciar devolve nonce, vinculo de 43 caracteres base64url e expiracao futura, sem contato externo", async () => {
    const painel = criarPainelDemo({ agora: () => AGORA });
    const inicio = valor(await painel.autenticacao.iniciar());
    expect(inicio.vinculo).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(inicio.nonce.length).toBeGreaterThan(5);
    expect(new Date(inicio.expiraEm).getTime()).toBeGreaterThan(AGORA.getTime());
    const outro = valor(await painel.autenticacao.iniciar());
    expect(outro.vinculo).not.toBe(inicio.vinculo);
  });

  it("aceita so o token de demonstracao com um vinculo emitido", async () => {
    const painel = criarPainelDemo({ agora: () => AGORA });
    const { vinculo } = valor(await painel.autenticacao.iniciar());
    expect(tipoDaFalha(await painel.autenticacao.entrar({ idToken: "outro", vinculo }))).toBe(
      "tokenGoogleInvalido",
    );
    const desconhecido = "x".repeat(43);
    expect(
      tipoDaFalha(await painel.autenticacao.entrar({ idToken: ID_TOKEN_DEMO, vinculo: desconhecido })),
    ).toBe("tokenGoogleInvalido");
  });

  it("o vinculo e de uso unico, mesmo depois de uma tentativa com token errado", async () => {
    const painel = criarPainelDemo({ agora: () => AGORA });
    const { vinculo } = valor(await painel.autenticacao.iniciar());
    valor(await painel.autenticacao.entrar({ idToken: ID_TOKEN_DEMO, vinculo }));
    expect(tipoDaFalha(await painel.autenticacao.entrar({ idToken: ID_TOKEN_DEMO, vinculo }))).toBe(
      "tokenGoogleInvalido",
    );
    const outro = valor(await painel.autenticacao.iniciar());
    await painel.autenticacao.entrar({ idToken: "errado", vinculo: outro.vinculo });
    expect(
      tipoDaFalha(await painel.autenticacao.entrar({ idToken: ID_TOKEN_DEMO, vinculo: outro.vinculo })),
    ).toBe("tokenGoogleInvalido");
  });

  it("os vinculos pendentes tem teto: o mais antigo cai, os recentes seguem validos", async () => {
    const painel = criarPainelDemo({ agora: () => AGORA });
    const primeiro = valor(await painel.autenticacao.iniciar()).vinculo;
    for (let i = 0; i < 100; i++) valor(await painel.autenticacao.iniciar());
    expect(tipoDaFalha(await painel.autenticacao.entrar({ idToken: ID_TOKEN_DEMO, vinculo: primeiro }))).toBe(
      "tokenGoogleInvalido",
    );
    const ultimo = valor(await painel.autenticacao.iniciar()).vinculo;
    valor(await painel.autenticacao.entrar({ idToken: ID_TOKEN_DEMO, vinculo: ultimo }));
  });

  it("o vinculo vence em 10 minutos", async () => {
    let agora = AGORA;
    const painel = criarPainelDemo({ agora: () => agora });
    const { vinculo } = valor(await painel.autenticacao.iniciar());
    agora = new Date(AGORA.getTime() + 10 * 60 * 1000);
    expect(tipoDaFalha(await painel.autenticacao.entrar({ idToken: ID_TOKEN_DEMO, vinculo }))).toBe(
      "tokenGoogleInvalido",
    );
  });

  it("devolve token, expiracao futura e o gestor fictício", async () => {
    const { sessao } = await preparar();
    expect(sessao.token.length).toBeGreaterThan(10);
    expect(new Date(sessao.expiraEm).getTime()).toBeGreaterThan(AGORA.getTime());
    // The demo manager is an administrator by default so the PW5 page can be tried in demo mode.
    expect(sessao.gestor.papel).toBe("ADMINISTRADOR");
    expect(sessao.gestor.nome).toContain("fictício");
  });

  it("encerrar invalida o token", async () => {
    const { painel, sessao } = await preparar();
    expect(valor(await painel.autenticacao.gestorAtual(sessao.token)).nome).toBe(sessao.gestor.nome);
    valor(await painel.autenticacao.encerrar(sessao.token));
    expect(tipoDaFalha(await painel.autenticacao.gestorAtual(sessao.token))).toBe("naoAutenticado");
    expect(tipoDaFalha(await painel.repositorioPara(sessao.token).contadores())).toBe("naoAutenticado");
  });

  it("a sessao vence com o relogio", async () => {
    let agora = AGORA;
    const { painel, sessao } = await preparar(() => agora);
    agora = new Date(new Date(sessao.expiraEm).getTime() + 1);
    expect(tipoDaFalha(await painel.autenticacao.gestorAtual(sessao.token))).toBe("naoAutenticado");
  });

  it("repositorio com token desconhecido nao devolve dado algum", async () => {
    const painel = criarPainelDemo({ agora: () => AGORA });
    const repo = painel.repositorioPara("token-falso");
    expect(tipoDaFalha(await repo.fila(ABERTAS))).toBe("naoAutenticado");
    expect(tipoDaFalha(await repo.demanda(1))).toBe("naoAutenticado");
    expect(tipoDaFalha(await repo.revisoes())).toBe("naoAutenticado");
    expect(tipoDaFalha(await repo.foto("11-1"))).toBe("naoAutenticado");
  });
});

describe("fixtures", () => {
  const MARCA = /demo/i;

  it("todo endereco, bairro, protocolo e descricao de TODAS as demandas e ocorrencias levam a marca de demonstracao", async () => {
    const { repo } = await preparar();
    const demandas = [
      ...valor(await repo.fila({ aba: "abertas", pagina: 1, tamanho: 100 })).itens,
      ...valor(await repo.fila({ aba: "encerradas", pagina: 1, tamanho: 100 })).itens,
    ];
    const revisoes = valor(await repo.revisoes());
    const ocorrencias = [
      ...(
        await Promise.all(
          demandas.map(async (d) => valor(await repo.ocorrencias(d.id, { pagina: 1, tamanho: 100 })).itens),
        )
      ).flat(),
      ...revisoes.map((r) => r.ocorrencia),
    ];
    const textos: string[] = [];
    for (const d of demandas) {
      for (const t of [d.endereco, d.bairro, d.numeroProtocolo]) if (t !== undefined) textos.push(t);
    }
    for (const r of revisoes) {
      if (r.ocorrencia.endereco !== undefined) textos.push(r.ocorrencia.endereco);
      for (const c of r.candidatas) {
        for (const t of [c.demanda.endereco, c.demanda.bairro, c.demanda.numeroProtocolo]) {
          if (t !== undefined) textos.push(t);
        }
      }
    }
    for (const o of ocorrencias) textos.push(o.descricao);

    // Both tabs and both kinds of occurrence were really covered.
    expect(demandas.map((d) => d.status)).toEqual(
      expect.arrayContaining(["ABERTA", "EM_ANDAMENTO", "RESOLVIDA", "REJEITADA"]),
    );
    expect(ocorrencias.length).toBeGreaterThanOrEqual(12);
    expect(textos.length).toBeGreaterThan(20);
    for (const t of textos) expect(t, t).toMatch(MARCA);
  });

  it("nao traz e-mail real nem categoria vazia", async () => {
    const { repo } = await preparar();
    const texto = JSON.stringify(valor(await repo.revisoes()));
    expect(texto).not.toMatch(/@/);
    for (const c of CATEGORIAS_DEMO) expect(c.nome.length).toBeGreaterThan(0);
  });

  it("a foto de demonstracao e um PNG pequeno, opaco e marcado", async () => {
    const { repo } = await preparar();
    const { bytes, contentType } = valor(await repo.foto("11-1"));
    expect(contentType).toBe("image/png");
    expect(Buffer.from(bytes.subarray(0, 8)).toString("hex")).toBe("89504e470d0a1a0a");
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    expect([dv.getUint32(16), dv.getUint32(20)]).toEqual([64, 40]);
    // 8-bit RGB (color type 2): no alpha channel, so fully opaque.
    expect([bytes[24], bytes[25]]).toEqual([8, 2]);
    expect(bytes.length).toBeLessThan(2048);
    expect(Buffer.from(FOTO_DEMO_PNG_BASE64, "base64").equals(Buffer.from(bytes))).toBe(true);
  });
});

describe("relogio", () => {
  it("as datas da semente seguem o dia corrente, nao o inicio do processo", async () => {
    let agora = AGORA;
    const { repo } = await preparar(() => agora);
    const antes = valor(await repo.demanda(4)).criadoEm;
    agora = new Date(AGORA.getTime() + 10 * 24 * 60 * 60 * 1000);
    // refresh the session: it expires after 8 h of the fake clock
    const painel = criarPainelDemo({ agora: () => agora });
    const sessao = await entrarNaDemo(painel);
    const depois = valor(await painel.repositorioPara(sessao.token).demanda(4)).criadoEm;
    // d4 was created 3 days before the start of the current day in both cases
    expect(antes).toBe("2026-11-19T00:00:00.000Z");
    expect(depois).toBe("2026-11-29T00:00:00.000Z");
  });

  it("uma demanda criada por mutacao guarda o instante real", async () => {
    const { repo } = await preparar();
    const { demandaNovaId } = valor(await repo.separar(13));
    expect(valor(await repo.demanda(demandaNovaId)).criadoEm).toBe(AGORA.toISOString());
  });
});

describe("fila", () => {
  it("abertas: mais relatos primeiro e, no empate, a mais antiga", async () => {
    const { repo } = await preparar();
    // d1 (3 relatos), d2 (2), depois 1 relato: d3 (12 dias), d4 (3 dias), d7 (1 dia).
    expect(await ids(repo, ABERTAS)).toEqual([1, 2, 3, 4, 7]);
  });

  it("encerradas: encerrada mais recente primeiro (A7)", async () => {
    const { repo } = await preparar();
    expect(await ids(repo, { aba: "encerradas", pagina: 1, tamanho: 50 })).toEqual([5, 6]);
  });

  it("devolve totais por aba e total filtrado", async () => {
    const { repo } = await preparar();
    const r = valor(await repo.fila({ ...ABERTAS, categoriaId: 1 }));
    expect(r.total).toBe(3);
    expect(r.totaisPorAba).toEqual({ abertas: 5, encerradas: 2 });
  });

  it("filtra por situacao, categoria e bairro", async () => {
    const { repo } = await preparar();
    expect(await ids(repo, { ...ABERTAS, status: "EM_ANDAMENTO" })).toEqual([3]);
    expect(await ids(repo, { ...ABERTAS, categoriaId: 2 })).toEqual([2]);
    expect(await ids(repo, { ...ABERTAS, bairro: "Bairro Demo Norte" })).toEqual([1, 3, 4]);
  });

  it("situacao fora da aba e requisicao invalida", async () => {
    const { repo } = await preparar();
    const r = await repo.fila({ ...ABERTAS, status: "RESOLVIDA" });
    expect(!r.ok && r.falha).toEqual({ tipo: "requisicaoInvalida", campos: ["status"] });
  });

  it("busca por protocolo, endereco e codigo de rastreio", async () => {
    const { repo } = await preparar();
    expect(await ids(repo, { ...ABERTAS, q: "demo-0003" })).toEqual([3]);
    expect(await ids(repo, { ...ABERTAS, q: "inventada" })).toEqual([2]);
    expect(await ids(repo, { ...ABERTAS, q: "RPR-FAKE-0021" })).toEqual([2]);
    expect(await ids(repo, { ...ABERTAS, q: "nada-assim" })).toEqual([]);
  });

  it("pagina e recusa paginacao invalida", async () => {
    const { repo } = await preparar();
    expect(await ids(repo, { ...ABERTAS, tamanho: 2, pagina: 2 })).toEqual([3, 4]);
    expect(tipoDaFalha(await repo.fila({ ...ABERTAS, pagina: 0 }))).toBe("requisicaoInvalida");
    expect(tipoDaFalha(await repo.fila({ ...ABERTAS, tamanho: 101 }))).toBe("requisicaoInvalida");
  });

  it("acha a demanda pelo codigo canonico", async () => {
    const { repo } = await preparar();
    expect(valor(await repo.demandaPorCodigo("FAKE0031"))).toEqual({ id: 3 });
    expect(tipoDaFalha(await repo.demandaPorCodigo("FAKE9999"))).toBe("naoEncontrado");
    // occurrence still awaiting review has no demanda
    expect(tipoDaFalha(await repo.demandaPorCodigo("FAKE0101"))).toBe("naoEncontrado");
  });

  it("contadores e categorias", async () => {
    const { repo } = await preparar();
    expect(valor(await repo.contadores())).toEqual({ demandasNaoEncerradas: 5, revisoes: 2 });
    expect(valor(await repo.categorias())).toHaveLength(4);
  });
});

describe("demanda e ocorrencias", () => {
  it("detalhe com historico, relatos, versao e transicoes", async () => {
    const { repo } = await preparar();
    const d = valor(await repo.demanda(1));
    expect(d.relatos).toBe(3);
    expect(d.totalOcorrencias).toBe(3);
    expect(d.transicoesPermitidas).toEqual(["EM_ANDAMENTO", "RESOLVIDA", "REJEITADA"]);
    expect(d.historico[0]!.status).toBe("ABERTA");
    expect(d.raioAgrupamentoMetros).toBe(50);
  });

  it("encerrada oferece so as transicoes de reabertura", async () => {
    const { repo } = await preparar();
    for (const id of [5, 6]) {
      expect(valor(await repo.demanda(id)).transicoesPermitidas).toEqual(["ABERTA", "EM_ANDAMENTO"]);
    }
  });

  it("id inexistente e naoEncontrado", async () => {
    const { repo } = await preparar();
    expect(tipoDaFalha(await repo.demanda(9999))).toBe("naoEncontrado");
    expect(tipoDaFalha(await repo.ocorrencias(9999, { pagina: 1, tamanho: 10 }))).toBe("naoEncontrado");
  });

  it("ocorrencias das mais recentes para as mais antigas, paginadas", async () => {
    const { repo } = await preparar();
    const p1 = valor(await repo.ocorrencias(1, { pagina: 1, tamanho: 2 }));
    expect(p1.itens.map((o) => o.id)).toEqual([13, 12]);
    expect(p1.total).toBe(3);
    const p2 = valor(await repo.ocorrencias(1, { pagina: 2, tamanho: 2 }));
    expect(p2.itens.map((o) => o.id)).toEqual([11]);
  });

  it("ocorrencia nao expoe identidade e traz origem e fotos", async () => {
    const { repo } = await preparar();
    const p = valor(await repo.ocorrencias(1, { pagina: 1, tamanho: 10 }));
    const revisada = p.itens.find((o) => o.id === 12)!;
    expect(revisada.origem).toBe("REVISAO");
    expect(revisada.revisadaPor).toBeDefined();
    expect(revisada.imagens.length).toBeGreaterThanOrEqual(1);
    expect(Object.keys(revisada)).not.toContain("email");
    expect(Object.keys(revisada)).not.toContain("usuario");
  });

  it("serve foto existente como png e recusa id desconhecido", async () => {
    const { repo } = await preparar();
    const foto = valor(await repo.foto("11-1"));
    expect(foto.contentType).toBe("image/png");
    expect(foto.bytes.length).toBeGreaterThan(0);
    expect(tipoDaFalha(await repo.foto("nao-existe"))).toBe("naoEncontrado");
  });
});

describe("alterarSituacao", () => {
  it("EM_ANDAMENTO exige protocolo de 1 a 50 caracteres", async () => {
    const { repo } = await preparar();
    const d = valor(await repo.demanda(1));
    for (const numeroProtocolo of [undefined, "   ", "x".repeat(51)]) {
      const r = await repo.alterarSituacao({
        demandaId: 1,
        status: "EM_ANDAMENTO",
        versao: d.versao,
        ...(numeroProtocolo === undefined ? {} : { numeroProtocolo }),
      });
      expect(!r.ok && r.falha).toEqual({ tipo: "requisicaoInvalida", campos: ["numeroProtocolo"] });
    }
  });

  it("grava situacao, protocolo aparado, historico com autor e nova versao", async () => {
    const { repo } = await preparar();
    const d = valor(await repo.demanda(1));
    const novo = valor(
      await repo.alterarSituacao({ demandaId: 1, status: "EM_ANDAMENTO", numeroProtocolo: "  DEMO-0001 ", versao: d.versao }),
    );
    expect(novo.status).toBe("EM_ANDAMENTO");
    expect(novo.numeroProtocolo).toBe("DEMO-0001");
    expect(novo.versao).not.toBe(d.versao);
    expect(novo.historico.at(-1)).toMatchObject({ status: "EM_ANDAMENTO", em: AGORA.toISOString() });
    expect(novo.historico.at(-1)!.gestorNome).toBeDefined();
    expect(novo.transicoesPermitidas).toEqual(["RESOLVIDA", "REJEITADA"]);
  });

  it("estado terminal grava encerradoEm, vai para a aba encerradas e so aceita reabrir", async () => {
    const { repo } = await preparar();
    const d = valor(await repo.demanda(3));
    const fechada = valor(await repo.alterarSituacao({ demandaId: 3, status: "RESOLVIDA", versao: d.versao }));
    expect(fechada.encerradoEm).toBe(AGORA.toISOString());
    expect(fechada.transicoesPermitidas).toEqual(["ABERTA", "EM_ANDAMENTO"]);
    expect(await ids(repo, { aba: "encerradas", pagina: 1, tamanho: 50 })).toEqual([3, 5, 6]);
    const outra = await repo.alterarSituacao({ demandaId: 3, status: "REJEITADA", versao: fechada.versao });
    expect(!outra.ok && outra.falha).toStrictEqual(TRANSICAO_RECUSADA);
  });

  const TODOS: readonly StatusDemanda[] = ["ABERTA", "EM_ANDAMENTO", "RESOLVIDA", "REJEITADA"];
  // Contract table ("Status rules"). Seed demanda in each starting status.
  const TABELA: ReadonlyArray<[StatusDemanda, number, readonly StatusDemanda[]]> = [
    ["ABERTA", 1, ["EM_ANDAMENTO", "RESOLVIDA", "REJEITADA"]],
    ["EM_ANDAMENTO", 3, ["RESOLVIDA", "REJEITADA"]],
    ["RESOLVIDA", 5, ["ABERTA", "EM_ANDAMENTO"]],
    ["REJEITADA", 6, ["ABERTA", "EM_ANDAMENTO"]],
  ];

  it.each(TABELA)("a partir de %s so aceita as transicoes do contrato", async (origem, id, permitidas) => {
    for (const status of TODOS) {
      const { repo } = await preparar();
      const d = valor(await repo.demanda(id));
      expect(d.status).toBe(origem);
      expect(d.transicoesPermitidas).toEqual(permitidas);
      const reabertura = origem === "RESOLVIDA" || origem === "REJEITADA";

      const r = await repo.alterarSituacao({
        demandaId: id,
        status,
        versao: d.versao,
        ...(d.numeroProtocolo === undefined && status === "EM_ANDAMENTO"
          ? { numeroProtocolo: "DEMO-TABELA" }
          : {}),
        ...(reabertura ? { motivo: "Motivo de demonstração" } : {}),
      });

      if (permitidas.includes(status)) {
        expect(valor(r).status, status).toBe(status);
      } else {
        expect(!r.ok && r.falha, status).toStrictEqual(TRANSICAO_RECUSADA);
        expect(valor(await repo.demanda(id))).toStrictEqual(d);
      }
    }
  });

  it("reabrir sem motivo e recusado no campo motivo e nada muda", async () => {
    const { repo } = await preparar();
    const antes = valor(await repo.demanda(5));
    const r = await repo.alterarSituacao({ demandaId: 5, status: "ABERTA", versao: antes.versao });
    expect(!r.ok && r.falha).toStrictEqual({ tipo: "requisicaoInvalida", campos: ["motivo"] });
    expect(valor(await repo.demanda(5))).toStrictEqual(antes);
  });

  it("motivo fora de uma reabertura e recusado e nada muda", async () => {
    const { repo } = await preparar();
    const antes = valor(await repo.demanda(1));
    const r = await repo.alterarSituacao({
      demandaId: 1,
      status: "REJEITADA",
      versao: antes.versao,
      motivo: "Motivo de demonstração",
    });
    expect(!r.ok && r.falha).toStrictEqual({ tipo: "requisicaoInvalida", campos: ["motivo"] });
    expect(valor(await repo.demanda(1))).toStrictEqual(antes);
  });

  it.each([
    ["vazio", ""],
    ["so espacos", "   "],
    ["com quebra de linha", "linha um\nlinha dois"],
    ["com tabulacao", "um\tdois"],
    ["com largura zero", "um\u200Bdois"],
    ["com separador de linha", "um\u2028dois"],
    ["com uso privado", "um\uE000dois"],
    ["com surrogate solto", "um\uD800dois"],
    ["com quatro marcas seguidas", "a\u0301\u0301\u0301\u0301\u0301"],
    ["com 501 caracteres", "m".repeat(501)],
  ])("motivo %s e invalido", async (_caso, motivo) => {
    const { repo } = await preparar();
    const d = valor(await repo.demanda(5));
    const r = await repo.alterarSituacao({ demandaId: 5, status: "ABERTA", versao: d.versao, motivo });
    expect(!r.ok && r.falha).toStrictEqual({ tipo: "requisicaoInvalida", campos: ["motivo"] });
  });

  it("motivo de 500 emojis e aceito, aparado", async () => {
    const { repo } = await preparar();
    const d = valor(await repo.demanda(5));
    const motivo = "\u{1F600}".repeat(500);
    const novo = valor(
      await repo.alterarSituacao({ demandaId: 5, status: "ABERTA", versao: d.versao, motivo: `  ${motivo}\n` }),
    );
    expect(novo.historico.at(-1)!.motivo).toBe(motivo);
  });

  it("reabrir limpa encerradoEm, volta para as abertas e grava statusAnterior e motivo", async () => {
    const { repo } = await preparar();
    const d = valor(await repo.demanda(5));
    expect(d.encerradoEm).toBeDefined();

    const novo = valor(
      await repo.alterarSituacao({
        demandaId: 5,
        status: "ABERTA",
        versao: d.versao,
        motivo: "  Motivo de demonstração ",
      }),
    );

    expect(novo.encerradoEm).toBeUndefined();
    expect(novo.numeroProtocolo).toBe("DEMO-0005");
    expect(novo.versao).not.toBe(d.versao);
    expect(novo.historico.at(-1)).toStrictEqual({
      status: "ABERTA",
      statusAnterior: "RESOLVIDA",
      em: AGORA.toISOString(),
      gestorNome: novo.historico.at(-1)!.gestorNome,
      motivo: "Motivo de demonstração",
    });
    expect(await ids(repo, { aba: "encerradas", pagina: 1, tamanho: 50 })).toEqual([6]);
    expect(await ids(repo, ABERTAS)).toContain(5);
  });

  it("mudanca sem reabertura grava statusAnterior e nenhum motivo", async () => {
    const { repo } = await preparar();
    const d = valor(await repo.demanda(1));
    const novo = valor(await repo.alterarSituacao({ demandaId: 1, status: "RESOLVIDA", versao: d.versao }));
    const evento = novo.historico.at(-1)!;
    expect(evento.statusAnterior).toBe("ABERTA");
    expect(evento).not.toHaveProperty("motivo");
    expect(novo).not.toHaveProperty("numeroProtocolo");
  });

  it("reabrir para EM_ANDAMENTO sem protocolo definido exige o protocolo", async () => {
    const { repo } = await preparar();
    const d = valor(await repo.demanda(6));
    const pedido = {
      demandaId: 6,
      status: "EM_ANDAMENTO" as const,
      versao: d.versao,
      motivo: "Motivo de demonstração",
    };
    const r = await repo.alterarSituacao(pedido);
    expect(!r.ok && r.falha).toStrictEqual({ tipo: "requisicaoInvalida", campos: ["numeroProtocolo"] });
    const novo = valor(await repo.alterarSituacao({ ...pedido, numeroProtocolo: "DEMO-0006" }));
    expect(novo.numeroProtocolo).toBe("DEMO-0006");
  });

  it("com protocolo definido, EM_ANDAMENTO nao exige protocolo", async () => {
    const { repo } = await preparar();
    const d = valor(await repo.demanda(5));
    const novo = valor(
      await repo.alterarSituacao({
        demandaId: 5,
        status: "EM_ANDAMENTO",
        versao: d.versao,
        motivo: "Motivo de demonstração",
      }),
    );
    expect(novo.numeroProtocolo).toBe("DEMO-0005");
  });

  it("o mesmo protocolo, em outra caixa e com outros espacos, e aceito e ignorado", async () => {
    const { repo } = await preparar();
    const d = valor(await repo.demanda(3));
    const novo = valor(
      await repo.alterarSituacao({
        demandaId: 3,
        status: "RESOLVIDA",
        versao: d.versao,
        numeroProtocolo: "\u00A0demo-0003 ",
      }),
    );
    expect(novo.numeroProtocolo).toBe("DEMO-0003");
  });

  it("protocolo diferente do definido e protocoloDefinido e nada muda", async () => {
    const { repo } = await preparar();
    const antes = valor(await repo.demanda(3));
    const r = await repo.alterarSituacao({
      demandaId: 3,
      status: "RESOLVIDA",
      versao: antes.versao,
      numeroProtocolo: "DEMO-OUTRO",
    });
    expect(!r.ok && r.falha).toStrictEqual({ tipo: "conflito", causa: "protocoloDefinido" });
    expect(valor(await repo.demanda(3))).toStrictEqual(antes);
  });

  it.each(["DEMO-0003", "demo-0005"])(
    "protocolo %s ja usado (aberta ou encerrada) e protocoloEmUso e nada muda",
    async (numeroProtocolo) => {
      const { repo } = await preparar();
      const antes = valor(await repo.demanda(1));
      const r = await repo.alterarSituacao({
        demandaId: 1,
        status: "REJEITADA",
        versao: antes.versao,
        numeroProtocolo,
      });
      expect(!r.ok && r.falha).toStrictEqual({ tipo: "conflito", causa: "protocoloEmUso" });
      expect(valor(await repo.demanda(1))).toStrictEqual(antes);
    },
  );

  it("o protocolo de uma demanda absorvida continua em uso", async () => {
    const { repo } = await preparar();
    const quatro = valor(await repo.demanda(4));
    valor(
      await repo.alterarSituacao({
        demandaId: 4,
        status: "EM_ANDAMENTO",
        versao: quatro.versao,
        numeroProtocolo: "DEMO-0004",
      }),
    );
    valor(await repo.unir({ demandaId: 1, origemId: 4, versao: valor(await repo.demanda(1)).versao }));

    const sete = valor(await repo.demanda(7));
    const r = await repo.alterarSituacao({
      demandaId: 7,
      status: "EM_ANDAMENTO",
      versao: sete.versao,
      numeroProtocolo: "demo-0004",
    });
    expect(!r.ok && r.falha).toStrictEqual({ tipo: "conflito", causa: "protocoloEmUso" });
  });

  it("protocolo e opcional fora de EM_ANDAMENTO e, se enviado, fica gravado na forma canonica", async () => {
    const { repo } = await preparar();
    const d = valor(await repo.demanda(1));
    const novo = valor(
      await repo.alterarSituacao({
        demandaId: 1,
        status: "RESOLVIDA",
        versao: d.versao,
        numeroProtocolo: " ＤEMO\u00A0\u202F 0001 ",
      }),
    );
    expect(novo.numeroProtocolo).toBe("DEMO 0001");
  });

  it.each([
    ["vazio", ""],
    ["com quebra de linha", "DEMO\n1"],
    ["com largura zero", "DEMO\u200B1"],
    ["com preenchimento invisivel", "DEMO\u28001"],
    ["com seletor de variacao", "DEMO\uFE0F1"],
    ["com 51 emojis", "\u{1F600}".repeat(51)],
  ])("protocolo %s e invalido mesmo quando opcional", async (_caso, numeroProtocolo) => {
    const { repo } = await preparar();
    const d = valor(await repo.demanda(1));
    const r = await repo.alterarSituacao({
      demandaId: 1,
      status: "REJEITADA",
      versao: d.versao,
      numeroProtocolo,
    });
    expect(!r.ok && r.falha).toStrictEqual({ tipo: "requisicaoInvalida", campos: ["numeroProtocolo"] });
  });

  it.each([
    ["numeroProtocolo", { numeroProtocolo: `a${" ".repeat(100_000)}b` }],
    ["motivo", { motivo: `a${" ".repeat(100_000)}` }],
  ])("%s enorme e recusado antes de normalizar", async (campo, texto) => {
    const { repo } = await preparar();
    const d = valor(await repo.demanda(5));
    const r = await repo.alterarSituacao({
      demandaId: 5,
      status: "ABERTA",
      versao: d.versao,
      motivo: "Motivo de demonstração",
      ...texto,
    });
    expect(!r.ok && r.falha).toStrictEqual({ tipo: "requisicaoInvalida", campos: [campo] });
  });

  it("protocolo de 50 emojis conta 50 e e aceito", async () => {
    const { repo } = await preparar();
    const d = valor(await repo.demanda(1));
    const numeroProtocolo = "\u{1F600}".repeat(50);
    const novo = valor(
      await repo.alterarSituacao({ demandaId: 1, status: "REJEITADA", versao: d.versao, numeroProtocolo }),
    );
    expect(novo.numeroProtocolo).toBe(numeroProtocolo);
  });

  it.each([
    ["a mesma situacao", 1, "ABERTA"],
    ["voltar de EM_ANDAMENTO para ABERTA", 3, "ABERTA"],
  ] as const)("%s e transicaoInvalida", async (_caso, demandaId, status) => {
    const { repo } = await preparar();
    const d = valor(await repo.demanda(demandaId));
    const r = await repo.alterarSituacao({ demandaId, status, versao: d.versao });
    expect(!r.ok && r.falha).toStrictEqual(TRANSICAO_RECUSADA);
  });

  it("versao velha e conflito e nada muda", async () => {
    const { repo } = await preparar();
    const d = valor(await repo.demanda(2));
    valor(await repo.alterarSituacao({ demandaId: 2, status: "REJEITADA", versao: d.versao }));
    // second manager still holds the old version
    const r = await repo.alterarSituacao({ demandaId: 2, status: "REJEITADA", versao: d.versao });
    expect(tipoDaFalha(r)).toBe("conflito");
  });

  it("demanda inexistente e naoEncontrado", async () => {
    const { repo } = await preparar();
    expect(tipoDaFalha(await repo.alterarSituacao({ demandaId: 99, status: "REJEITADA", versao: "1" }))).toBe(
      "naoEncontrado",
    );
  });
});

describe("unir", () => {
  it("candidatas: mesma categoria, nao encerradas, diferentes da atual, mais proximas primeiro", async () => {
    const { repo } = await preparar();
    const lista = valor(await repo.candidatasUniao(1, undefined));
    expect(lista.map((c) => c.demanda.id)).toEqual([4, 7]);
    expect(lista[0]!.distanciaMetros).toBeLessThanOrEqual(lista[1]!.distanciaMetros);
  });

  it("busca por endereco ou numero", async () => {
    const { repo } = await preparar();
    expect(valor(await repo.candidatasUniao(1, "140")).map((c) => c.demanda.id)).toEqual([4]);
    expect(valor(await repo.candidatasUniao(1, "7")).map((c) => c.demanda.id)).toEqual([7]);
    expect(valor(await repo.candidatasUniao(1, "zzz"))).toEqual([]);
  });

  it("sem candidatas devolve lista vazia", async () => {
    const { repo } = await preparar();
    expect(valor(await repo.candidatasUniao(2, undefined))).toEqual([]);
  });

  it("une: soma os relatos e a absorvida sai da fila", async () => {
    const { repo } = await preparar();
    const d = valor(await repo.demanda(1));
    valor(await repo.unir({ demandaId: 1, origemId: 4, versao: d.versao }));
    expect(valor(await repo.demanda(1)).relatos).toBe(4);
    expect(await ids(repo, ABERTAS)).toEqual([1, 2, 3, 7]);
    expect(tipoDaFalha(await repo.demanda(4))).toBe("naoEncontrado");
  });

  it("recusa categorias diferentes, a mesma demanda e versao velha", async () => {
    const { repo } = await preparar();
    const d = valor(await repo.demanda(1));
    expect(tipoDaFalha(await repo.unir({ demandaId: 1, origemId: 2, versao: d.versao }))).toBe("requisicaoInvalida");
    expect(tipoDaFalha(await repo.unir({ demandaId: 1, origemId: 1, versao: d.versao }))).toBe("requisicaoInvalida");
    expect(tipoDaFalha(await repo.unir({ demandaId: 1, origemId: 4, versao: "0" }))).toBe("conflito");
  });

  it("nao une demanda encerrada", async () => {
    const { repo } = await preparar();
    const d = valor(await repo.demanda(1));
    expect(tipoDaFalha(await repo.unir({ demandaId: 1, origemId: 6, versao: d.versao }))).toBe("conflito");
  });
});

describe("separar e corrigir categoria", () => {
  it("separa em nova demanda aberta e a ocorrencia sai da antiga", async () => {
    const { repo } = await preparar();
    const { demandaNovaId } = valor(await repo.separar(13));
    const nova = valor(await repo.demanda(demandaNovaId));
    expect(nova.status).toBe("ABERTA");
    expect(nova.relatos).toBe(1);
    expect(valor(await repo.demanda(1)).relatos).toBe(2);
    const ocs = valor(await repo.ocorrencias(demandaNovaId, { pagina: 1, tamanho: 10 }));
    expect(ocs.itens[0]).toMatchObject({ id: 13, origem: "MANUAL" });
  });

  it("nao separa a unica ocorrencia da demanda (A12) nem de demanda encerrada", async () => {
    const { repo } = await preparar();
    expect(tipoDaFalha(await repo.separar(31))).toBe("requisicaoInvalida");
    expect(tipoDaFalha(await repo.separar(51))).toBe("conflito");
    expect(tipoDaFalha(await repo.separar(9999))).toBe("naoEncontrado");
  });

  it("corrige categoria: reagrupa com demanda aberta da nova categoria", async () => {
    const { repo } = await preparar();
    valor(await repo.corrigirCategoria(13, 2));
    expect(valor(await repo.demanda(1)).relatos).toBe(2);
    expect(valor(await repo.demanda(2)).relatos).toBe(3);
  });

  it("corrige categoria sem demanda aberta da nova categoria: cria demanda e esvazia a antiga", async () => {
    const { repo } = await preparar();
    // d3 (POSTE_CAIDO) has a single occurrence; moving it to DEJETO (no open demanda)
    valor(await repo.corrigirCategoria(31, 4));
    expect(tipoDaFalha(await repo.demanda(3))).toBe("naoEncontrado");
    expect(await ids(repo, ABERTAS)).toEqual([1, 2, 4, 7, 8]);
  });

  it("corrigir categoria avanca a versao das duas demandas envolvidas", async () => {
    const { repo } = await preparar();
    const v1 = valor(await repo.demanda(1)).versao;
    const v2 = valor(await repo.demanda(2)).versao;
    valor(await repo.corrigirCategoria(13, 2));
    expect(valor(await repo.demanda(1)).versao).not.toBe(v1);
    expect(valor(await repo.demanda(2)).versao).not.toBe(v2);
  });

  it("recusa a mesma categoria e categoria inexistente", async () => {
    const { repo } = await preparar();
    expect(tipoDaFalha(await repo.corrigirCategoria(13, 1))).toBe("requisicaoInvalida");
    expect(tipoDaFalha(await repo.corrigirCategoria(13, 99))).toBe("naoEncontrado");
  });
});

describe("revisao", () => {
  it("lista as mais antigas primeiro, com 0 e N candidatas por score decrescente", async () => {
    const { repo } = await preparar();
    const itens = valor(await repo.revisoes());
    // 102 arrived 3 h ago, 101 5 h ago: oldest first
    expect(itens.map((i) => i.ocorrencia.id)).toEqual([101, 102]);
    const [com, sem] = itens;
    expect(com!.candidatas.map((c) => c.demanda.id)).toEqual([4, 1]);
    expect(com!.candidatas[0]!.scoreFinal).toBeGreaterThan(com!.candidatas[1]!.scoreFinal);
    expect(com!.candidatas[0]!.scoreDescricao).toBeUndefined();
    expect(sem!.candidatas).toEqual([]);
    expect(com!.ocorrencia.codigoRastreio).toBe("FAKE0101");
  });

  it("obtem um item e recusa id desconhecido ou ja decidido", async () => {
    const { repo } = await preparar();
    expect(valor(await repo.revisao(102)).ocorrencia.categoria.codigo).toBe("ESGOTO");
    expect(tipoDaFalha(await repo.revisao(11))).toBe("naoEncontrado");
  });

  it("ASSOCIAR junta a candidata escolhida e tira o item da fila de revisao", async () => {
    const { repo } = await preparar();
    const r = valor(await repo.decidirRevisao({ decisao: "ASSOCIAR", ocorrenciaId: 101, demandaId: 4 }));
    expect(r).toEqual({ demandaId: 4 });
    expect(valor(await repo.demanda(4)).relatos).toBe(2);
    expect(valor(await repo.contadores()).revisoes).toBe(1);
    const oc = valor(await repo.ocorrencias(4, { pagina: 1, tamanho: 10 })).itens.find((o) => o.id === 101)!;
    expect(oc.origem).toBe("REVISAO");
    expect(oc.revisadaPor).toBeDefined();
  });

  it("NAO_ASSOCIAR cria demanda nova, tambem sem candidatas", async () => {
    const { repo } = await preparar();
    const r = valor(await repo.decidirRevisao({ decisao: "NAO_ASSOCIAR", ocorrenciaId: 102 }));
    const d = valor(await repo.demanda(r.demandaId));
    expect(d.status).toBe("ABERTA");
    expect(d.categoria.codigo).toBe("ESGOTO");
  });

  it("recusa ASSOCIAR a quem nao e candidata e sem candidatas", async () => {
    const { repo } = await preparar();
    expect(tipoDaFalha(await repo.decidirRevisao({ decisao: "ASSOCIAR", ocorrenciaId: 101, demandaId: 2 }))).toBe(
      "requisicaoInvalida",
    );
    expect(tipoDaFalha(await repo.decidirRevisao({ decisao: "ASSOCIAR", ocorrenciaId: 102, demandaId: 2 }))).toBe(
      "requisicaoInvalida",
    );
  });

  it("recusa ASSOCIAR a demanda encerrada com falha propria (nao o conflito) e nao grava nada (B11)", async () => {
    const { repo } = await preparar();
    const d = valor(await repo.demanda(4));
    valor(await repo.alterarSituacao({ demandaId: 4, status: "REJEITADA", versao: d.versao }));
    const versaoAntes = valor(await repo.demanda(4)).versao;
    const relatosAntes = valor(await repo.demanda(4)).relatos;

    const r = await repo.decidirRevisao({ decisao: "ASSOCIAR", ocorrenciaId: 101, demandaId: 4 });

    expect(r.ok).toBe(false);
    expect(tipoDaFalha(r)).toBe("requisicaoInvalida");
    if (!r.ok && r.falha.tipo === "requisicaoInvalida") expect(r.falha.campos).toEqual(["demandaId"]);
    // Nothing was written: the occurrence is still waiting and the demanda is untouched.
    expect(valor(await repo.revisao(101)).ocorrencia.id).toBe(101);
    expect(valor(await repo.demanda(4)).versao).toBe(versaoAntes);
    expect(valor(await repo.demanda(4)).relatos).toBe(relatosAntes);
    // The occurrence can still be decided (not "already decided").
    expect(valor(await repo.decidirRevisao({ decisao: "ASSOCIAR", ocorrenciaId: 101, demandaId: 1 })).demandaId).toBe(1);
  });

  it("segunda decisao sobre o mesmo item e conflito (outro gestor ja decidiu)", async () => {
    const { repo } = await preparar();
    valor(await repo.decidirRevisao({ decisao: "NAO_ASSOCIAR", ocorrenciaId: 101 }));
    expect(tipoDaFalha(await repo.decidirRevisao({ decisao: "ASSOCIAR", ocorrenciaId: 101, demandaId: 4 }))).toBe(
      "conflito",
    );
    expect(tipoDaFalha(await repo.decidirRevisao({ decisao: "NAO_ASSOCIAR", ocorrenciaId: 9999 }))).toBe(
      "naoEncontrado",
    );
  });
});

describe("isolamento entre instancias", () => {
  it("cada instancia comeca do mesmo estado", async () => {
    const a = await preparar();
    valor(await a.repo.separar(13));
    const b = await preparar();
    expect(valor(await b.repo.demanda(1)).relatos).toBe(3);
  });
});
