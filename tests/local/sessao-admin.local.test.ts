import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { SessaoGestor } from "@/server/painel/dominio";

import { estadoDoAmbiente, iniciarRodada } from "./ambiente";
import { RELATOS, obterCenario } from "./cenario";
import {
  encerrarSessoes,
  esquecerSessao,
  imprimirPedidos,
  painelDoTeste,
  pedidosDesde,
  registrarSessao,
  totalDePedidos,
  type SessaoAberta,
} from "./contexto";
import {
  ADMIN,
  abrirSessao,
  enviarEntrada,
  entrarComo,
  foraDaLista,
  lembrarSenha,
  servidorDaRodada,
} from "./login";
import { confirmar, exigirOk, resultadoDe, tipoDe } from "./sigilo";

/**
 * WD8 T1: staff session through the panel's authentication adapter (AC-5), staff administration
 * (AC-6) and the run's citizen scenario (AC-4). Prints statuses and booleans only (AC-3).
 */

const estado = estadoDoAmbiente();
const ativo = estado.ativo;
const comChave = estado.ativo && estado.ambiente.chavePainel !== undefined;

describe.skipIf(!ativo)("WD8 sessão, administração e cenário", () => {
  let inicioDoArquivo = 0;

  beforeAll(() => {
    // First, before any request that writes (AC-6 creates rows): N is spent from here on.
    iniciarRodada();
    inicioDoArquivo = totalDePedidos();
  });

  afterAll(async () => {
    await encerrarSessoes();
    imprimirPedidos("sessao-admin", inicioDoArquivo);
  });

  describe("sessão do servidor (AC-5)", () => {
    let s0: SessaoGestor | undefined;
    let inicioLogin = 0;

    it("entrar com e-mail e senha dá sessão de ADMINISTRADOR", async () => {
      inicioLogin = totalDePedidos();
      const { resultado } = await entrarComo(ADMIN);
      expect(resultadoDe(resultado)).toBe("ok");
      s0 = exigirOk(resultado, "entrar (s0)");
      registrarSessao({ rotulo: "s0", token: s0.token, papel: s0.gestor.papel, nome: s0.gestor.nome });
      expect(s0.gestor.papel).toBe("ADMINISTRADOR");
      confirmar(Number.isFinite(Date.parse(s0.expiraEm)), "expiraEm é um instante");
    });

    it("gestorAtual devolve o mesmo gestor", async () => {
      const sessao = s0;
      confirmar(sessao !== undefined, "sessão s0 aberta");
      if (sessao === undefined) return;
      const atual = exigirOk(await painelDoTeste().autenticacao.gestorAtual(sessao.token), "gestorAtual (s0)");
      expect(atual.papel).toBe("ADMINISTRADOR");
      confirmar(atual.nome === sessao.gestor.nome, "nome de gestorAtual igual ao da sessão");
    });

    it("senha errada do administrador é credenciaisInvalidas", async () => {
      const resultado = await enviarEntrada({ email: ADMIN.email, senha: `errada-${Date.now()}-x` });
      expect(resultadoDe(resultado)).toBe("credenciaisInvalidas");
    });

    it("e-mail fora da lista é a mesma recusa (credenciaisInvalidas)", async () => {
      const { resultado } = await entrarComo(foraDaLista());
      expect(resultadoDe(resultado)).toBe("credenciaisInvalidas");
    });

    it.skipIf(!comChave)("com a chave do painel, o login envia os dois cabeçalhos de IP e as outras rotas não", () => {
      const pedidos = pedidosDesde(inicioLogin);
      const entrada = pedidos.filter((p) => p.metodo === "POST" && p.rota === "/gestor/sessao/senha");
      const me = pedidos.filter((p) => p.metodo === "GET" && p.rota === "/gestor/me");
      // Each kind must be present, so no `every` below holds on an empty list.
      confirmar(entrada.length >= 1, "houve POST /gestor/sessao/senha");
      confirmar(me.length >= 1, "houve GET /gestor/me");
      confirmar(entrada.every((p) => p.comIp && p.comChave), "entrar: X-Repara-Cliente-Ip e X-Repara-Painel-Chave presentes");
      confirmar(me.every((p) => !p.comIp && !p.comChave), "GET /gestor/me sem cabeçalhos de IP");
    });

    if (!comChave) {
      it("cabeçalhos de IP no login: NOT RUN (sem chave do painel em segredos.env)", () => {
        console.log("[wd8] AC-5 cabeçalhos de IP: NOT RUN (sem chave do painel)");
      });
    }

    it("encerrar revoga a sessão; um segundo encerrar é sucesso", async () => {
      const sessao = s0;
      confirmar(sessao !== undefined, "sessão s0 aberta");
      if (sessao === undefined) return;
      const { autenticacao } = painelDoTeste();
      expect(resultadoDe(await autenticacao.encerrar(sessao.token))).toBe("ok");
      esquecerSessao("s0");
      expect(resultadoDe(await autenticacao.gestorAtual(sessao.token))).toBe("naoAutenticado");
      const antes = totalDePedidos();
      expect(resultadoDe(await autenticacao.encerrar(sessao.token))).toBe("ok");
      // The adapter reads the backend's 401 (already revoked) as success: the request was sent
      // and answered 401, not refused locally.
      const encerrar = pedidosDesde(antes).filter(
        (p) => p.metodo === "POST" && p.rota === "/gestor/sessao/encerrar",
      );
      expect(encerrar.length).toBe(1);
      expect(encerrar[encerrar.length - 1].status).toBe(401);
    });
  });

  describe("administração de servidores (AC-6)", () => {
    let s1: SessaoAberta | undefined;
    let servidorSessao: SessaoAberta | undefined;
    let meuId = 0;
    let servidorId = 0;

    function admin(): SessaoAberta {
      if (s1 === undefined) throw new Error("sessão s1 ausente");
      return s1;
    }

    beforeAll(async () => {
      s1 = await abrirSessao(ADMIN, "s1");
    });

    it("listar: forma, uma única linha `eu`, a do administrador", async () => {
      const itens = exigirOk(await painelDoTeste().administracaoPara(admin().token).listar(), "listar");
      confirmar(itens.length >= 1, "lista não vazia");
      const meus = itens.filter((item) => item.eu);
      expect(meus.length).toBe(1);
      expect(meus[0].papel).toBe("ADMINISTRADOR");
      confirmar(meus[0].ativo && meus[0].vinculado, "linha própria ativa e vinculada");
      confirmar(meus[0].email === ADMIN.email, "linha própria é a do administrador semeado");
      meuId = meus[0].id;
      const servidor = servidorDaRodada();
      confirmar(!itens.some((item) => item.email === servidor.email), "servidor da rodada ainda não existe");
    });

    it("convidar o servidor da rodada cria a linha pendente; aceitar ativa; de novo é conflito", async () => {
      const servidor = servidorDaRodada();
      const administracao = painelDoTeste().administracaoPara(admin().token);
      const criado = exigirOk(
        await administracao.convidar({ email: servidor.email, papel: "SERVIDOR_PUBLICO" }),
        "convidar",
      );
      expect(criado.novo).toBe(true);
      expect(criado.servidor.papel).toBe("SERVIDOR_PUBLICO");
      confirmar(criado.servidor.ativo && !criado.servidor.vinculado && !criado.servidor.eu, "nova linha ativa, pendente, não minha");
      confirmar(criado.servidor.convite?.valido === true, "convite pendente e válido");
      confirmar(criado.servidor.email === servidor.email, "e-mail da linha criada é o pedido");
      servidorId = criado.servidor.id;
      // Pending: inviting again is a new link (200), the old one stops working.
      const denovo = exigirOk(
        await administracao.convidar({ email: servidor.email, papel: "SERVIDOR_PUBLICO" }),
        "convidar de novo (pendente)",
      );
      expect(denovo.novo).toBe(false);
      confirmar(criado.link !== undefined && denovo.link !== undefined, "sem e-mail local, os links voltam");
      if (criado.link === undefined || denovo.link === undefined) return;
      const tokenDe = (link: string) => link.slice(link.indexOf("#") + 1);
      const velho = await painelDoTeste().autenticacao.consultarConvite({ token: tokenDe(criado.link) });
      expect(resultadoDe(velho)).toBe("conviteInvalido");
      const senha = `rodada-${crypto.randomUUID()}`;
      lembrarSenha(servidor.email, senha);
      const aceito = exigirOk(
        await painelDoTeste().autenticacao.aceitarConvite({ token: tokenDe(denovo.link), senha }),
        "aceitar convite",
      );
      expect(aceito.gestor.papel).toBe("SERVIDOR_PUBLICO");
      await painelDoTeste().autenticacao.encerrar(aceito.token);
      const repetido = await administracao.convidar({ email: servidor.email, papel: "SERVIDOR_PUBLICO" });
      expect(resultadoDe(repetido)).toBe("conflito");
    });

    it("o servidor entra com a senha criada no convite, com papel SERVIDOR_PUBLICO", async () => {
      servidorSessao = await abrirSessao(servidorDaRodada(), "servidor");
      expect(servidorSessao.papel).toBe("SERVIDOR_PUBLICO");
      const itens = exigirOk(await painelDoTeste().administracaoPara(admin().token).listar(), "listar após login");
      const linha = itens.find((item) => item.id === servidorId);
      confirmar(linha !== undefined && linha.vinculado && linha.ultimoLoginEm !== undefined, "linha do servidor vinculada, com ultimoLoginEm");
    });

    it("candidatasUniao do servidor é acessoNegado", async () => {
      const sessao = servidorSessao;
      confirmar(sessao !== undefined, "sessão do servidor aberta");
      if (sessao === undefined) return;
      const fila = exigirOk(
        await painelDoTeste().repositorioPara(admin().token).fila({ aba: "abertas", pagina: 1, tamanho: 1 }),
        "fila (uma demanda aberta qualquer)",
      );
      confirmar(fila.itens.length === 1, "há uma demanda aberta");
      const resultado = await painelDoTeste().repositorioPara(sessao.token).candidatasUniao(fila.itens[0].id);
      expect(resultadoDe(resultado)).toBe("acessoNegado");
    });

    it("desativar a própria linha é conflito", async () => {
      confirmar(meuId > 0, "id da linha própria conhecido");
      const resultado = await painelDoTeste().administracaoPara(admin().token).desativar(meuId);
      expect(resultadoDe(resultado)).toBe("conflito");
    });

    it("desativar o servidor ao fim: sucesso, e o token dele passa a naoAutenticado", async () => {
      confirmar(servidorId > 0, "id do servidor conhecido");
      const resultado = await painelDoTeste().administracaoPara(admin().token).desativar(servidorId);
      expect(resultadoDe(resultado)).toBe("ok");
      const sessao = servidorSessao;
      if (sessao !== undefined) {
        expect(tipoDe(await painelDoTeste().autenticacao.gestorAtual(sessao.token))).toBe("naoAutenticado");
        esquecerSessao(sessao.rotulo);
      }
    });
  });

  describe("cenário da rodada (AC-4)", () => {
    it(
      "cria relatos e espera as ondas do matching no layout esperado",
      async () => {
        const cenario = await obterCenario();
        const { itens } = cenario;
        for (const relato of RELATOS) {
          const item = itens[relato.chave];
          expect(`${relato.chave}:${item.statusOcorrencia}`).toBe(`${relato.chave}:${relato.esperado}`);
          confirmar(item.ocorrenciaId > 0, `${relato.chave}: ocorrência resolvida`);
          confirmar(item.imagemIds.length === 1, `${relato.chave}: uma foto`);
          confirmar(
            relato.esperado === "EM_REVISAO" ? item.demandaId === undefined : (item.demandaId ?? 0) > 0,
            `${relato.chave}: demanda conforme o status`,
          );
        }
        confirmar(itens.c2.demandaId === itens.c1.demandaId, "c2 na demanda de c1 (dois relatos para separar)");
        confirmar(itens.e2.demandaId === itens.e1.demandaId, "e2 na demanda de e1 (dois relatos para categoria)");
        const demandas = new Set(
          (["sit", "a1", "b1", "c1", "d1", "e1", "e3", "unis", "unia", "unic", "r1"] as const).map(
            (chave) => itens[chave].demandaId,
          ),
        );
        expect(demandas.size).toBe(11);
      },
      600_000,
    );
  });
});
