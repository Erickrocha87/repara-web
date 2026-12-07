import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { falhou, ok } from "@/server/api/falhas";
import type { Servidor } from "@/server/painel/dominio";

import { PaginaServidores } from "./PaginaServidores";

const mocks = vi.hoisted(() => ({
  sessaoOuTela: vi.fn(),
  listar: vi.fn(),
  administracao: vi.fn(),
}));

vi.mock("@/features/shell/sessao-ou-tela", () => ({ sessaoOuTela: mocks.sessaoOuTela }));
vi.mock("@/server/session/dal", () => ({
  ehAdministrador: (gestor: { papel: string }) => gestor.papel === "ADMINISTRADOR",
}));
vi.mock("./actions", () => ({ convidarServidor: vi.fn(), agirSobreServidor: vi.fn() }));

const LINHA: Servidor = {
  id: 3,
  nome: "Maria Silva",
  email: "maria@exemplo.test",
  papel: "SERVIDOR_PUBLICO",
  ativo: true,
  vinculado: true,
  eu: false,
  criadoEm: "2026-11-01T10:00:00Z",
};

function sessao(papel: string) {
  return {
    ok: true,
    sessao: {
      gestor: { nome: "Gestora Fictícia", papel },
      modo: "demo",
      repositorio: {},
      administracao: mocks.administracao,
    },
  };
}

async function renderizar() {
  render(await PaginaServidores());
}

beforeEach(() => {
  mocks.listar.mockReset().mockResolvedValue(ok([LINHA]));
  mocks.administracao.mockReset().mockReturnValue({ listar: mocks.listar });
  mocks.sessaoOuTela.mockReset().mockResolvedValue(sessao("ADMINISTRADOR"));
});

describe("PaginaServidores", () => {
  it("administrador: titulo, formulario e a lista", async () => {
    await renderizar();

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Servidores");
    expect(screen.getByRole("form", { name: "Convidar servidor" })).toBeTruthy();
    expect(screen.getByRole("table", { name: "Servidores com acesso ou convidados" })).toBeTruthy();
    expect(screen.getByRole("rowheader", { name: "Maria Silva" })).toBeTruthy();
    expect(mocks.listar).toHaveBeenCalledTimes(1);
  });

  it("chama o DAL antes de qualquer coisa", async () => {
    await renderizar();
    expect(mocks.sessaoOuTela).toHaveBeenCalledTimes(1);
  });

  it("servidor comum: tela de acesso negado e a lista nunca e pedida", async () => {
    mocks.sessaoOuTela.mockResolvedValue(sessao("SERVIDOR_PUBLICO"));

    await renderizar();

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Esta área é só para administradores");
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByRole("form")).toBeNull();
    expect(mocks.administracao).not.toHaveBeenCalled();
    expect(mocks.listar).not.toHaveBeenCalled();
  });

  it("sem sessao ou com falha de sessao mostra a tela entregue pelo DAL e nao pede a lista", async () => {
    mocks.sessaoOuTela.mockResolvedValue({ ok: false, tela: <p>tela-do-dal</p> });

    await renderizar();

    expect(screen.getByText("tela-do-dal")).toBeTruthy();
    expect(mocks.listar).not.toHaveBeenCalled();
  });

  it("lista vazia: estado vazio e o formulario continua", async () => {
    mocks.listar.mockResolvedValue(ok([]));

    await renderizar();

    expect(screen.getByText("Nenhum servidor convidado.")).toBeTruthy();
    expect(screen.getByRole("form", { name: "Convidar servidor" })).toBeTruthy();
  });

  it("falha ao carregar: erro com texto nosso, sem o texto do servidor e sem lista", async () => {
    mocks.listar.mockResolvedValue(falhou({ tipo: "servicoIndisponivel" }));

    await renderizar();

    const alerta = screen.getByRole("alert");
    expect(alerta.textContent).toContain("Não foi possível carregar os servidores.");
    expect(alerta.textContent).toContain("Serviço indisponível. Tente em instantes.");
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.getByRole("button", { name: "Tentar novamente" })).toBeTruthy();
  });

  it("falha 401: oferece Entrar novamente pela rota que encerra a sessao", async () => {
    mocks.listar.mockResolvedValue(falhou({ tipo: "naoAutenticado" }));

    await renderizar();

    const link = screen.getByRole("link", { name: "Entrar novamente" });
    expect(link.getAttribute("href")).toBe("/sessao/expirada");
  });

  it("403 do backend (deixou de ser administrador): texto de permissao, sem lista", async () => {
    mocks.listar.mockResolvedValue(falhou({ tipo: "acessoNegado" }));

    await renderizar();

    expect(screen.getByRole("alert").textContent).toContain("Você não tem permissão para esta ação.");
    expect(screen.queryByRole("table")).toBeNull();
  });
});
