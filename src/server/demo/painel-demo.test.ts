// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

import type { Resultado } from "@/server/api/falhas";
import {
  ID_TOKEN_DEMO,
  type FiltroFila,
  type ResultadoRevisao,
  type StatusDemanda,
} from "@/server/painel/dominio";
import type { Painel, PainelRepositorio } from "@/server/painel/portas";

import { CATEGORIAS_DEMO, FOTO_DEMO_PNG_BASE64, NOME_GESTOR_DEMO } from "./fixtures";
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

const PRIMEIRA_PAGINA = { pagina: 1, tamanho: 100 };

/** The detail of every item of the review list. */
async function detalhesEmRevisao(repo: PainelRepositorio) {
  const { itens } = valor(await repo.revisoes(PRIMEIRA_PAGINA));
  return Promise.all(itens.map(async (i) => valor(await repo.revisao(i.ocorrenciaId))));
}

function demandaDe(r: ResultadoRevisao): number {
  if (r.decisao === "REPROCESSAR") throw new Error("sem demanda");
  return r.demandaId;
}

/** A split request with the demanda's current `versao`. */
async function pedidoDe(repo: PainelRepositorio, ocorrenciaId: number, demandaId: number) {
  return { ocorrenciaId, demandaId, versao: valor(await repo.demanda(demandaId)).versao };
}

/** A union request with both demandas' current `versao`. */
async function uniaoDe(repo: PainelRepositorio, demandaId: number, origemId: number) {
  return {
    demandaId,
    origemId,
    versao: valor(await repo.demanda(demandaId)).versao,
    versaoOrigem: valor(await repo.demanda(origemId)).versao,
  };
}

/** Everything a split, a category change or a union could write. */
async function retrato(repo: PainelRepositorio) {
  const filas = [
    valor(await repo.fila({ aba: "abertas", pagina: 1, tamanho: 100 })),
    valor(await repo.fila({ aba: "encerradas", pagina: 1, tamanho: 100 })),
  ];
  const demandas = await Promise.all(
    filas
      .flatMap((f) => f.itens)
      .map(async ({ id }) => [
        valor(await repo.demanda(id)),
        valor(await repo.ocorrencias(id, { pagina: 1, tamanho: 100 })),
      ]),
  );
  return { filas, demandas };
}

async function ids(repo: PainelRepositorio, filtro: FiltroFila): Promise<number[]> {
  return valor(await repo.fila(filtro)).itens.map((d) => d.id);
}

describe("autenticacao demo", () => {
  it("entrarComSenha: qualquer e-mail valido com senha nao vazia entra como o gestor ficticio, sem rede", async () => {
    const fetchEspiao = vi.fn();
    vi.stubGlobal("fetch", fetchEspiao);
    try {
      const painel = criarPainelDemo({ agora: () => AGORA });
      const sessao = valor(await painel.autenticacao.entrarComSenha({ email: "x@y.test", senha: "qualquer" }));
      expect(sessao.token).not.toBe("");
      expect(sessao.gestor.nome).not.toBe("");
      expect(valor(await painel.autenticacao.gestorAtual(sessao.token))).toEqual(sessao.gestor);
      expect(fetchEspiao).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it.each([
    ["sem arroba", "xy.test", "senha"],
    ["senha vazia", "x@y.test", ""],
  ])("entrarComSenha: %s e credenciaisInvalidas", async (_nome, email, senha) => {
    const painel = criarPainelDemo({ agora: () => AGORA });
    expect(tipoDaFalha(await painel.autenticacao.entrarComSenha({ email, senha }))).toBe("credenciaisInvalidas");
  });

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
    expect(tipoDaFalha(await repo.revisoes(PRIMEIRA_PAGINA))).toBe("naoAutenticado");
    expect(tipoDaFalha(await repo.revisao(101))).toBe("naoAutenticado");
    expect(
      tipoDaFalha(await repo.decidirRevisao({ decisao: "NOVA_DEMANDA", ocorrenciaId: 101, rodada: 1 })),
    ).toBe("naoAutenticado");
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
    const revisoes = await detalhesEmRevisao(repo);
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
    const texto = JSON.stringify([
      valor(await repo.revisoes(PRIMEIRA_PAGINA)),
      await detalhesEmRevisao(repo),
    ]);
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
    const { demandaNovaId } = valor(await repo.separar(await pedidoDe(repo, 13, 1)));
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
    valor(await repo.unir(await uniaoDe(repo, 1, 4)));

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

  it("cada candidata leva a sua versao", async () => {
    const { repo } = await preparar();
    valor(await repo.separar(await pedidoDe(repo, 13, 1)));
    const lista = valor(await repo.candidatasUniao(4, undefined));
    expect(lista.map((c) => [c.demanda.id, c.versao])).toContainEqual([1, "2"]);
    expect(lista.map((c) => [c.demanda.id, c.versao])).toContainEqual([7, "1"]);
  });

  it("busca tambem pelo protocolo, contido e sem diferenciar maiusculas", async () => {
    const { repo } = await preparar();
    const quatro = valor(await repo.demanda(4));
    valor(
      await repo.alterarSituacao({
        demandaId: 4,
        status: "EM_ANDAMENTO",
        versao: quatro.versao,
        numeroProtocolo: "SEMOP-2026-0042",
      }),
    );
    expect(valor(await repo.candidatasUniao(1, "op-2026")).map((c) => c.demanda.id)).toEqual([4]);
  });

  it("demanda desconhecida ou absorvida e naoEncontrado; uma encerrada ainda lista", async () => {
    const { repo } = await preparar();
    expect(await repo.candidatasUniao(999, undefined)).toEqual({ ok: false, falha: AUSENTE });
    valor(await repo.unir(await uniaoDe(repo, 1, 4)));
    expect(await repo.candidatasUniao(4, undefined)).toEqual({ ok: false, falha: AUSENTE });
    // Demanda 6 is closed (BURACO); the absorbed 4 is no longer offered.
    expect(valor(await repo.candidatasUniao(6, undefined)).map((c) => c.demanda.id)).toEqual([7, 1]);
  });

  it("une: move as ocorrencias como MANUAL e sem revisor, e a absorvida sai de tudo", async () => {
    const { repo } = await preparar();
    // Occurrence 12 of demanda 1 came from a review: demanda 1 is absorbed here.
    const antes = valor(await repo.demanda(4));
    const sobrevivente = valor(await repo.unir(await uniaoDe(repo, 4, 1)));

    expect(sobrevivente).toEqual(valor(await repo.demanda(4)));
    expect(sobrevivente.relatos).toBe(4);
    expect(sobrevivente.status).toBe(antes.status);
    expect(sobrevivente.numeroProtocolo).toBe(antes.numeroProtocolo);
    expect(sobrevivente.versao).toBe(String(Number(antes.versao) + 1));
    expect(sobrevivente.unioes).toEqual([
      { demandaId: 1, em: AGORA.toISOString(), gestorNome: NOME_GESTOR_DEMO },
    ]);
    const movidas = valor(await repo.ocorrencias(4, { pagina: 1, tamanho: 10 })).itens.filter(
      (o) => o.id !== 41,
    );
    expect(movidas.map((o) => o.id).sort()).toEqual([11, 12, 13]);
    for (const o of movidas) {
      expect(o.origem).toBe("MANUAL");
      expect(o.revisadaPor).toBeUndefined();
    }
    expect(await ids(repo, ABERTAS)).toEqual([4, 2, 3, 7]);
    expect(await repo.demanda(1)).toEqual({ ok: false, falha: AUSENTE });
    expect(valor(await repo.contadores()).demandasNaoEncerradas).toBe(4);
  });

  it("a sobrevivente mantem situacao e protocolo, mesmo absorvendo uma mais avancada", async () => {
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

    const sobrevivente = valor(await repo.unir(await uniaoDe(repo, 1, 4)));

    expect(sobrevivente.status).toBe("ABERTA");
    expect(sobrevivente.numeroProtocolo).toBeUndefined();
    expect(sobrevivente.unioes).toEqual([
      {
        demandaId: 4,
        numeroProtocolo: "DEMO-0004",
        em: AGORA.toISOString(),
        gestorNome: NOME_GESTOR_DEMO,
      },
    ]);
  });

  it("unioes lista so as absorcoes diretas, as mais antigas primeiro e depois pelo id", async () => {
    let agora = AGORA;
    const { repo } = await preparar(() => agora);
    const { demandaNovaId } = valor(await repo.separar(await pedidoDe(repo, 13, 1)));
    // 7 absorbs the new demanda; 1 then absorbs 7 first and 4 later.
    valor(await repo.unir(await uniaoDe(repo, 7, demandaNovaId)));
    valor(await repo.unir(await uniaoDe(repo, 1, 7)));
    agora = new Date(AGORA.getTime() + 60_000);
    const depois = valor(await repo.unir(await uniaoDe(repo, 1, 4)));

    expect(depois.unioes.map((u) => [u.demandaId, u.em])).toEqual([
      [7, AGORA.toISOString()],
      [4, agora.toISOString()],
    ]);
  });

  it("unioes no mesmo instante saem pelo id da absorvida", async () => {
    const { repo } = await preparar();
    valor(await repo.unir(await uniaoDe(repo, 1, 7)));
    const depois = valor(await repo.unir(await uniaoDe(repo, 1, 4)));

    expect(depois.unioes.map((u) => u.demandaId)).toEqual([4, 7]);
  });

  const ORIGEM_INVALIDA = { tipo: "requisicaoInvalida", campos: ["origemId"] } as const;
  const AUSENTE = { tipo: "naoEncontrado" } as const;
  const ENCERRADA = { tipo: "conflito", causa: "demandaEncerrada" } as const;
  const CONFLITO = { tipo: "conflito" } as const;

  // Seed: 1, 4, 7 are open BURACO; 6 is closed BURACO; 2 open ESGOTO; 5 closed DEJETO. Every
  // demanda is at `versao` 1. Rows with two problems prove the order of the refusals.
  it.each([
    ["a mesma demanda, mesmo desconhecida", 999, 999, "0", "0", ORIGEM_INVALIDA],
    ["a mesma demanda", 1, 1, "1", "1", ORIGEM_INVALIDA],
    ["sobrevivente desconhecida", 999, 4, "0", "0", AUSENTE],
    ["origem desconhecida, antes de encerrada", 6, 999, "0", "0", AUSENTE],
    ["categorias diferentes, antes de encerrada", 1, 5, "0", "0", ORIGEM_INVALIDA],
    ["origem encerrada, antes da versao", 1, 6, "0", "0", ENCERRADA],
    ["sobrevivente encerrada", 6, 1, "1", "1", ENCERRADA],
    ["versao velha da sobrevivente", 1, 4, "0", "1", CONFLITO],
    ["versao velha da origem", 1, 4, "1", "0", CONFLITO],
  ])("recusa: %s, sem gravar", async (_nome, demandaId, origemId, versao, versaoOrigem, falha) => {
    const { repo } = await preparar();
    const antes = await retrato(repo);

    expect(await repo.unir({ demandaId, origemId, versao, versaoOrigem })).toEqual({
      ok: false,
      falha,
    });

    expect(await retrato(repo)).toEqual(antes);
  });

  it("repetir uma uniao e naoEncontrado, sem gravar", async () => {
    const { repo } = await preparar();
    const pedido = await uniaoDe(repo, 1, 4);
    valor(await repo.unir(pedido));
    const antes = await retrato(repo);

    expect(await repo.unir(pedido)).toEqual({ ok: false, falha: AUSENTE });

    expect(await retrato(repo)).toEqual(antes);
  });

  it("devolve no maximo 20 candidatas, as mais proximas", async () => {
    vi.resetModules();
    vi.doMock("./fixtures", async (original) => {
      const real = await original<typeof import("./fixtures")>();
      return {
        ...real,
        criarSementeDemo: () => {
          const semente = real.criarSementeDemo();
          for (let id = 200; id < 225; id += 1) {
            semente.demandas.push({
              id,
              categoriaId: 1,
              status: "ABERTA",
              diasAtras: 1,
              raioMetros: 50,
            });
          }
          return semente;
        },
      };
    });
    try {
      const { criarPainelDemo: criarCheio } = await import("./painel-demo");
      const painel = criarCheio({ agora: () => AGORA });
      const repo = painel.repositorioPara((await entrarNaDemo(painel)).token);

      const lista = valor(await repo.candidatasUniao(1, undefined));

      // 4 and 7 plus the first 18 of the 25 added ones.
      expect(lista.map((c) => c.demanda.id)).toEqual([
        4,
        7,
        ...Array.from({ length: 18 }, (_, i) => 200 + i),
      ]);
    } finally {
      vi.doUnmock("./fixtures");
      vi.resetModules();
    }
  });
});

describe("separar e corrigir categoria", () => {
  it("separa em nova demanda aberta e a ocorrencia sai da antiga", async () => {
    const { repo } = await preparar();
    const antes = valor(await repo.demanda(1)).versao;
    const { demandaNovaId } = valor(await repo.separar(await pedidoDe(repo, 13, 1)));
    const nova = valor(await repo.demanda(demandaNovaId));
    expect(nova.status).toBe("ABERTA");
    expect(nova.relatos).toBe(1);
    expect(valor(await repo.demanda(1)).relatos).toBe(2);
    expect(valor(await repo.demanda(1)).versao).toBe(String(Number(antes) + 1));
    const ocs = valor(await repo.ocorrencias(demandaNovaId, { pagina: 1, tamanho: 10 }));
    expect(ocs.itens[0]).toMatchObject({ id: 13, origem: "MANUAL" });
  });

  it("separar uma ocorrencia vinda da revisao tira o revisor", async () => {
    const { repo } = await preparar();
    const { demandaNovaId } = valor(await repo.separar(await pedidoDe(repo, 12, 1)));
    const [movida] = valor(await repo.ocorrencias(demandaNovaId, { pagina: 1, tamanho: 10 })).itens;
    expect(movida).toMatchObject({ id: 12, origem: "MANUAL" });
    expect(movida!.revisadaPor).toBeUndefined();
  });

  const CONFLITO = { tipo: "conflito" } as const;
  const ENCERRADA = { tipo: "conflito", causa: "demandaEncerrada" } as const;
  const UNICA = { tipo: "conflito", causa: "ocorrenciaUnica" } as const;
  const CATEGORIA = { tipo: "requisicaoInvalida", campos: ["categoriaId"] } as const;
  const AUSENTE = { tipo: "naoEncontrado" } as const;

  // Seed: demanda 1 holds 11, 12, 13 (BURACO); 3 only 31; 5 (closed) only 51; 101 is in review.
  // Every demanda is at `versao` 1. Rows with two problems prove the order of the refusals.
  it.each([
    ["ocorrencia desconhecida", 9999, 1, "0", AUSENTE],
    ["ocorrencia sem demanda", 101, 1, "0", AUSENTE],
    ["ocorrencia de outra demanda, antes da versao", 31, 1, "0", CONFLITO],
    ["demanda desconhecida", 13, 999, "1", CONFLITO],
    ["versao velha", 13, 1, "0", CONFLITO],
    ["versao velha antes de encerrada e unica", 51, 5, "0", CONFLITO],
    ["encerrada antes de unica", 51, 5, "1", ENCERRADA],
    ["unica ocorrencia", 31, 3, "1", UNICA],
  ])("separar recusa: %s, sem gravar", async (_nome, ocorrenciaId, demandaId, versao, falha) => {
    const { repo } = await preparar();
    const antes = await retrato(repo);

    expect(await repo.separar({ ocorrenciaId, demandaId, versao })).toEqual({ ok: false, falha });

    expect(await retrato(repo)).toEqual(antes);
  });

  it.each([
    ["ocorrencia desconhecida", 9999, 1, "0", 99, AUSENTE],
    ["ocorrencia sem demanda", 101, 1, "0", 99, AUSENTE],
    ["ocorrencia de outra demanda, antes da categoria", 31, 1, "0", 99, CONFLITO],
    ["demanda desconhecida", 13, 999, "1", 2, CONFLITO],
    ["categoria inexistente, antes da versao", 13, 1, "0", 99, CATEGORIA],
    ["versao velha, antes da categoria atual", 13, 1, "0", 1, CONFLITO],
    ["categoria atual", 13, 1, "1", 1, CATEGORIA],
    ["categoria atual antes de encerrada", 51, 5, "1", 4, CATEGORIA],
    ["demanda encerrada", 51, 5, "1", 2, ENCERRADA],
  ])(
    "corrigir categoria recusa: %s, sem gravar",
    async (_nome, ocorrenciaId, demandaId, versao, categoriaId, falha) => {
      const { repo } = await preparar();
      const antes = await retrato(repo);

      expect(
        await repo.corrigirCategoria({ ocorrenciaId, demandaId, versao, categoriaId }),
      ).toEqual({ ok: false, falha });

      expect(await retrato(repo)).toEqual(antes);
    },
  );

  // `unir` moves every occurrence, so the merged-demanda branch is only a type guard in the demo.
  it.each(["separar", "corrigirCategoria"] as const)(
    "%s de uma ocorrencia movida por uma uniao, com o demandaId antigo, e conflito, sem gravar",
    async (operacao) => {
      const { repo } = await preparar();
      const { versao } = valor(await repo.demanda(4));
      const destino = valor(await repo.demanda(1)).versao;
      valor(
        await repo.unir({ demandaId: 1, origemId: 4, versao: destino, versaoOrigem: versao }),
      );
      const antes = await retrato(repo);
      const pedido = { ocorrenciaId: 41, demandaId: 4, versao };

      const r =
        operacao === "separar"
          ? await repo.separar(pedido)
          : await repo.corrigirCategoria({ ...pedido, categoriaId: 2 });

      expect(r).toEqual({ ok: false, falha: CONFLITO });
      expect(await retrato(repo)).toEqual(antes);
    },
  );

  it("repetir uma separacao ja feita e conflito e nao cria outra demanda", async () => {
    const { repo } = await preparar();
    const pedido = await pedidoDe(repo, 13, 1);
    valor(await repo.separar(pedido));
    const antes = await retrato(repo);

    expect(await repo.separar(pedido)).toEqual({ ok: false, falha: CONFLITO });

    expect(await retrato(repo)).toEqual(antes);
  });

  it("corrige categoria com outras ocorrencias: sai da demanda e entra na aberta da nova categoria", async () => {
    const { repo } = await preparar();
    const antiga = valor(await repo.demanda(1));
    const alvo = valor(await repo.demanda(2));

    const r = valor(
      await repo.corrigirCategoria({ ...(await pedidoDe(repo, 12, 1)), categoriaId: 2 }),
    );

    expect(r).toEqual({ reavaliacao: true });
    const depois = valor(await repo.demanda(1));
    expect(depois.relatos).toBe(2);
    expect(depois.categoria.id).toBe(1);
    expect(depois.versao).toBe(String(Number(antiga.versao) + 1));
    expect(valor(await repo.demanda(2)).relatos).toBe(3);
    // A system link: the receiving demanda's `versao` does not move.
    expect(valor(await repo.demanda(2)).versao).toBe(alvo.versao);
    const movida = valor(await repo.ocorrencias(2, { pagina: 1, tamanho: 10 })).itens.find(
      (o) => o.id === 12,
    )!;
    expect(movida.origem).toBe("AUTOMATICA");
    expect(movida.revisadaPor).toBeUndefined();
  });

  it("corrige categoria com outras ocorrencias e sem demanda aberta da nova: cria uma do sistema", async () => {
    const { repo } = await preparar();

    const r = valor(
      await repo.corrigirCategoria({ ...(await pedidoDe(repo, 13, 1)), categoriaId: 4 }),
    );

    expect(r).toEqual({ reavaliacao: true });
    // d5 (DEJETO) is closed, so a new demanda (8) receives the occurrence.
    expect(await ids(repo, ABERTAS)).toEqual([1, 2, 3, 4, 7, 8]);
    const nova = valor(await repo.demanda(8));
    expect(nova.categoria.id).toBe(4);
    expect(nova.relatos).toBe(1);
    expect(nova.historico).toEqual([{ status: "ABERTA", em: AGORA.toISOString() }]);
    expect(valor(await repo.demanda(5)).relatos).toBe(1);
  });

  it("corrige a categoria da unica ocorrencia: a demanda inteira muda de categoria", async () => {
    const { repo } = await preparar();
    const antes = valor(await repo.demanda(3));
    const [ocorrenciaAntes] = valor(await repo.ocorrencias(3, { pagina: 1, tamanho: 10 })).itens;

    // DEJETO has no open demanda: nothing new is created, demanda 3 itself takes the category.
    const r = valor(
      await repo.corrigirCategoria({ ...(await pedidoDe(repo, 31, 3)), categoriaId: 4 }),
    );

    expect(r).toEqual({ reavaliacao: false, demandaId: 3 });
    const depois = valor(await repo.demanda(3));
    expect(depois).toEqual({
      ...antes,
      categoria: CATEGORIAS_DEMO[3],
      versao: String(Number(antes.versao) + 1),
    });
    expect(valor(await repo.ocorrencias(3, { pagina: 1, tamanho: 10 })).itens).toEqual([
      ocorrenciaAntes,
    ]);
    expect(await ids(repo, ABERTAS)).toEqual([1, 2, 3, 4, 7]);
    // The occurrence took the category too: asking for it again is "same category".
    expect(
      await repo.corrigirCategoria({ ...(await pedidoDe(repo, 31, 3)), categoriaId: 4 }),
    ).toEqual({ ok: false, falha: CATEGORIA });
  });
});

describe("revisao", () => {
  it("lista as mais antigas primeiro, com 0 e N candidatas por score decrescente", async () => {
    const { repo } = await preparar();
    const { itens, total } = valor(await repo.revisoes(PRIMEIRA_PAGINA));
    // 102 arrived 3 h ago, 101 5 h ago: oldest first
    expect(itens.map((i) => i.ocorrenciaId)).toEqual([101, 102]);
    expect(itens.map((i) => i.candidatas)).toEqual([2, 0]);
    expect(total).toBe(2);
    const [com, sem] = await detalhesEmRevisao(repo);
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

  it("o item da lista nao leva codigo de rastreio nem texto livre", async () => {
    const { repo } = await preparar();
    const { itens } = valor(await repo.revisoes(PRIMEIRA_PAGINA));
    for (const item of itens) {
      expect(Object.keys(item).sort()).toEqual(["candidatas", "categoria", "criadoEm", "ocorrenciaId"]);
    }
    expect(JSON.stringify(itens)).not.toMatch(/FAKE|Relato/);
  });

  it("pagina a lista, mantendo o total", async () => {
    const { repo } = await preparar();
    const idsDa = async (pagina: number) => {
      const p = valor(await repo.revisoes({ pagina, tamanho: 1 }));
      return [p.itens.map((i) => i.ocorrenciaId), p.total];
    };
    expect(await idsDa(1)).toEqual([[101], 2]);
    expect(await idsDa(2)).toEqual([[102], 2]);
    expect(await idsDa(3)).toEqual([[], 2]);
  });

  it.each([
    [{ pagina: 0, tamanho: 10 }, "pagina"],
    [{ pagina: 1.5, tamanho: 10 }, "pagina"],
    [{ pagina: 1, tamanho: 0 }, "tamanho"],
    [{ pagina: 1, tamanho: 101 }, "tamanho"],
    [{ pagina: 1, tamanho: 1.5 }, "tamanho"],
    [{ pagina: 102, tamanho: 100 }, "pagina"],
    [{ pagina: 10_002, tamanho: 1 }, "pagina"],
  ])("recusa a paginacao %j", async (paginacao, campo) => {
    const { repo } = await preparar();
    expect(await repo.revisoes(paginacao)).toEqual({
      ok: false,
      falha: { tipo: "requisicaoInvalida", campos: [campo] },
    });
  });

  it("aceita o deslocamento no limite de 10 000", async () => {
    const { repo } = await preparar();
    expect(valor(await repo.revisoes({ pagina: 101, tamanho: 100 })).itens).toEqual([]);
    expect(valor(await repo.revisoes({ pagina: 10_001, tamanho: 1 })).itens).toEqual([]);
  });

  it("o detalhe leva a rodada e uma ocorrencia sem distancia, origem ou revisor", async () => {
    const { repo } = await preparar();
    const item = valor(await repo.revisao(101));
    expect(item.rodada).toBe(1);
    expect(Object.keys(item.ocorrencia).sort()).toEqual([
      "categoria",
      "codigoRastreio",
      "criadoEm",
      "descricao",
      "endereco",
      "id",
      "identificada",
      "imagens",
      "precisaoGps",
    ]);
  });

  it("so oferece candidatas da categoria atual da ocorrencia", async () => {
    const { repo } = await preparar();
    // The seed lists demanda 3 (another category) with the highest score.
    expect(valor(await repo.revisao(101)).candidatas.map((c) => c.demanda.id)).toEqual([4, 1]);
    expect(
      await repo.decidirRevisao({ decisao: "ASSOCIAR", ocorrenciaId: 101, demandaId: 3, rodada: 1 }),
    ).toEqual({ ok: false, falha: { tipo: "requisicaoInvalida", campos: ["demandaId"] } });
  });

  it("so oferece candidatas visiveis, com no maximo 6 imagens, as mais recentes primeiro", async () => {
    const { repo } = await preparar();
    // Demanda 4 is absorbed: no longer a candidate; demanda 1 now holds 9 photos.
    valor(await repo.unir(await uniaoDe(repo, 1, 4)));

    const { candidatas } = valor(await repo.revisao(101));

    expect(candidatas.map((c) => c.demanda.id)).toEqual([1]);
    expect(candidatas[0]!.imagens.map((i) => i.id)).toEqual([
      "13-1",
      "13-2",
      "41-1",
      "41-2",
      "41-3",
      "12-1",
    ]);
    expect(valor(await repo.revisoes(PRIMEIRA_PAGINA)).itens[0]!.candidatas).toBe(1);
  });

  it("ASSOCIAR junta a candidata escolhida e tira o item da fila de revisao", async () => {
    const { repo } = await preparar();
    const r = valor(
      await repo.decidirRevisao({ decisao: "ASSOCIAR", ocorrenciaId: 101, demandaId: 4, rodada: 1 }),
    );
    expect(r).toEqual({ decisao: "ASSOCIAR", demandaId: 4 });
    expect(valor(await repo.demanda(4)).relatos).toBe(2);
    expect(valor(await repo.contadores()).revisoes).toBe(1);
    const oc = valor(await repo.ocorrencias(4, { pagina: 1, tamanho: 10 })).itens.find((o) => o.id === 101)!;
    expect(oc.origem).toBe("REVISAO");
    expect(oc.revisadaPor).toBeDefined();
  });

  it("NOVA_DEMANDA cria demanda nova, tambem sem candidatas", async () => {
    const { repo } = await preparar();
    const r = valor(
      await repo.decidirRevisao({ decisao: "NOVA_DEMANDA", ocorrenciaId: 102, rodada: 1 }),
    );
    expect(r.decisao).toBe("NOVA_DEMANDA");
    const d = valor(await repo.demanda(demandaDe(r)));
    expect(d.status).toBe("ABERTA");
    expect(d.categoria.codigo).toBe("ESGOTO");
  });

  it("recusa ASSOCIAR a quem nao e candidata e sem candidatas", async () => {
    const { repo } = await preparar();
    expect(
      tipoDaFalha(
        await repo.decidirRevisao({ decisao: "ASSOCIAR", ocorrenciaId: 101, demandaId: 2, rodada: 1 }),
      ),
    ).toBe("requisicaoInvalida");
    expect(
      tipoDaFalha(
        await repo.decidirRevisao({ decisao: "ASSOCIAR", ocorrenciaId: 102, demandaId: 2, rodada: 1 }),
      ),
    ).toBe("requisicaoInvalida");
  });

  it("recusa ASSOCIAR a demanda encerrada com falha propria (nao o conflito) e nao grava nada (B11)", async () => {
    const { repo } = await preparar();
    const d = valor(await repo.demanda(4));
    valor(await repo.alterarSituacao({ demandaId: 4, status: "REJEITADA", versao: d.versao }));
    const versaoAntes = valor(await repo.demanda(4)).versao;
    const relatosAntes = valor(await repo.demanda(4)).relatos;

    const r = await repo.decidirRevisao({
      decisao: "ASSOCIAR",
      ocorrenciaId: 101,
      demandaId: 4,
      rodada: 1,
    });

    expect(r.ok).toBe(false);
    expect(tipoDaFalha(r)).toBe("requisicaoInvalida");
    if (!r.ok && r.falha.tipo === "requisicaoInvalida") expect(r.falha.campos).toEqual(["demandaId"]);
    expect(r).toEqual({
      ok: false,
      falha: { tipo: "requisicaoInvalida", campos: ["demandaId"], causa: "demandaEncerrada" },
    });
    // Nothing was written: the occurrence is still waiting and the demanda is untouched.
    expect(valor(await repo.revisao(101)).ocorrencia.id).toBe(101);
    expect(valor(await repo.demanda(4)).versao).toBe(versaoAntes);
    expect(valor(await repo.demanda(4)).relatos).toBe(relatosAntes);
    // The occurrence can still be decided (not "already decided").
    expect(
      demandaDe(
        valor(
          await repo.decidirRevisao({ decisao: "ASSOCIAR", ocorrenciaId: 101, demandaId: 1, rodada: 1 }),
        ),
      ),
    ).toBe(1);
  });

  it("segunda decisao sobre o mesmo item e conflito (outro gestor ja decidiu)", async () => {
    const { repo } = await preparar();
    valor(await repo.decidirRevisao({ decisao: "NOVA_DEMANDA", ocorrenciaId: 101, rodada: 1 }));
    expect(
      tipoDaFalha(
        await repo.decidirRevisao({ decisao: "ASSOCIAR", ocorrenciaId: 101, demandaId: 4, rodada: 1 }),
      ),
    ).toBe("conflito");
    expect(
      tipoDaFalha(await repo.decidirRevisao({ decisao: "REPROCESSAR", ocorrenciaId: 101, rodada: 1 })),
    ).toBe("conflito");
    expect(
      tipoDaFalha(
        await repo.decidirRevisao({ decisao: "NOVA_DEMANDA", ocorrenciaId: 9999, rodada: 1 }),
      ),
    ).toBe("naoEncontrado");
  });

  it.each([0, -1, 1.5, 32_768, Number.NaN])("recusa a rodada %s sem gravar", async (rodada) => {
    const { repo } = await preparar();
    expect(
      await repo.decidirRevisao({ decisao: "NOVA_DEMANDA", ocorrenciaId: 101, rodada }),
    ).toEqual({ ok: false, falha: { tipo: "requisicaoInvalida", campos: ["rodada"] } });
    expect(valor(await repo.revisao(101)).rodada).toBe(1);
    expect(valor(await repo.contadores())).toEqual({ demandasNaoEncerradas: 5, revisoes: 2 });
  });

  it.each(["ASSOCIAR", "NOVA_DEMANDA", "REPROCESSAR"] as const)(
    "%s de outra rodada e conflito e nao grava nada",
    async (decisao) => {
      const { repo } = await preparar();
      const antes = valor(await repo.demanda(4));
      const contadores = valor(await repo.contadores());

      const r = await repo.decidirRevisao(
        decisao === "ASSOCIAR"
          ? { decisao, ocorrenciaId: 101, demandaId: 4, rodada: 2 }
          : { decisao, ocorrenciaId: 101, rodada: 2 },
      );

      expect(r).toEqual({ ok: false, falha: { tipo: "conflito" } });
      expect(valor(await repo.revisao(101)).rodada).toBe(1);
      expect(valor(await repo.demanda(4))).toEqual(antes);
      expect(valor(await repo.contadores())).toEqual(contadores);
    },
  );

  it("REPROCESSAR abre uma nova rodada, com as mesmas candidatas, e a anterior deixa de valer", async () => {
    const { repo } = await preparar();
    const antes = valor(await repo.revisao(101));

    expect(
      valor(await repo.decidirRevisao({ decisao: "REPROCESSAR", ocorrenciaId: 101, rodada: 1 })),
    ).toEqual({ decisao: "REPROCESSAR" });

    const depois = valor(await repo.revisao(101));
    expect(depois.rodada).toBe(2);
    expect(depois.candidatas).toEqual(antes.candidatas);
    expect(valor(await repo.contadores()).revisoes).toBe(2);
    expect(
      tipoDaFalha(
        await repo.decidirRevisao({ decisao: "NOVA_DEMANDA", ocorrenciaId: 101, rodada: 1 }),
      ),
    ).toBe("conflito");
    expect(
      valor(
        await repo.decidirRevisao({ decisao: "ASSOCIAR", ocorrenciaId: 101, demandaId: 4, rodada: 2 }),
      ),
    ).toEqual({ decisao: "ASSOCIAR", demandaId: 4 });
  });
});

describe("isolamento entre instancias", () => {
  it("cada instancia comeca do mesmo estado", async () => {
    const a = await preparar();
    valor(await a.repo.separar(await pedidoDe(a.repo, 13, 1)));
    const b = await preparar();
    expect(valor(await b.repo.demanda(1)).relatos).toBe(3);
  });
});

describe("mapa demo", () => {
  it("lists only the open demandas in queue order, with positions on the grid", async () => {
    const { repo } = await preparar();

    const mapa = valor(await repo.mapa());
    const fila = valor(await repo.fila({ ...ABERTAS, tamanho: 100 }));

    expect(mapa.truncado).toBe(false);
    expect(mapa.itens.map((d) => d.id)).toEqual(fila.itens.map((d) => d.id));
    expect(mapa.itens.map((d) => d.posicaoFila)).toEqual(mapa.itens.map((_, i) => i + 1));
    for (const d of mapa.itens) {
      expect(["ABERTA", "EM_ANDAMENTO"]).toContain(d.status);
      expect(Math.abs(Math.round(d.posicao.latitude / 0.0005) * 0.0005 - d.posicao.latitude)).toBeLessThan(1e-9);
    }
  });

  it("gives the detail the same position as the map", async () => {
    const { repo } = await preparar();

    const [primeira] = valor(await repo.mapa()).itens;
    if (primeira === undefined) throw new Error("sem demanda no mapa");
    expect(valor(await repo.demanda(primeira.id)).posicao).toEqual(primeira.posicao);
  });
});
