import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AvisosRevisao, useAnunciarRevisao, type AvisoRevisao } from "./AvisosRevisao";

const mocks = vi.hoisted(() => ({ pathname: { atual: "/revisao/5" } }));

vi.mock("next/navigation", () => ({ usePathname: () => mocks.pathname.atual }));

function Disparador({ aviso }: { aviso: AvisoRevisao }) {
  const anunciar = useAnunciarRevisao();
  return (
    <button type="button" onClick={() => anunciar(aviso)}>
      decidir
    </button>
  );
}

function arvore(aviso: AvisoRevisao) {
  return (
    <AvisosRevisao>
      <Disparador aviso={aviso} />
    </AvisosRevisao>
  );
}

const decidir = () => fireEvent.click(screen.getByRole("button", { name: "decidir" }));

beforeEach(() => {
  mocks.pathname.atual = "/revisao/5";
});

describe("AvisosRevisao", () => {
  it("shows nothing until a decision is announced", () => {
    render(arvore({ mensagem: "x" }));

    expect(screen.queryByRole("group")).toBeNull();
  });

  it("is a focused group named by its message, with the demanda link", async () => {
    render(arvore({ mensagem: "Ocorrência associada à demanda 12.", demandaId: 12 }));

    decidir();

    const grupo = screen.getByRole("group", { name: "Ocorrência associada à demanda 12." });
    expect(grupo.getAttribute("aria-label")).toBeNull();
    expect(within(grupo).getByRole("link", { name: "Ver demanda 12" }).getAttribute("href")).toBe("/demandas/12");
    await waitFor(() => expect(document.activeElement).toBe(grupo));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("stays on the item the screen moves to and is dropped when the user goes to another item", () => {
    const aviso = { mensagem: "Outra pessoa já decidiu esta ocorrência." };
    const { rerender } = render(arvore(aviso));
    decidir();

    // The move the notice announces: 5 -> 6. It is shown there.
    mocks.pathname.atual = "/revisao/6";
    rerender(arvore(aviso));
    expect(screen.getByRole("group", { name: aviso.mensagem })).toBeTruthy();

    // Same item again (a refresh or a re-render): still shown.
    rerender(arvore(aviso));
    expect(screen.getByRole("group", { name: aviso.mensagem })).toBeTruthy();

    // The user navigates to a different item: the stale notice goes away.
    mocks.pathname.atual = "/revisao/7";
    rerender(arvore(aviso));
    expect(screen.queryByRole("group")).toBeNull();
  });

  it("a notice announced on a later item replaces the old one and starts its own life", () => {
    const { rerender } = render(arvore({ mensagem: "Primeiro aviso." }));
    decidir();
    mocks.pathname.atual = "/revisao/6";
    rerender(arvore({ mensagem: "Primeiro aviso." }));
    expect(screen.getByRole("group", { name: "Primeiro aviso." })).toBeTruthy();

    rerender(arvore({ mensagem: "Segundo aviso." }));
    decidir();
    expect(screen.queryByRole("group", { name: "Primeiro aviso." })).toBeNull();
    mocks.pathname.atual = "/revisao/7";
    rerender(arvore({ mensagem: "Segundo aviso." }));

    expect(screen.getByRole("group", { name: "Segundo aviso." })).toBeTruthy();
  });
});
