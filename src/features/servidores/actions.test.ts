// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

import { falhou, MENSAGEM_RESULTADO_INCERTO, ok, type Resultado } from "@/server/api/falhas";
import type { Servidor } from "@/server/painel/dominio";
import type { SessaoPainel } from "@/server/session/dal";

import { agirSobreServidor, convidarServidor } from "./actions";
import {
  ESTADO_ACAO_INICIAL,
  ESTADO_AUTORIZACAO_INICIAL,
  MSG_CONVITE_CANCELADO,
  MSG_CONVITE_ENVIADO,
  MSG_CONVITE_PARA_COPIAR,
  MSG_DESATIVADO,
  MSG_ESTADO_MUDOU,
  MSG_EMAIL_INVALIDO,
  MSG_EMAIL_VAZIO,
  MSG_JA_AUTORIZADO,
  MSG_NAO_ENCONTRADO,
  MSG_NAO_PODE_DESATIVAR,
  MSG_PAPEL_INVALIDO,
  MSG_REDEFINICAO_ENVIADA,
  MSG_REDEFINICAO_PARA_COPIAR,
  MSG_REVISE,
} from "./estado";

class Redirecionou extends Error {
  constructor(readonly destino: string) {
    super(`redirect:${destino}`);
  }
}

const mocks = vi.hoisted(() => ({
  executarComoAdministrador: vi.fn(),
  listar: vi.fn(),
  convidar: vi.fn(),
  reenviarConvite: vi.fn(),
  cancelarConvite: vi.fn(),
  gerarRedefinicao: vi.fn(),
  desativar: vi.fn(),
  administracaoPara: vi.fn(),
  revalidatePath: vi.fn(),
  papel: { atual: "ADMINISTRADOR" as "ADMINISTRADOR" | "SERVIDOR_PUBLICO" },
}));

vi.mock("next/navigation", () => ({
  redirect: (destino: string): never => {
    throw new Redirecionou(destino);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/server/session/dal", () => ({
  executarComoAdministrador: mocks.executarComoAdministrador,
}));

const NOME_DO_GESTOR = "Gestora Fictícia";

function servidor(id: number, extra: Partial<Servidor> = {}): Servidor {
  return {
    id,
    nome: `Pessoa ${id}`,
    email: `pessoa${id}@exemplo.test`,
    papel: "SERVIDOR_PUBLICO",
    ativo: true,
    vinculado: true,
    eu: false,
    criadoEm: "2026-11-01T10:00:00Z",
    ...extra,
  };
}

const EU = servidor(1, { nome: NOME_DO_GESTOR, papel: "ADMINISTRADOR", eu: true });
const OUTRA_ADMIN = servidor(2, { papel: "ADMINISTRADOR" });
const COMUM = servidor(3);
const EXPIRA = "2026-12-05T12:00:00Z";
const PENDENTE = servidor(4, { vinculado: false, convite: { expiraEm: EXPIRA, valido: true } });
const DESATIVADA = servidor(5, { ativo: false, papel: "ADMINISTRADOR" });
const LINK = `/convite#${"x".repeat(43)}`;
const COM_LINK = { servidor: PENDENTE, emailEnviado: false, link: LINK, expiraEm: EXPIRA };
const SEM_LINK = { servidor: PENDENTE, emailEnviado: true, expiraEm: EXPIRA };

beforeEach(() => {
  mocks.listar.mockReset().mockResolvedValue(ok([EU, OUTRA_ADMIN, COMUM, PENDENTE, DESATIVADA]));
  mocks.convidar.mockReset().mockResolvedValue(ok({ ...SEM_LINK, novo: true }));
  mocks.reenviarConvite.mockReset().mockResolvedValue(ok(COM_LINK));
  mocks.cancelarConvite.mockReset().mockResolvedValue(ok(undefined));
  mocks.gerarRedefinicao.mockReset().mockResolvedValue(ok({ ...SEM_LINK, servidor: COMUM }));
  mocks.desativar.mockReset().mockResolvedValue(ok(undefined));
  mocks.revalidatePath.mockReset();
  mocks.administracaoPara.mockReset().mockReturnValue({
    listar: mocks.listar,
    convidar: mocks.convidar,
    reenviarConvite: mocks.reenviarConvite,
    cancelarConvite: mocks.cancelarConvite,
    gerarRedefinicao: mocks.gerarRedefinicao,
    desativar: mocks.desativar,
  });
  mocks.papel.atual = "ADMINISTRADOR";
  // Same contract as the DAL: a non-administrator never reaches `fn`.
  mocks.executarComoAdministrador.mockReset().mockImplementation(
    (fn: (sessao: SessaoPainel) => Promise<Resultado<unknown>>) =>
      mocks.papel.atual !== "ADMINISTRADOR"
        ? Promise.resolve(falhou({ tipo: "acessoNegado" }))
        : fn({
            gestor: { nome: NOME_DO_GESTOR, papel: "ADMINISTRADOR" },
            modo: "demo",
            repositorio: {},
            administracao: mocks.administracaoPara,
          } as unknown as SessaoPainel),
  );
});

function formulario(campos: Record<string, string>): FormData {
  const dados = new FormData();
  for (const [chave, valor] of Object.entries(campos)) dados.set(chave, valor);
  return dados;
}

const autorizar = (campos: Record<string, string>) =>
  convidarServidor(ESTADO_AUTORIZACAO_INICIAL, formulario(campos));
const agir = (campos: Record<string, string>) => agirSobreServidor(ESTADO_ACAO_INICIAL, formulario(campos));
const desativar = (campos: Record<string, string>) => agir({ acao: "desativar", ...campos });

async function destinoDoRedirect(promessa: Promise<unknown>): Promise<string | undefined> {
  try {
    await promessa;
  } catch (erro) {
    if (erro instanceof Redirecionou) return erro.destino;
    throw erro;
  }
  return undefined;
}

const VALIDO = { email: "nova.pessoa@exemplo.test", papel: "SERVIDOR_PUBLICO" };

describe("convidarServidor", () => {
  it("convida, diz que o e-mail saiu e atualiza a lista", async () => {
    const estado = await autorizar(VALIDO);

    expect(mocks.convidar).toHaveBeenCalledTimes(1);
    expect(mocks.convidar).toHaveBeenCalledWith({
      email: "nova.pessoa@exemplo.test",
      papel: "SERVIDOR_PUBLICO",
    });
    expect(estado).toEqual({ tipo: "sucesso", mensagem: MSG_CONVITE_ENVIADO });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin/servidores");
  });

  it("sem e-mail enviado, devolve o link uma vez, com o nome e o prazo", async () => {
    mocks.convidar.mockResolvedValue(ok({ ...COM_LINK, novo: false }));
    expect(await autorizar(VALIDO)).toEqual({
      tipo: "sucesso",
      mensagem: MSG_CONVITE_PARA_COPIAR,
      link: { link: LINK, expiraEm: EXPIRA, tipo: "convite", nome: PENDENTE.nome },
    });
  });

  it("envia o e-mail aparado e so os campos validados (o resto do formulario e ignorado)", async () => {
    await autorizar({ ...VALIDO, email: "  nova.pessoa@exemplo.test  ", papel: "ADMINISTRADOR", usuarioId: "9", ativo: "false" });

    expect(mocks.convidar).toHaveBeenCalledWith({
      email: "nova.pessoa@exemplo.test",
      papel: "ADMINISTRADOR",
    });
  });

  it("a mensagem de sucesso nao repete o e-mail", async () => {
    mocks.convidar.mockResolvedValue(ok({ ...COM_LINK, novo: true }));
    const estado = await autorizar(VALIDO);
    expect(JSON.stringify(estado)).not.toContain("nova.pessoa");
  });

  it.each([
    ["e-mail vazio", { ...VALIDO, email: "" }, { email: MSG_EMAIL_VAZIO }],
    ["e-mail invalido", { ...VALIDO, email: "josé@exemplo.test" }, { email: MSG_EMAIL_INVALIDO }],
    ["e-mail com 161 caracteres", { ...VALIDO, email: `${"a".repeat(156)}@b.co` }, { email: MSG_EMAIL_INVALIDO }],
    ["papel USUARIO", { ...VALIDO, papel: "USUARIO" }, { papel: MSG_PAPEL_INVALIDO }],
    ["papel em minusculas", { ...VALIDO, papel: "administrador" }, { papel: MSG_PAPEL_INVALIDO }],
    ["papel ausente", { email: VALIDO.email }, { papel: MSG_PAPEL_INVALIDO }],
  ])("%s: erro no campo e o backend nao e chamado", async (_nome, campos, esperado) => {
    const estado = await autorizar(campos);

    expect(estado).toEqual({ tipo: "erro", causa: "campo", mensagem: MSG_REVISE, campos: esperado });
    expect(mocks.convidar).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("servidor comum (ou sem permissao): acessoNegado e o backend nao e chamado", async () => {
    mocks.papel.atual = "SERVIDOR_PUBLICO";

    const estado = await autorizar(VALIDO);

    expect(estado).toEqual({
      tipo: "erro",
      causa: "geral",
      mensagem: "Você não tem permissão para esta ação.",
      campos: {},
    });
    expect(mocks.convidar).not.toHaveBeenCalled();
    expect(mocks.administracaoPara).not.toHaveBeenCalled();
  });

  it("409: e-mail ja autorizado, com mensagem propria, e a lista e atualizada", async () => {
    mocks.convidar.mockResolvedValue(falhou({ tipo: "conflito" }));

    expect(await autorizar(VALIDO)).toEqual({
      tipo: "erro",
      causa: "conflito",
      mensagem: MSG_JA_AUTORIZADO,
      campos: {},
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin/servidores");
  });

  it("400 do backend nomeando o e-mail vira erro no campo com texto nosso", async () => {
    mocks.convidar.mockResolvedValue(falhou({ tipo: "requisicaoInvalida", campos: ["email", "x"] }));

    expect(await autorizar(VALIDO)).toEqual({
      tipo: "erro",
      causa: "campo",
      mensagem: MSG_REVISE,
      campos: { email: MSG_EMAIL_INVALIDO },
    });
  });

  it("400 do backend sem campo conhecido e erro geral", async () => {
    mocks.convidar.mockResolvedValue(falhou({ tipo: "requisicaoInvalida", campos: ["outro"] }));

    expect(await autorizar(VALIDO)).toEqual({
      tipo: "erro",
      causa: "geral",
      mensagem: "Algum dado não foi aceito. Revise e tente novamente.",
      campos: {},
    });
  });

  it("401 manda para /entrar?expirou=1", async () => {
    mocks.convidar.mockResolvedValue(falhou({ tipo: "naoAutenticado" }));
    expect(await destinoDoRedirect(autorizar(VALIDO))).toBe("/entrar?expirou=1");
  });

  it.each([
    [{ tipo: "limiteExcedido", segundos: 12 }, "Muitas tentativas. Aguarde 12 s."],
    [{ tipo: "servicoIndisponivel" }, "Serviço indisponível. Tente em instantes."],
    [{ tipo: "acessoNegado" }, "Você não tem permissão para esta ação."],
  ] as const)("falha %j vira texto nosso", async (falha, mensagem) => {
    mocks.convidar.mockResolvedValue(falhou(falha));

    expect(await autorizar(VALIDO)).toEqual({ tipo: "erro", causa: "geral", mensagem, campos: {} });
    // A known outcome: nothing to refresh (WD7 AC-7).
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
    expect(mocks.convidar).toHaveBeenCalledTimes(1);
  });

  it("um adaptador que lanca nao e engolido", async () => {
    mocks.convidar.mockRejectedValue(new Error("falha do adaptador"));
    await expect(autorizar(VALIDO)).rejects.toThrow("falha do adaptador");
  });
});

describe("desativarServidor", () => {
  it("desativa, relendo a lista antes, e atualiza a tela", async () => {
    const estado = await desativar({ id: "3" });

    expect(mocks.listar).toHaveBeenCalledTimes(1);
    expect(mocks.desativar).toHaveBeenCalledTimes(1);
    expect(mocks.desativar).toHaveBeenCalledWith(3);
    expect(estado).toEqual({ tipo: "sucesso", mensagem: MSG_DESATIVADO });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin/servidores");
  });

  it("desativa outro administrador quando ha mais de um ativo", async () => {
    expect(await desativar({ id: "2" })).toMatchObject({ tipo: "sucesso" });
    expect(mocks.desativar).toHaveBeenCalledWith(2);
  });

  it("ignora campos extras do formulario", async () => {
    await desativar({ id: "3", ativo: "true", papel: "ADMINISTRADOR" });
    expect(mocks.desativar).toHaveBeenCalledWith(3);
  });

  it.each(["", "0", "-1", "1.5", "abc", "3/../1", "03", "1e2", "99999999999999999999"])(
    "id %j invalido: nada e lido nem escrito",
    async (id) => {
      const estado = await desativar({ id });

      expect(estado).toMatchObject({ tipo: "erro", causa: "geral" });
      expect(mocks.listar).not.toHaveBeenCalled();
      expect(mocks.desativar).not.toHaveBeenCalled();
    },
  );

  it("id ausente: nada e lido nem escrito", async () => {
    expect(await desativar({})).toMatchObject({ tipo: "erro" });
    expect(mocks.desativar).not.toHaveBeenCalled();
  });

  it("a propria conta (eu) e recusada antes do backend, mesmo com um id forjado", async () => {
    const estado = await desativar({ id: "1" });

    expect(estado).toEqual({ tipo: "erro", causa: "conflito", mensagem: MSG_NAO_PODE_DESATIVAR });
    expect(mocks.desativar).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin/servidores");
  });

  it("o ultimo administrador ativo e recusado antes do backend", async () => {
    mocks.listar.mockResolvedValue(ok([servidor(1, { nome: "Outra Pessoa", papel: "ADMINISTRADOR" }), COMUM]));

    expect(await desativar({ id: "1" })).toEqual({
      tipo: "erro",
      causa: "conflito",
      mensagem: MSG_NAO_PODE_DESATIVAR,
    });
    expect(mocks.desativar).not.toHaveBeenCalled();
  });

  it("o nome igual ao do gestor nao decide: so o marcador eu bloqueia, e o 409 do backend e a rede de seguranca", async () => {
    // Same name as the signed-in manager, but not marked `eu` (e.g. a backend that omits it).
    mocks.listar.mockResolvedValue(
      ok([servidor(1, { nome: NOME_DO_GESTOR, papel: "ADMINISTRADOR" }), OUTRA_ADMIN]),
    );
    mocks.desativar.mockResolvedValue(falhou({ tipo: "conflito" }));

    expect(await desativar({ id: "1" })).toEqual({
      tipo: "erro",
      causa: "conflito",
      mensagem: MSG_NAO_PODE_DESATIVAR,
    });
    expect(mocks.desativar).toHaveBeenCalledWith(1);
  });

  it("linha ja desativada: segue para o backend (204 idempotente)", async () => {
    expect(await desativar({ id: "5" })).toMatchObject({ tipo: "sucesso" });
    expect(mocks.desativar).toHaveBeenCalledWith(5);
  });

  it("um convite pendente nao se desativa (nao e conta ativa): o caminho e Cancelar convite", async () => {
    expect(await desativar({ id: "4" })).toMatchObject({ tipo: "erro", causa: "conflito" });
    expect(mocks.desativar).not.toHaveBeenCalled();
  });

  it("id que nao esta na lista: naoEncontrado, sem chamar o backend", async () => {
    expect(await desativar({ id: "999" })).toEqual({
      tipo: "erro",
      causa: "naoEncontrado",
      mensagem: MSG_NAO_ENCONTRADO,
    });
    expect(mocks.desativar).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin/servidores");
  });

  it("404 do backend depois da leitura: mesma resposta", async () => {
    mocks.desativar.mockResolvedValue(falhou({ tipo: "naoEncontrado" }));
    expect(await desativar({ id: "3" })).toMatchObject({ causa: "naoEncontrado", mensagem: MSG_NAO_ENCONTRADO });
  });

  it("409 do backend (outro administrador mudou a lista): mensagem de conflito e lista atualizada", async () => {
    mocks.desativar.mockResolvedValue(falhou({ tipo: "conflito" }));

    expect(await desativar({ id: "3" })).toEqual({
      tipo: "erro",
      causa: "conflito",
      mensagem: MSG_NAO_PODE_DESATIVAR,
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin/servidores");
  });

  it("servidor comum (ou sem permissao): acessoNegado, nada e lido nem escrito", async () => {
    mocks.papel.atual = "SERVIDOR_PUBLICO";

    expect(await desativar({ id: "3" })).toEqual({
      tipo: "erro",
      causa: "geral",
      mensagem: "Você não tem permissão para esta ação.",
    });
    expect(mocks.listar).not.toHaveBeenCalled();
    expect(mocks.desativar).not.toHaveBeenCalled();
  });

  it("falha ao reler a lista: erro geral e nada e desativado", async () => {
    mocks.listar.mockResolvedValue(falhou({ tipo: "servicoIndisponivel" }));

    expect(await desativar({ id: "3" })).toEqual({
      tipo: "erro",
      causa: "geral",
      mensagem: "Serviço indisponível. Tente em instantes.",
    });
    expect(mocks.desativar).not.toHaveBeenCalled();
  });

  it("401 (na leitura ou na escrita) manda para /entrar?expirou=1", async () => {
    mocks.listar.mockResolvedValue(falhou({ tipo: "naoAutenticado" }));
    expect(await destinoDoRedirect(desativar({ id: "3" }))).toBe("/entrar?expirou=1");

    mocks.listar.mockResolvedValue(ok([EU, OUTRA_ADMIN, COMUM, PENDENTE, DESATIVADA]));
    mocks.desativar.mockResolvedValue(falhou({ tipo: "naoAutenticado" }));
    expect(await destinoDoRedirect(desativar({ id: "3" }))).toBe("/entrar?expirou=1");
  });

  it("429 com Retry-After vira texto nosso com o tempo", async () => {
    mocks.desativar.mockResolvedValue(falhou({ tipo: "limiteExcedido", segundos: 30 }));

    expect(await desativar({ id: "3" })).toEqual({
      tipo: "erro",
      causa: "geral",
      mensagem: "Muitas tentativas. Aguarde 30 s.",
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
    expect(mocks.desativar).toHaveBeenCalledTimes(1);
  });

  it("503 depois do envio (resultado conhecido): texto nosso, sem atualizar e sem reenviar", async () => {
    mocks.desativar.mockResolvedValue(falhou({ tipo: "servicoIndisponivel" }));

    expect(await desativar({ id: "3" })).toEqual({
      tipo: "erro",
      causa: "geral",
      mensagem: "Serviço indisponível. Tente em instantes.",
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
    expect(mocks.desativar).toHaveBeenCalledTimes(1);
  });

  it("um adaptador que lanca nao e engolido", async () => {
    mocks.desativar.mockRejectedValue(new Error("falha do adaptador"));
    await expect(desativar({ id: "3" })).rejects.toThrow("falha do adaptador");
  });
});

describe("unknown outcome (WD7)", () => {
  const INCERTAS = [
    ["tempoEsgotado", { tipo: "tempoEsgotado" }, "O servidor demorou para responder. Tente novamente."],
    ["semConexao", { tipo: "semConexao" }, "Sem conexão com o servidor. Tente novamente."],
    ["respostaInvalida", { tipo: "respostaInvalida" }, "O servidor enviou uma resposta inesperada. Tente novamente."],
    ["servidor", { tipo: "servidor" }, "Erro no servidor. Tente novamente."],
    ["desconhecida", { tipo: "desconhecida", status: 418 }, "Não foi possível concluir a ação. Tente novamente."],
  ] as const;

  it.each(INCERTAS)("%s after authorizing was sent: refreshes, asks to check, never resends", async (_n, falha) => {
    mocks.convidar.mockResolvedValue(falhou(falha));

    expect(await autorizar(VALIDO)).toEqual({
      tipo: "erro",
      causa: "geral",
      mensagem: MENSAGEM_RESULTADO_INCERTO,
      campos: {},
    });
    expect(mocks.revalidatePath.mock.calls).toEqual([["/admin/servidores"]]);
    expect(mocks.convidar).toHaveBeenCalledTimes(1);
  });

  it.each(INCERTAS)("%s after deactivating was sent: refreshes, asks to check, never resends", async (_n, falha) => {
    mocks.desativar.mockResolvedValue(falhou(falha));

    expect(await desativar({ id: "3" })).toEqual({
      tipo: "erro",
      causa: "geral",
      mensagem: MENSAGEM_RESULTADO_INCERTO,
    });
    expect(mocks.revalidatePath.mock.calls).toEqual([["/admin/servidores"]]);
    expect(mocks.desativar).toHaveBeenCalledTimes(1);
  });

  it.each(INCERTAS)("%s before authorizing was sent (session): the common text, no refresh", async (_n, falha, mensagem) => {
    mocks.executarComoAdministrador.mockResolvedValue(falhou(falha));

    expect(await autorizar(VALIDO)).toEqual({ tipo: "erro", causa: "geral", mensagem, campos: {} });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
    expect(mocks.convidar).not.toHaveBeenCalled();
  });

  it.each(INCERTAS)("%s on the list read before deactivating: the common text, no refresh", async (_n, falha, mensagem) => {
    mocks.listar.mockResolvedValue(falhou(falha));

    expect(await desativar({ id: "3" })).toEqual({ tipo: "erro", causa: "geral", mensagem });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
    expect(mocks.desativar).not.toHaveBeenCalled();
  });
});

describe("agirSobreServidor: convites e nova senha", () => {
  it("reenviar o convite de uma linha pendente devolve o link quando o e-mail nao saiu", async () => {
    expect(await agir({ acao: "reenviar", id: "4" })).toEqual({
      tipo: "sucesso",
      mensagem: MSG_CONVITE_PARA_COPIAR,
      link: { link: LINK, expiraEm: EXPIRA, tipo: "convite", nome: PENDENTE.nome },
    });
    expect(mocks.reenviarConvite).toHaveBeenCalledWith(4);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin/servidores");
  });

  it("cancelar o convite de uma linha pendente", async () => {
    expect(await agir({ acao: "cancelar", id: "4" })).toEqual({
      tipo: "sucesso",
      mensagem: MSG_CONVITE_CANCELADO,
    });
    // Cancelling takes the pending row off: the backend deactivation also cancels its links.
    expect(mocks.desativar).toHaveBeenCalledWith(4);
    expect(mocks.cancelarConvite).not.toHaveBeenCalled();
  });

  it("nova senha para quem aceitou: e-mail enviado ou link para copiar", async () => {
    expect(await agir({ acao: "redefinir", id: "3" })).toEqual({
      tipo: "sucesso",
      mensagem: MSG_REDEFINICAO_ENVIADA,
    });
    mocks.gerarRedefinicao.mockResolvedValue(ok({ ...COM_LINK, servidor: COMUM }));
    expect(await agir({ acao: "redefinir", id: "3" })).toEqual({
      tipo: "sucesso",
      mensagem: MSG_REDEFINICAO_PARA_COPIAR,
      link: { link: LINK, expiraEm: EXPIRA, tipo: "redefinicao", nome: COMUM.nome },
    });
  });

  it("convidar de novo usa o e-mail e o papel da lista, nunca do formulario", async () => {
    await agir({ acao: "reconvidar", id: "5", email: "intruso@exemplo.test", papel: "ADMINISTRADOR" });
    expect(mocks.convidar).toHaveBeenCalledWith({ email: DESATIVADA.email, papel: DESATIVADA.papel });
  });

  it.each([
    ["reenviar para quem ja aceitou", { acao: "reenviar", id: "3" }],
    ["cancelar para quem ja aceitou", { acao: "cancelar", id: "3" }],
    ["nova senha para um convite pendente", { acao: "redefinir", id: "4" }],
    ["nova senha para a propria conta", { acao: "redefinir", id: "1" }],
    ["convidar de novo quem esta ativo", { acao: "reconvidar", id: "3" }],
  ])("%s e recusado antes do backend", async (_nome, campos) => {
    expect(await agir(campos)).toEqual({ tipo: "erro", causa: "conflito", mensagem: MSG_ESTADO_MUDOU });
    for (const chamada of [mocks.reenviarConvite, mocks.cancelarConvite, mocks.gerarRedefinicao, mocks.convidar]) {
      expect(chamada).not.toHaveBeenCalled();
    }
  });

  it("acao desconhecida: nada e lido nem escrito", async () => {
    expect(await agir({ acao: "apagar", id: "3" })).toMatchObject({ tipo: "erro", causa: "geral" });
    expect(mocks.listar).not.toHaveBeenCalled();
  });

  it("409 do backend: a situacao mudou e a lista e atualizada", async () => {
    mocks.reenviarConvite.mockResolvedValue(falhou({ tipo: "conflito" }));
    expect(await agir({ acao: "reenviar", id: "4" })).toEqual({
      tipo: "erro",
      causa: "conflito",
      mensagem: MSG_ESTADO_MUDOU,
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin/servidores");
  });

  it("resultado incerto depois do envio: atualiza e pede para conferir, sem reenviar", async () => {
    mocks.gerarRedefinicao.mockResolvedValue(falhou({ tipo: "tempoEsgotado" }));
    expect(await agir({ acao: "redefinir", id: "3" })).toEqual({
      tipo: "erro",
      causa: "geral",
      mensagem: MENSAGEM_RESULTADO_INCERTO,
    });
    expect(mocks.gerarRedefinicao).toHaveBeenCalledTimes(1);
  });
});
