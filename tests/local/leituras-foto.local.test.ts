import { randomBytes, randomInt } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import type { StatusDemanda } from "@/server/painel/dominio";
import type { PainelRepositorio } from "@/server/painel/portas";

import { ambiente, estadoDoAmbiente, iniciarRodada } from "./ambiente";
import { demandaDoItem, obterCenario, type Cenario } from "./cenario";
import {
  encerrarSessoes,
  esquecerSessao,
  imprimirPedidos,
  painelDoTeste,
  registrarSessao,
  totalDePedidos,
  type SessaoAberta,
} from "./contexto";
import { ADMIN, abrirSessao, entrarComo } from "./login";
import { confirmar, exigirOk, registrarSentinela, resultadoDe } from "./sigilo";

/**
 * WD8 T2: reads (AC-7) and photos (AC-8) through the panel's HTTP adapters, and the photo
 * route body `servirFoto` with the real DAL and seal (only `next/headers` and `connection`
 * from `next/server` are mocked). Prints
 * statuses, failure kinds and booleans only (AC-3).
 */

const estado = estadoDoAmbiente();
const ativo = estado.ativo;

const ALFABETO_CODIGO = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const ABERTOS: readonly StatusDemanda[] = ["ABERTA", "EM_ANDAMENTO"];
const ENCERRADOS: readonly StatusDemanda[] = ["RESOLVIDA", "REJEITADA"];

function codigoDesconhecido(): string {
  let codigo = "";
  for (let i = 0; i < 8; i += 1) codigo += ALFABETO_CODIGO[randomInt(ALFABETO_CODIGO.length)];
  registrarSentinela(codigo);
  return codigo;
}

function ehJpeg(bytes: Uint8Array): boolean {
  return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

describe.skipIf(!ativo)("WD8 leituras e fotos", () => {
  let inicioDoArquivo = 0;
  let s1: SessaoAberta | undefined;
  let cenario: Cenario | undefined;

  function repositorio(): PainelRepositorio {
    if (s1 === undefined) throw new Error("sessão leituras ausente");
    return painelDoTeste().repositorioPara(s1.token);
  }

  function dados(): Cenario {
    if (cenario === undefined) throw new Error("cenário ausente");
    return cenario;
  }

  beforeAll(async () => {
    iniciarRodada();
    inicioDoArquivo = totalDePedidos();
    // Memoized: created by sessao-admin in a full run, here when this file runs alone.
    cenario = await obterCenario();
    s1 = await abrirSessao(ADMIN, "leituras");
  }, 600_000);

  afterAll(async () => {
    await encerrarSessoes();
    imprimirPedidos("leituras-foto", inicioDoArquivo);
  });

  describe("leituras (AC-7)", () => {
    it("contadores: inteiros não negativos que incluem o cenário", async () => {
      const contadores = exigirOk(await repositorio().contadores(), "contadores");
      confirmar(Number.isSafeInteger(contadores.demandasNaoEncerradas), "demandasNaoEncerradas inteiro");
      confirmar(Number.isSafeInteger(contadores.revisoes), "revisoes inteiro");
      // 11 open scenario demandas and 3 review items (a2, b2, r2), before any mutation of T3.
      confirmar(contadores.demandasNaoEncerradas >= 11, "demandasNaoEncerradas >= 11");
      confirmar(contadores.revisoes >= 3, "revisoes >= 3");
    });

    it("categorias: as do cenário encontradas por código, ids iguais", async () => {
      const lista = exigirOk(await repositorio().categorias(), "categorias");
      for (const [codigo, id] of Object.entries(dados().categorias)) {
        const categoria = lista.find((c) => c.codigo === codigo);
        expect(`${codigo}:${categoria?.id ?? "ausente"}`).toBe(`${codigo}:${id}`);
      }
      confirmar(new Set(lista.map((c) => c.id)).size === lista.length, "ids de categoria únicos");
    });

    it("fila abertas (tamanho 100): status da aba, total igual ao total da aba", async () => {
      const pagina = exigirOk(
        await repositorio().fila({ aba: "abertas", pagina: 1, tamanho: 100 }),
        "fila abertas",
      );
      confirmar(pagina.itens.length === Math.min(100, pagina.total), "itens = min(100, total)");
      confirmar(pagina.itens.every((d) => ABERTOS.includes(d.status)), "só status abertos");
      expect(pagina.total).toBe(pagina.totaisPorAba.abertas);
      confirmar(pagina.itens.every((d) => d.encerradoEm === undefined), "abertas sem encerradoEm");
      console.log(`[wd8] fila abertas: ${pagina.itens.length} itens de ${pagina.total}`);
    });

    it("fila encerradas: status da aba, total igual ao total da aba, encerradoEm presente", async (ctx) => {
      const pagina = exigirOk(
        await repositorio().fila({ aba: "encerradas", pagina: 1, tamanho: 100 }),
        "fila encerradas",
      );
      expect(pagina.total).toBe(pagina.totaisPorAba.encerradas);
      console.log(`[wd8] fila encerradas: ${pagina.itens.length} itens de ${pagina.total}`);
      if (pagina.itens.length === 0) {
        // The run closes its own demandas only later (situacao, uniao): nothing to check here.
        console.log("[wd8] AC-7 fila encerradas: NOT RUN (nenhuma demanda encerrada no banco)");
        ctx.skip("nenhuma demanda encerrada no banco");
        return;
      }
      confirmar(pagina.itens.length === Math.min(100, pagina.total), "itens = min(100, total)");
      confirmar(pagina.itens.every((d) => ENCERRADOS.includes(d.status)), "só status encerrados");
      confirmar(pagina.itens.every((d) => d.encerradoEm !== undefined), "encerradas com encerradoEm");
    });

    it("fila com status da aba: só esse status, total dentro do total da aba", async () => {
      const pagina = exigirOk(
        await repositorio().fila({ aba: "abertas", status: "ABERTA", pagina: 1, tamanho: 100 }),
        "fila abertas status ABERTA",
      );
      confirmar(pagina.itens.length >= 1, "ao menos uma demanda ABERTA (o cenário tem 11)");
      confirmar(pagina.itens.every((d) => d.status === "ABERTA"), "só ABERTA");
      confirmar(pagina.total <= pagina.totaisPorAba.abertas, "total <= total da aba");
      const id = demandaDoItem(dados(), "sit");
      const estreita = exigirOk(
        await repositorio().fila({ aba: "abertas", status: "ABERTA", q: String(id), pagina: 1, tamanho: 100 }),
        "fila abertas status ABERTA q id",
      );
      confirmar(estreita.itens.some((d) => d.id === id), "demanda sit listada com status ABERTA");
    });

    it("fila com categoriaId: só essa categoria; o total da aba aplica o filtro", async () => {
      const dejeto = dados().categorias.DEJETO;
      const pagina = exigirOk(
        await repositorio().fila({ aba: "abertas", categoriaId: dejeto, pagina: 1, tamanho: 100 }),
        "fila categoriaId",
      );
      confirmar(pagina.itens.length >= 1, "ao menos uma demanda DEJETO aberta (c1)");
      confirmar(pagina.itens.every((d) => d.categoria.id === dejeto), "só a categoria pedida");
      expect(pagina.total).toBe(pagina.totaisPorAba.abertas);
      const id = demandaDoItem(dados(), "c1");
      const estreita = exigirOk(
        await repositorio().fila({ aba: "abertas", categoriaId: dejeto, q: String(id), pagina: 1, tamanho: 100 }),
        "fila categoriaId q id",
      );
      confirmar(estreita.itens.some((d) => d.id === id), "demanda c1 listada na sua categoria");
      const outra = exigirOk(
        await repositorio().fila({
          aba: "abertas",
          categoriaId: dados().categorias.BURACO,
          q: String(id),
          pagina: 1,
          tamanho: 100,
        }),
        "fila outra categoria q id",
      );
      confirmar(!outra.itens.some((d) => d.id === id), "demanda c1 ausente em outra categoria");
    });

    it("fila com q = id da demanda: a demanda é encontrada", async () => {
      const id = demandaDoItem(dados(), "sit");
      const pagina = exigirOk(
        await repositorio().fila({ aba: "abertas", q: String(id), pagina: 1, tamanho: 100 }),
        "fila q por id",
      );
      confirmar(pagina.itens.some((d) => d.id === id), "demanda sit encontrada pelo id");
    });

    // "q by protocol substring" runs in situacao.local.test.ts, on the run's own protocol.

    it("fila: deslocamento 10 000 é aceito; acima dele é recusado sem pedido", async () => {
      // (201 - 1) * 50 = 10 000: the deepest page the backend accepts.
      const limite = await repositorio().fila({ aba: "abertas", pagina: 201, tamanho: 50 });
      expect(resultadoDe(limite)).toBe("ok");
      const antes = totalDePedidos();
      const alem = await repositorio().fila({ aba: "abertas", pagina: 202, tamanho: 50 });
      expect(resultadoDe(alem)).toBe("requisicaoInvalida[pagina]");
      expect(totalDePedidos() - antes).toBe(0);
    });

    it("demandaPorCodigo: o código da demanda sit dá a sua demanda", async () => {
      const { id } = exigirOk(
        await repositorio().demandaPorCodigo(dados().itens.sit.codigo),
        "demandaPorCodigo sit",
      );
      expect(id).toBe(demandaDoItem(dados(), "sit"));
    });

    it("demandaPorCodigo: código desconhecido e código ainda em revisão são naoEncontrado", async () => {
      expect(resultadoDe(await repositorio().demandaPorCodigo(codigoDesconhecido()))).toBe("naoEncontrado");
      expect(resultadoDe(await repositorio().demandaPorCodigo(dados().itens.a2.codigo))).toBe("naoEncontrado");
    });

    it("demanda sit: detalhe lido, unioes [], historico presente, transições de ABERTA", async () => {
      const detalhe = exigirOk(await repositorio().demanda(demandaDoItem(dados(), "sit")), "demanda sit");
      expect(detalhe.id).toBe(demandaDoItem(dados(), "sit"));
      expect(detalhe.status).toBe("ABERTA");
      expect(detalhe.categoria.id).toBe(dados().categorias.BURACO);
      expect(detalhe.versao).toBe("0");
      expect(detalhe.relatos).toBe(1);
      expect(detalhe.totalOcorrencias).toBe(1);
      expect(detalhe.unioes.length).toBe(0);
      confirmar(detalhe.numeroProtocolo === undefined, "sem protocolo");
      confirmar(detalhe.encerradoEm === undefined, "sem encerradoEm");
      confirmar(detalhe.historico.length >= 1, "historico presente");
      expect(detalhe.historico[0].status).toBe("ABERTA");
      confirmar(detalhe.historico[0].gestorNome === undefined, "primeiro evento é do sistema");
      expect([...detalhe.transicoesPermitidas].sort().join(",")).toBe("EM_ANDAMENTO,REJEITADA,RESOLVIDA");
      confirmar(Number.isFinite(detalhe.raioAgrupamentoMetros), "raioAgrupamentoMetros número");
    });

    it("demanda c1: dois relatos; ocorrencias (tamanho 100) lista as duas, mais nova primeiro", async () => {
      const id = demandaDoItem(dados(), "c1");
      const detalhe = exigirOk(await repositorio().demanda(id), "demanda c1");
      expect(detalhe.totalOcorrencias).toBe(2);
      expect(detalhe.relatos).toBe(2);
      expect(detalhe.unioes.length).toBe(0);
      const pagina = exigirOk(await repositorio().ocorrencias(id, { pagina: 1, tamanho: 100 }), "ocorrencias c1");
      expect(pagina.total).toBe(2);
      expect(pagina.itens.length).toBe(2);
      const { c1, c2 } = dados().itens;
      const ids = pagina.itens.map((o) => o.id);
      expect(ids.join(",")).toBe([c2.ocorrenciaId, c1.ocorrenciaId].join(","));
      confirmar(
        Date.parse(pagina.itens[0].criadoEm) >= Date.parse(pagina.itens[1].criadoEm),
        "mais nova primeiro",
      );
      confirmar(pagina.itens.every((o) => o.imagens.length === 1), "uma foto por ocorrência");
      confirmar(pagina.itens.every((o) => o.revisadaPor === undefined), "sem revisadaPor fora de revisão");
      confirmar(pagina.itens[0].descricao === c2.descricao, "descricao de c2 igual à enviada");
      confirmar(pagina.itens.every((o) => Number.isFinite(o.distanciaMetros)), "distanciaMetros número");
      console.log(`[wd8] ocorrencias c1: origem ${pagina.itens.map((o) => o.origem ?? "ausente").join(",")}`);
    });

    it("demanda e ocorrencias de um id inexistente são naoEncontrado", async () => {
      const inexistente = 999_999_999_999;
      expect(resultadoDe(await repositorio().demanda(inexistente))).toBe("naoEncontrado");
      expect(
        resultadoDe(await repositorio().ocorrencias(inexistente, { pagina: 1, tamanho: 10 })),
      ).toBe("naoEncontrado");
    });
  });

  describe("fotos pelo adaptador (AC-8)", () => {
    it("foto de uma imagem do cenário: image/jpeg com bytes JPEG", async () => {
      const foto = exigirOk(await repositorio().foto(dados().itens.sit.imagemIds[0]), "foto sit");
      expect(foto.contentType).toBe("image/jpeg");
      confirmar(ehJpeg(foto.bytes), "bytes começam com FF D8 FF");
    });

    it("foto de uma ocorrência em revisão também é servida", async () => {
      const foto = exigirOk(await repositorio().foto(dados().itens.a2.imagemIds[0]), "foto a2 (em revisão)");
      expect(foto.contentType).toBe("image/jpeg");
      confirmar(ehJpeg(foto.bytes), "bytes começam com FF D8 FF");
    });

    it("id não numérico é recusado sem pedido", async () => {
      const antes = totalDePedidos();
      expect(resultadoDe(await repositorio().foto("abc"))).toBe("requisicaoInvalida[id]");
      expect(totalDePedidos() - antes).toBe(0);
    });
  });

  describe("rota de foto servirFoto (AC-8, WD-A16 do lado do servidor)", () => {
    type Definido = { nome: string; valor: string; maxAge: unknown };
    // In-memory cookie jar of the mocked `next/headers` (with `connection`, the only mocks).
    const jar = new Map<string, string>();
    const definidos: Definido[] = [];
    let mockAtivo = false;

    const VARIAVEIS_PAINEL = [
      "PAINEL_MODO",
      "REPARA_API_BASE_URL",
      "PAINEL_SESSION_SECRET",
      "PAINEL_IP_CLIENTE",
      "PAINEL_CHAVE_IP",
      "PAINEL_GOOGLE_CLIENT_ID",
      "PAINEL_GOOGLE_CLIENT_SECRET",
      "PAINEL_URL_PUBLICA",
      "PAINEL_NOME_ORGAO",
    ] as const;
    const ambienteAntes = new Map<string, string | undefined>();

    let servirFoto: ((params: Promise<{ id: string }>) => Promise<Response>) | undefined;
    let nomeCookie = "";
    let sessaoFoto: SessaoAberta | undefined;
    let reiniciar: (() => void) | undefined;

    beforeAll(async () => {
      for (const nome of VARIAVEIS_PAINEL) ambienteAntes.set(nome, process.env[nome]);
      const segredo = randomBytes(32).toString("base64");
      registrarSentinela(segredo);
      process.env.PAINEL_MODO = "api";
      process.env.REPARA_API_BASE_URL = ambiente().apiBaseUrl;
      process.env.PAINEL_SESSION_SECRET = segredo;
      // The photo route sends no client IP: the key is not needed here.
      process.env.PAINEL_IP_CLIENTE = "desligado";
      delete process.env.PAINEL_CHAVE_IP;
      // A developer's Google login or agency settings must not shape `obterConfig` here; all
      // are restored in `afterAll`.
      delete process.env.PAINEL_GOOGLE_CLIENT_ID;
      delete process.env.PAINEL_GOOGLE_CLIENT_SECRET;
      delete process.env.PAINEL_URL_PUBLICA;
      delete process.env.PAINEL_NOME_ORGAO;

      mockAtivo = true;
      vi.doMock("next/headers", () => ({
        cookies: async () => {
          // Scoped to this block: a later file that reaches the cached DAL fails loudly.
          if (!mockAtivo) throw new Error("next/headers simulado fora de leituras-foto");
          return {
            get: (nome: string) => {
              const valor = jar.get(nome);
              return valor === undefined ? undefined : { name: nome, value: valor };
            },
            set: (nome: string, valor: string, opcoes: { maxAge?: number }) => {
              definidos.push({ nome, valor, maxAge: opcoes.maxAge });
              if (opcoes.maxAge === 0) jar.delete(nome);
              else jar.set(nome, valor);
            },
          };
        },
      }));
      // The DAL awaits `connection()`, which throws outside a Next request.
      vi.doMock("next/server", async (importarOriginal) => {
        const real = await importarOriginal<typeof import("next/server")>();
        return {
          ...real,
          connection: async () => {
            // Scoped to this block, like `next/headers` above.
            if (!mockAtivo) throw new Error("next/server simulado fora de leituras-foto");
          },
        };
      });
      ({ servirFoto } = await import("@/server/painel/fotos"));
      const { reiniciarPainelParaTeste } = await import("@/server/painel/repositorio");
      reiniciar = reiniciarPainelParaTeste;
      reiniciar();
      const { NOME_COOKIE } = await import("@/server/session/cookie");
      nomeCookie = NOME_COOKIE;
      const { selar } = await import("@/server/session/selo");
      const { obterConfig } = await import("@/server/config");

      // Own session (not the reads one), signed out below.
      const { resultado } = await entrarComo(ADMIN);
      const sessao = exigirOk(resultado, "entrar (foto)");
      sessaoFoto = { rotulo: "foto", token: sessao.token, papel: sessao.gestor.papel, nome: sessao.gestor.nome };
      registrarSessao(sessaoFoto);
      const selado = selar(
        {
          token: sessao.token,
          expiraEmSeg: Math.floor(Date.parse(sessao.expiraEm) / 1000),
          gestor: sessao.gestor,
        },
        obterConfig().chaveSessao,
      );
      registrarSentinela(selado);
      jar.set(NOME_COOKIE, selado);
    });

    afterAll(() => {
      mockAtivo = false;
      vi.doUnmock("next/headers");
      vi.doUnmock("next/server");
      reiniciar?.();
      for (const [nome, valor] of ambienteAntes) {
        if (valor === undefined) delete process.env[nome];
        else process.env[nome] = valor;
      }
      jar.clear();
    });

    async function servir(id: string): Promise<{ resposta: Response; rotas: string[] }> {
      if (servirFoto === undefined) throw new Error("servirFoto não carregado");
      const espiao = vi.spyOn(globalThis, "fetch");
      try {
        const resposta = await servirFoto(Promise.resolve({ id }));
        const rotas = espiao.mock.calls.map(([entrada]) => {
          const bruto =
            typeof entrada === "string" ? entrada : entrada instanceof URL ? entrada.href : entrada.url;
          return new URL(bruto).pathname.replace(/\/[0-9]+$/, "/{id}");
        });
        return { resposta, rotas };
      } finally {
        espiao.mockRestore();
      }
    }

    it("sessão viva: 200 com os cabeçalhos da rota e bytes JPEG; nenhum GET /gestor/me", async () => {
      const { resposta, rotas } = await servir(dados().itens.sit.imagemIds[0]);
      expect(resposta.status).toBe(200);
      expect(resposta.headers.get("Content-Type")).toBe("image/jpeg");
      expect(resposta.headers.get("Cache-Control")).toBe("private, no-store");
      expect(resposta.headers.get("X-Content-Type-Options")).toBe("nosniff");
      expect(resposta.headers.get("Content-Disposition")).toBe("inline");
      expect(resposta.headers.get("Vary")).toBe("Cookie");
      expect(resposta.headers.get("Content-Security-Policy")).toBe("default-src 'none'; sandbox");
      expect(resposta.headers.get("Cross-Origin-Resource-Policy")).toBe("same-origin");
      const bytes = new Uint8Array(await resposta.arrayBuffer());
      expect(resposta.headers.get("Content-Length")).toBe(String(bytes.byteLength));
      confirmar(ehJpeg(bytes), "bytes começam com FF D8 FF");
      expect(rotas.join(",")).toBe("/gestor/imagens/{id}");
      confirmar(definidos.length === 0, "cookie não alterado");
    });

    it("após encerrar a sessão: 401 e o cookie é apagado", async () => {
      const sessao = sessaoFoto;
      confirmar(sessao !== undefined, "sessão foto aberta");
      if (sessao === undefined) return;
      expect(resultadoDe(await painelDoTeste().autenticacao.encerrar(sessao.token))).toBe("ok");
      esquecerSessao(sessao.rotulo);
      const { resposta, rotas } = await servir(dados().itens.sit.imagemIds[0]);
      expect(resposta.status).toBe(401);
      // The 401 comes from the backend's bearer check (ADR-012), not from a local check.
      expect(rotas.join(",")).toBe("/gestor/imagens/{id}");
      expect(definidos.length).toBe(1);
      confirmar(definidos[0].nome === nomeCookie, "cookie de sessão apagado");
      confirmar(definidos[0].valor === "" && definidos[0].maxAge === 0, "valor vazio e maxAge 0");
      confirmar(!jar.has(nomeCookie), "jar sem o cookie");
    });

    it("sem cookie: 401 sem pedido ao backend e sem mexer no cookie", async () => {
      confirmar(!jar.has(nomeCookie), "jar sem o cookie antes do pedido");
      const definidosAntes = definidos.length;
      const { resposta, rotas } = await servir(dados().itens.sit.imagemIds[0]);
      expect(resposta.status).toBe(401);
      expect(rotas.length).toBe(0);
      expect(definidos.length).toBe(definidosAntes);
    });
  });
});
