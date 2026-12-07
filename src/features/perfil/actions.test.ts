// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

import { falhou, ok, type Resultado } from "@/server/api/falhas";
import type { SessaoPainel } from "@/server/session/dal";

import { enviarFoto, removerFoto, salvarNome } from "./actions";
import {
  ESTADO_PERFIL_INICIAL,
  MSG_FOTO_INVALIDA,
  MSG_FOTO_SALVA,
  MSG_NOME_INVALIDO,
  MSG_NOME_SALVO,
  erroDeNome,
} from "./estado";

class Redirecionou extends Error {
  constructor(readonly destino: string) {
    super(destino);
  }
}

const mocks = vi.hoisted(() => ({
  atualizarNome: vi.fn(),
  trocarFoto: vi.fn(),
  removerFoto: vi.fn(),
  revalidatePath: vi.fn(),
  semSessao: { valor: false },
}));

vi.mock("next/navigation", () => ({
  redirect: (destino: string): never => {
    throw new Redirecionou(destino);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/server/session/dal", () => ({
  executarComSessao: (fn: (sessao: SessaoPainel) => Promise<Resultado<unknown>>) =>
    mocks.semSessao.valor
      ? Promise.resolve(falhou({ tipo: "naoAutenticado" }))
      : fn({
          perfil: () => ({
            atualizarNome: mocks.atualizarNome,
            trocarFoto: mocks.trocarFoto,
            removerFoto: mocks.removerFoto,
          }),
        } as unknown as SessaoPainel),
}));

const PERFIL = { nome: "Maria Souza", email: "m@exemplo.test", papel: "SERVIDOR_PUBLICO" };

beforeEach(() => {
  mocks.semSessao.valor = false;
  mocks.atualizarNome.mockReset().mockResolvedValue(ok(PERFIL));
  mocks.trocarFoto.mockReset().mockResolvedValue(ok(PERFIL));
  mocks.removerFoto.mockReset().mockResolvedValue(ok(PERFIL));
  mocks.revalidatePath.mockReset();
});

function form(campos: Record<string, string | Blob>): FormData {
  const dados = new FormData();
  for (const [k, v] of Object.entries(campos)) dados.set(k, v);
  return dados;
}

describe("erroDeNome", () => {
  it("aceita nomes com acentos, apostrofo e hifen; recusa curto, longo e simbolos", () => {
    expect(erroDeNome("Zé")).toBeUndefined();
    expect(erroDeNome("João D'Ávila-Souza")).toBeUndefined();
    for (const ruim of ["", "A", "x".repeat(121), "<b>Ana</b>", "ana@exemplo", "Ana\u0000"]) {
      expect(erroDeNome(ruim)).toBe(MSG_NOME_INVALIDO);
    }
  });
});

describe("salvarNome", () => {
  it("normaliza os espacos, salva e atualiza o painel inteiro (o nome do topo)", async () => {
    const estado = await salvarNome(ESTADO_PERFIL_INICIAL, form({ nome: "  Maria   Souza " }));
    expect(mocks.atualizarNome).toHaveBeenCalledWith("Maria Souza");
    expect(estado).toEqual({ tipo: "sucesso", mensagem: MSG_NOME_SALVO, numero: 1 });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("nome invalido nao chama o backend", async () => {
    expect(await salvarNome(ESTADO_PERFIL_INICIAL, form({ nome: "A" }))).toMatchObject({
      tipo: "erro",
      campo: "nome",
      mensagem: MSG_NOME_INVALIDO,
    });
    expect(mocks.atualizarNome).not.toHaveBeenCalled();
  });

  it("sem sessao vai para o login", async () => {
    mocks.semSessao.valor = true;
    await expect(salvarNome(ESTADO_PERFIL_INICIAL, form({ nome: "Maria" }))).rejects.toThrow("/entrar?expirou=1");
  });
});

describe("enviarFoto e removerFoto", () => {
  it("envia o arquivo escolhido", async () => {
    const foto = new File([new Uint8Array([0xff, 0xd8, 0xff])], "eu.jpg", { type: "image/jpeg" });
    expect(await enviarFoto(ESTADO_PERFIL_INICIAL, form({ foto }))).toMatchObject({
      tipo: "sucesso",
      mensagem: MSG_FOTO_SALVA,
    });
    expect(mocks.trocarFoto).toHaveBeenCalledTimes(1);
  });

  it("tipo errado ou sem arquivo nao chama o backend; recusa do backend vira texto nosso", async () => {
    const gif = new File(["x"], "a.gif", { type: "image/gif" });
    expect(await enviarFoto(ESTADO_PERFIL_INICIAL, form({ foto: gif }))).toMatchObject({ mensagem: MSG_FOTO_INVALIDA });
    expect(await enviarFoto(ESTADO_PERFIL_INICIAL, form({}))).toMatchObject({ tipo: "erro", campo: "foto" });
    expect(mocks.trocarFoto).not.toHaveBeenCalled();

    mocks.trocarFoto.mockResolvedValue(falhou({ tipo: "requisicaoInvalida", campos: [] }));
    const jpg = new File([new Uint8Array([0xff, 0xd8, 0xff])], "eu.jpg", { type: "image/jpeg" });
    expect(await enviarFoto(ESTADO_PERFIL_INICIAL, form({ foto: jpg }))).toMatchObject({ mensagem: MSG_FOTO_INVALIDA });
  });

  it("remover a foto atualiza o painel", async () => {
    expect(await removerFoto(ESTADO_PERFIL_INICIAL)).toMatchObject({ tipo: "sucesso" });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/", "layout");
  });
});
