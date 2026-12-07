// @vitest-environment node
import { describe, expect, it } from "vitest";

import type { Resultado } from "@/server/api/falhas";
import type { AdministracaoServidores, Painel } from "@/server/painel/portas";

import { criarPainelDemo } from "./painel-demo";
import { ID_GESTOR_DEMO } from "./servidores-demo";

const AGORA = new Date("2026-11-24T12:00:00Z");

function valor<T>(r: Resultado<T>): T {
  if (!r.ok) throw new Error(`falha inesperada: ${r.falha.tipo}`);
  return r.valor;
}

function tipo<T>(r: Resultado<T>): string {
  return r.ok ? "ok" : r.falha.tipo;
}

async function preparar(papel?: "SERVIDOR_PUBLICO" | "ADMINISTRADOR") {
  const painel: Painel = criarPainelDemo({ agora: () => AGORA, ...(papel === undefined ? {} : { papel }) });
  const sessao = valor(
    await painel.autenticacao.entrarComSenha({ email: "gestora@exemplo.test", senha: "demonstracao" }),
  );
  const adm: AdministracaoServidores = painel.administracaoPara(sessao.token);
  return { painel, sessao, adm };
}

describe("administracao demo", () => {
  it("o gestor demo e administrador por padrao e pode ser servidor comum por opcao", async () => {
    expect((await preparar()).sessao.gestor.papel).toBe("ADMINISTRADOR");
    expect((await preparar("SERVIDOR_PUBLICO")).sessao.gestor.papel).toBe("SERVIDOR_PUBLICO");
  });

  it("lista o mais novo primeiro e inclui a linha do proprio gestor demo", async () => {
    const { adm, sessao } = await preparar();
    const lista = valor(await adm.listar());
    const datas = lista.map((s) => Date.parse(s.criadoEm));
    expect(datas).toEqual([...datas].sort((a, b) => b - a));
    const eu = lista.find((s) => s.id === ID_GESTOR_DEMO);
    expect(eu?.nome).toBe(sessao.gestor.nome);
    expect(eu?.papel).toBe("ADMINISTRADOR");
    // `eu` marks only the demo manager's own row, like the backend.
    expect(lista.filter((s) => s.eu).map((s) => s.id)).toEqual([ID_GESTOR_DEMO]);
  });

  it("devolve copias: mudar o resultado nao muda o estado", async () => {
    const { adm } = await preparar();
    const lista = valor(await adm.listar());
    const primeira = lista[0];
    if (primeira === undefined) throw new Error("lista vazia");
    (primeira as { nome: string }).nome = "ADULTERADO";
    expect(valor(await adm.listar()).some((s) => s.nome === "ADULTERADO")).toBe(false);
  });

  it("sem sessao viva nada e devolvido nem escrito", async () => {
    const { painel, sessao } = await preparar();
    valor(await painel.autenticacao.encerrar(sessao.token));
    const adm = painel.administracaoPara(sessao.token);
    expect(tipo(await adm.listar())).toBe("naoAutenticado");
    expect(tipo(await adm.convidar({ email: "a@b.co", papel: "SERVIDOR_PUBLICO" }))).toBe("naoAutenticado");
    expect(tipo(await adm.reenviarConvite(3))).toBe("naoAutenticado");
    expect(tipo(await adm.cancelarConvite(3))).toBe("naoAutenticado");
    expect(tipo(await adm.gerarRedefinicao(2))).toBe("naoAutenticado");
    expect(tipo(await adm.desativar(2))).toBe("naoAutenticado");
    expect(tipo(await painel.administracaoPara("token-falso").listar())).toBe("naoAutenticado");
  });

  it("convida um e-mail novo: minusculo, nome pela parte local, pendente, com link para copiar", async () => {
    const { adm } = await preparar();
    const r = valor(await adm.convidar({ email: "Fulana.Tal@Exemplo.test", papel: "ADMINISTRADOR" }));
    expect(r.novo).toBe(true);
    // The demo never sends an e-mail: the link always comes back, with a fake token.
    expect(r.emailEnviado).toBe(false);
    expect(r.link).toMatch(/^\/convite#[A-Za-z0-9_-]{43}$/);
    expect(Date.parse(r.expiraEm) - AGORA.getTime()).toBe(24 * 60 * 60 * 1000);
    expect(r.servidor.convite).toEqual({ expiraEm: r.expiraEm, valido: true });
    expect(r.servidor).toMatchObject({
      email: "fulana.tal@exemplo.test",
      nome: "fulana.tal",
      papel: "ADMINISTRADOR",
      ativo: true,
      vinculado: false,
    });
    expect(r.servidor.ultimoLoginEm).toBeUndefined();
    expect(valor(await adm.listar())[0]?.email).toBe("fulana.tal@exemplo.test");
  });

  it("e-mail que ja aceitou e esta ativo e conflito, em qualquer papel e caixa", async () => {
    const { adm } = await preparar();
    expect(tipo(await adm.convidar({ email: "SERVIDOR.FICTICIO@exemplo.test", papel: "SERVIDOR_PUBLICO" }))).toBe("conflito");
    expect(tipo(await adm.convidar({ email: "servidor.ficticio@exemplo.test", papel: "ADMINISTRADOR" }))).toBe("conflito");
  });

  it("convida de novo uma linha desativada: pendente, papel novo, mesmo id", async () => {
    const { adm } = await preparar();
    const antes = valor(await adm.listar()).find((s) => s.email === "antiga.servidora@exemplo.test");
    expect(antes?.ativo).toBe(false);
    const r = valor(await adm.convidar({ email: "antiga.servidora@exemplo.test", papel: "ADMINISTRADOR" }));
    expect(r.novo).toBe(false);
    expect(r.servidor).toMatchObject({ id: antes?.id, ativo: true, vinculado: false, papel: "ADMINISTRADOR" });
  });

  it("reenvia e cancela so o convite de uma linha pendente", async () => {
    const { adm } = await preparar();
    const pendente = valor(await adm.listar()).find((s) => s.id === 3);
    expect(pendente?.convite?.valido).toBe(true);
    expect(valor(await adm.reenviarConvite(3)).link).toBeDefined();
    expect(tipo(await adm.cancelarConvite(3))).toBe("ok");
    expect(valor(await adm.listar()).find((s) => s.id === 3)?.convite).toEqual({ valido: false });
    // an accepted row has no invitation
    expect(tipo(await adm.reenviarConvite(2))).toBe("conflito");
    expect(tipo(await adm.cancelarConvite(2))).toBe("conflito");
    expect(tipo(await adm.reenviarConvite(9999))).toBe("naoEncontrado");
  });

  it("gera link de nova senha so para quem aceitou, nunca para a propria conta", async () => {
    const { adm } = await preparar();
    const r = valor(await adm.gerarRedefinicao(2));
    expect(r.link).toBeDefined();
    expect(r.servidor.id).toBe(2);
    expect(tipo(await adm.gerarRedefinicao(3))).toBe("conflito");
    expect(tipo(await adm.gerarRedefinicao(ID_GESTOR_DEMO))).toBe("conflito");
  });

  it.each([
    ["sem arroba", "semarroba"],
    ["dois arrobas", "a@b@c.co"],
    ["acentuado", "josé@exemplo.test"],
    ["com espaco", "a b@exemplo.test"],
    ["longo demais", `${"a".repeat(160)}@x.co`],
  ])("e-mail %s e requisicaoInvalida (rede de seguranca da regra do backend)", async (_nome, email) => {
    const { adm } = await preparar();
    expect(tipo(await adm.convidar({ email, papel: "SERVIDOR_PUBLICO" }))).toBe("requisicaoInvalida");
  });

  it("desativa um servidor: a linha fica inativa, sem convite, e desativar de novo e sucesso", async () => {
    const { adm } = await preparar();
    valor(await adm.desativar(2));
    expect(valor(await adm.listar()).find((s) => s.id === 2)?.ativo).toBe(false);
    valor(await adm.desativar(3));
    expect(valor(await adm.listar()).find((s) => s.id === 3)?.convite).toBeUndefined();
    expect(tipo(await adm.desativar(2))).toBe("ok");
  });

  it("nao desativa a si mesmo (conflito) e id desconhecido e naoEncontrado", async () => {
    const { adm } = await preparar();
    expect(tipo(await adm.desativar(ID_GESTOR_DEMO))).toBe("conflito");
    expect(tipo(await adm.desativar(9999))).toBe("naoEncontrado");
    expect(valor(await adm.listar()).find((s) => s.id === ID_GESTOR_DEMO)?.ativo).toBe(true);
  });

  it("desativa outro administrador, mas a propria linha segue protegida", async () => {
    const { adm } = await preparar();
    const novo = valor(await adm.convidar({ email: "outra.admin@exemplo.test", papel: "ADMINISTRADOR" })).servidor;
    expect(tipo(await adm.desativar(novo.id))).toBe("ok");
    expect(tipo(await adm.desativar(ID_GESTOR_DEMO))).toBe("conflito");
  });

  it("cada painel demo comeca do zero (estado so em memoria)", async () => {
    const a = await preparar();
    valor(await a.adm.desativar(2));
    const b = await preparar();
    expect(valor(await b.adm.listar()).find((s) => s.id === 2)?.ativo).toBe(true);
  });
});
