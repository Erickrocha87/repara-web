import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import LayoutRevisao from "./layout";
import NaoEncontrada from "./not-found";
import PaginaRevisaoDaOcorrencia from "./[ocorrenciaId]/page";
import PaginaRevisao from "./page";

const mocks = vi.hoisted(() => ({ recebido: [] as { params?: unknown }[] }));

// The real component is an async Server Component (tested in its own file).
vi.mock("@/features/revisao/DetalheRevisao", () => ({
  DetalheRevisao: (props: { params?: unknown }) => {
    mocks.recebido.push(props);
    return <h1>Revisão</h1>;
  },
}));
vi.mock("@/features/revisao/CarregandoRevisao", () => ({
  CarregandoRevisao: () => <p role="status">carregando</p>,
}));

describe("paginas de revisao", () => {
  it("/revisao renders the review without an id", () => {
    mocks.recebido.length = 0;

    render(<PaginaRevisao />);

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Revisão");
    expect(mocks.recebido[0]?.params).toBeUndefined();
  });

  it("/revisao/[ocorrenciaId] hands params over as a promise, untouched", () => {
    mocks.recebido.length = 0;
    const params = Promise.resolve({ ocorrenciaId: "5" });

    render(<PaginaRevisaoDaOcorrencia params={params} />);

    expect(mocks.recebido[0]?.params).toBe(params);
  });

  it("the layout renders its children (and no notice before a decision)", () => {
    render(
      <LayoutRevisao>
        <p>filho</p>
      </LayoutRevisao>,
    );

    expect(screen.getByText("filho")).toBeTruthy();
    expect(screen.queryByRole("group", { name: "Aviso" })).toBeNull();
  });

  it("not-found shows the copy and a link back to the queue", () => {
    render(<NaoEncontrada />);

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Ocorrência não encontrada");
    expect(screen.getByRole("link", { name: "Voltar à fila de revisão" }).getAttribute("href")).toBe("/revisao");
  });
});
