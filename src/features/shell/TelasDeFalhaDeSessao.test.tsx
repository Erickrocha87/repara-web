import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SEGUNDOS_ENTRE_TENTATIVAS } from "./RecarregarPagina";
import {
  MSG_ACESSO_NEGADO,
  MSG_SESSAO_INDISPONIVEL,
  MSG_SO_ADMINISTRADORES,
  TelaAcessoNegado,
  TelaSessaoIndisponivel,
  TelaSoAdministradores,
} from "./TelasDeFalhaDeSessao";

vi.mock("@/features/entrar/actions", () => ({ sair: vi.fn() }));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("TelaAcessoNegado", () => {
  it("tela inteira com a marca, o motivo e Sair do painel como saida, sem repetir", () => {
    render(<TelaAcessoNegado />);
    const alerta = screen.getByRole("alert");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(MSG_ACESSO_NEGADO);
    expect(alerta.textContent).toContain("e-mail em que recebeu o convite");
    expect(screen.getByRole("button", { name: "Sair do painel" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Tentar/ })).toBeNull();
    expect(document.body.textContent).toContain("Painel da prefeitura");
  });
});

describe("TelaSoAdministradores", () => {
  it("dentro do painel, com o caminho de volta para a fila", () => {
    render(<TelaSoAdministradores />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(MSG_SO_ADMINISTRADORES);
    expect(screen.getByRole("link", { name: "Voltar para a fila" }).getAttribute("href")).toBe("/demandas");
  });
});

describe("TelaSessaoIndisponivel", () => {
  it("explica que a sessao continua, tenta sozinha depois da contagem e Tentar agora recarrega ja", () => {
    vi.useFakeTimers();
    const recarregar = vi.fn();
    vi.stubGlobal("location", { ...window.location, reload: recarregar });
    render(<TelaSessaoIndisponivel />);

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(MSG_SESSAO_INDISPONIVEL);
    expect(screen.getByRole("alert").textContent).toContain("Sua sessão continua guardada");
    expect(screen.getByRole("button", { name: "Sair do painel" })).toBeTruthy();
    // The ticking number is hidden from screen readers; one fixed sentence instead.
    expect(document.body.textContent).toContain(`a cada ${SEGUNDOS_ENTRE_TENTATIVAS} segundos`);

    fireEvent.click(screen.getByRole("button", { name: "Tentar agora" }));
    expect(recarregar).toHaveBeenCalledTimes(1);

    for (let i = 0; i < SEGUNDOS_ENTRE_TENTATIVAS; i++) {
      act(() => {
        vi.advanceTimersByTime(1000);
      });
    }
    expect(recarregar).toHaveBeenCalledTimes(2);
  });
});
