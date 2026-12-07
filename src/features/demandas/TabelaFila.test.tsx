import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { DemandaResumo } from "@/server/painel/dominio";

import { TabelaFila } from "./TabelaFila";

const AGORA = new Date("2026-11-22T15:00:00Z");

function demanda(id: number, extra: Partial<DemandaResumo> = {}): DemandaResumo {
  return {
    id,
    categoria: { id: 1, codigo: "BURACO", nome: "Buraco" },
    status: "ABERTA",
    relatos: 4,
    criadoEm: "2026-11-20T15:00:00Z",
    ...extra,
  };
}

function celulas(linha: number): HTMLElement[] {
  return within(screen.getAllByRole("row")[linha]!).getAllByRole("cell");
}

describe("TabelaFila", () => {
  it("has column headers with scope and the columns of AC-14", () => {
    render(<TabelaFila itens={[demanda(1)]} inicio={0} agora={AGORA} />);

    const cabecalhos = screen.getAllByRole("columnheader");
    expect(cabecalhos.map((c) => c.getAttribute("scope"))).toEqual(Array(8).fill("col"));
    expect(cabecalhos.slice(0, 7).map((c) => c.textContent)).toEqual([
      "#",
      "Problema",
      "Local",
      "Relatos",
      "Em aberto",
      "Situação",
      "Protocolo oficial",
    ]);
  });

  it("keeps the order given and numbers rows from the page offset", () => {
    render(<TabelaFila itens={[demanda(30), demanda(10), demanda(20)]} inicio={50} agora={AGORA} />);

    expect([1, 2, 3].map((i) => celulas(i)[0]!.textContent)).toEqual(["51", "52", "53"]);
    expect(
      screen.getAllByRole("link", { name: /^Abrir demanda \d+$/ }).map((l) => l.getAttribute("aria-label")),
    ).toEqual(["Abrir demanda 30", "Abrir demanda 10", "Abrir demanda 20"]);
  });

  it("shows 'Posição' with ordinals when the rank is the page offset (C6)", () => {
    render(<TabelaFila itens={[demanda(30), demanda(10)]} inicio={50} agora={AGORA} posicaoOrdinal />);

    expect(screen.getAllByRole("columnheader")[0]!.textContent).toBe("Posição");
    expect([1, 2].map((i) => celulas(i)[0]!.textContent)).toEqual(["51º", "52º"]);
  });

  it("keeps '#' and plain numbers by default", () => {
    render(<TabelaFila itens={[demanda(30)]} inicio={0} agora={AGORA} />);

    expect(screen.getAllByRole("columnheader")[0]!.textContent).toBe("#");
    expect(celulas(1)[0]!.textContent).toBe("1");
  });

  it("makes the whole row the click target through a stretched link on the Problema cell", () => {
    render(<TabelaFila itens={[demanda(42)]} inicio={0} agora={AGORA} />);

    const link = screen.getByRole("link", { name: "Abrir demanda 42: Buraco" });
    expect(link.className).toContain("after:absolute");
    expect(link.className).toContain("after:inset-0");
    expect(link.closest("tr")?.className).toContain("relative");
  });

  it("links the categoria cell and the chevron to /demandas/{id}", () => {
    render(<TabelaFila itens={[demanda(42)]} inicio={0} agora={AGORA} />);

    const [, problema, , , , , , acao] = celulas(1);
    expect(within(problema!).getByRole("link").getAttribute("href")).toBe("/demandas/42");
    expect(within(problema!).getByRole("link").textContent).toBe("Buraco");
    // accessible name says what the link does and still contains the visible text
    expect(within(problema!).getByRole("link", { name: "Abrir demanda 42: Buraco" })).toBeTruthy();
    expect(within(acao!).getByRole("link", { name: "Abrir demanda 42" }).getAttribute("href")).toBe(
      "/demandas/42",
    );
  });

  it("shows address and bairro, or 'Endereço indisponível'", () => {
    render(
      <TabelaFila
        itens={[demanda(1, { endereco: "Rua A, 10", bairro: "Centro" }), demanda(2)]}
        inicio={0}
        agora={AGORA}
      />,
    );

    expect(celulas(1)[2]!.textContent).toBe("Rua A, 10Centro");
    expect(celulas(2)[2]!.textContent).toBe("Endereço indisponível");
  });

  it("shows relatos, the status pill with text and the protocol or 'Não informado'", () => {
    render(
      <TabelaFila
        itens={[demanda(1, { status: "EM_ANDAMENTO", numeroProtocolo: "2026/123" }), demanda(2)]}
        inicio={0}
        agora={AGORA}
      />,
    );

    expect(celulas(1)[3]!.textContent).toBe("4");
    expect(celulas(1)[5]!.textContent).toBe("Em andamento");
    expect(celulas(1)[6]!.textContent).toBe("2026/123");
    expect(celulas(2)[6]!.textContent).toBe("Não informado");
  });

  it.each([
    ["2026-11-22T10:00:00Z", "Hoje"],
    ["2026-11-21T10:00:00Z", "1 dia"],
    ["2026-11-12T10:00:00Z", "10 dias"],
  ])("'Em aberto' for %s is %s, without the warning", (criadoEm, esperado) => {
    const { container } = render(<TabelaFila itens={[demanda(1, { criadoEm })]} inicio={0} agora={AGORA} />);

    expect(celulas(1)[4]!.textContent).toBe(esperado);
    expect(container.querySelector("[class*='text-warn']")).toBeNull();
  });

  it("marks 30 days or more with the clock icon and the warn weight, text included", () => {
    render(<TabelaFila itens={[demanda(1, { criadoEm: "2026-10-23T15:00:00Z" })]} inicio={0} agora={AGORA} />);

    const celula = celulas(1)[4]!;
    expect(celula.textContent).toBe("30 dias");
    expect(celula.querySelector("svg")).not.toBeNull();
    expect(celula.querySelector("span")?.className).toContain("font-bold");
    expect(celula.querySelector("span")?.className).toContain("text-warn");
  });

  it("does not warn on 29 days", () => {
    render(<TabelaFila itens={[demanda(1, { criadoEm: "2026-10-24T15:00:00Z" })]} inicio={0} agora={AGORA} />);

    expect(celulas(1)[4]!.textContent).toBe("29 dias");
    expect(celulas(1)[4]!.querySelector("svg")).toBeNull();
  });

  it("counts a closed demanda up to its closing date, without the warning", () => {
    render(
      <TabelaFila
        itens={[
          demanda(1, {
            status: "RESOLVIDA",
            criadoEm: "2026-09-01T15:00:00Z",
            encerradoEm: "2026-09-04T15:00:00Z",
          }),
        ]}
        inicio={0}
        agora={AGORA}
      />,
    );

    expect(celulas(1)[4]!.textContent).toBe("3 dias");
    expect(celulas(1)[4]!.querySelector("svg")).toBeNull();
  });

  it("shows a dash for an unreadable date instead of crashing", () => {
    render(<TabelaFila itens={[demanda(1, { criadoEm: "???" })]} inicio={0} agora={AGORA} />);

    const celula = celulas(1)[4]!;
    expect(celula.querySelector("[aria-hidden=true]")?.textContent).toBe("—");
    // announced as text (a bare aria-label on a span is not reliable)
    expect(celula.querySelector(".sr-only")?.textContent).toBe("Indisponível");
    expect(celula.querySelector("[aria-label]")).toBeNull();
  });

  it("renders text from the backend as text, not markup", () => {
    const { container } = render(
      <TabelaFila
        itens={[demanda(1, { endereco: "<img src=x onerror=alert(1)>", numeroProtocolo: "<b>x</b>" })]}
        inicio={0}
        agora={AGORA}
      />,
    );

    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("b")).toBeNull();
    expect(celulas(1)[2]!.textContent).toBe("<img src=x onerror=alert(1)>");
  });
});
