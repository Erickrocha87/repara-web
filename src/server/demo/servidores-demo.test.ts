// @vitest-environment node
import { describe, expect, it } from "vitest";

import type { Resultado } from "@/server/api/falhas";
import { ID_TOKEN_DEMO } from "@/server/painel/dominio";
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
  const inicio = valor(await painel.autenticacao.iniciar());
  const sessao = valor(await painel.autenticacao.entrar({ idToken: ID_TOKEN_DEMO, vinculo: inicio.vinculo }));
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
    expect(tipo(await adm.autorizar({ email: "a@b.co", papel: "SERVIDOR_PUBLICO" }))).toBe("naoAutenticado");
    expect(tipo(await adm.desativar(2))).toBe("naoAutenticado");
    expect(tipo(await painel.administracaoPara("token-falso").listar())).toBe("naoAutenticado");
  });

  it("autoriza um e-mail novo: minusculo, nome pela parte local, ainda nao vinculado", async () => {
    const { adm } = await preparar();
    const r = valor(await adm.autorizar({ email: "Fulana.Tal@Exemplo.test", papel: "ADMINISTRADOR" }));
    expect(r.reativado).toBe(false);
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

  it("e-mail ja ativo e conflito, em qualquer papel e caixa", async () => {
    const { adm } = await preparar();
    expect(tipo(await adm.autorizar({ email: "SERVIDOR.FICTICIO@exemplo.test", papel: "SERVIDOR_PUBLICO" }))).toBe("conflito");
    expect(tipo(await adm.autorizar({ email: "servidor.ficticio@exemplo.test", papel: "ADMINISTRADOR" }))).toBe("conflito");
  });

  it("reativa uma linha desativada: papel novo, vinculo limpo, mesmo id", async () => {
    const { adm } = await preparar();
    const antes = valor(await adm.listar()).find((s) => s.email === "antiga.servidora@exemplo.test");
    expect(antes?.ativo).toBe(false);
    const r = valor(await adm.autorizar({ email: "antiga.servidora@exemplo.test", papel: "ADMINISTRADOR" }));
    expect(r.reativado).toBe(true);
    expect(r.servidor).toMatchObject({ id: antes?.id, ativo: true, vinculado: false, papel: "ADMINISTRADOR" });
  });

  it.each([
    ["sem arroba", "semarroba"],
    ["dois arrobas", "a@b@c.co"],
    ["acentuado", "josé@exemplo.test"],
    ["com espaco", "a b@exemplo.test"],
    ["longo demais", `${"a".repeat(160)}@x.co`],
  ])("e-mail %s e requisicaoInvalida (rede de seguranca da regra do backend)", async (_nome, email) => {
    const { adm } = await preparar();
    expect(tipo(await adm.autorizar({ email, papel: "SERVIDOR_PUBLICO" }))).toBe("requisicaoInvalida");
  });

  it("desativa um servidor: a linha fica inativa e desativar de novo e sucesso", async () => {
    const { adm } = await preparar();
    valor(await adm.desativar(2));
    expect(valor(await adm.listar()).find((s) => s.id === 2)?.ativo).toBe(false);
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
    const novo = valor(await adm.autorizar({ email: "outra.admin@exemplo.test", papel: "ADMINISTRADOR" })).servidor;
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
