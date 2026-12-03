import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { DemandaDoMapa } from "./tipos";

const mocks = vi.hoisted(() => ({
  fotosDaDemanda: vi.fn(),
}));

vi.mock("./actions", () => ({ fotosDaDemanda: mocks.fotosDaDemanda }));

// Leaflet does not run in jsdom: a stand-in lists the markers it gets as buttons and reports
// every demanda as visible.
vi.mock("./MapaLeaflet", () => ({
  MapaLeaflet: ({
    demandas,
    aoSelecionar,
    aoMudarArea,
  }: {
    demandas: readonly DemandaDoMapa[];
    aoSelecionar: (id: number) => void;
    aoMudarArea: (ids: ReadonlySet<number>) => void;
  }) => {
    useEffect(() => {
      aoMudarArea(new Set(demandas.map((d) => d.id)));
    }, [demandas, aoMudarArea]);
    return (
      <ul aria-label="marcadores">
        {demandas.map((d) => (
          <li key={d.id}>
            <button type="button" onClick={() => aoSelecionar(d.id)}>
              {`marcador ${d.id}`}
            </button>
          </li>
        ))}
      </ul>
    );
  },
}));

const { PainelDoMapa } = await import("./PainelDoMapa");

function demanda(id: number, extra: Partial<DemandaDoMapa> = {}): DemandaDoMapa {
  return {
    id,
    categoria: { id: 1, codigo: "BURACO", nome: "Buraco" },
    status: "ABERTA",
    relatos: 3,
    posicaoFila: id,
    latitude: -30,
    longitude: -51,
    dias: 5,
    ...extra,
  };
}

const DEMANDAS = [
  demanda(1, { relatos: 7, dias: 34 }),
  demanda(2, { categoria: { id: 2, codigo: "ESGOTO", nome: "Esgoto" }, status: "EM_ANDAMENTO", numeroProtocolo: "DMAE 1" }),
  demanda(3),
];

function marcadores(): string[] {
  return within(screen.getByRole("list", { name: "marcadores" }))
    .queryAllByRole("button")
    .map((b) => b.textContent ?? "");
}

beforeEach(() => {
  mocks.fotosDaDemanda.mockReset();
  mocks.fotosDaDemanda.mockResolvedValue({ ok: true, valor: { ids: ["9"], mais: 4 } });
});

describe("PainelDoMapa", () => {
  it("shows the total, a chip per category with its count and the visible-area counts", () => {
    render(<PainelDoMapa demandas={DEMANDAS} truncado={false} tiles={{ tipo: "osm" }} />);

    expect(screen.getByRole("heading", { level: 1, name: "Mapa de demandas" })).toBeTruthy();
    expect(screen.getByText(/3 demandas não encerradas/)).toBeTruthy();
    const chips = within(screen.getByRole("group", { name: "Filtrar por categoria" })).getAllByRole("button");
    expect(chips.map((c) => c.textContent)).toEqual(["Todas", "Buraco2", "Esgoto1"]);
    const area = screen.getByRole("region", { name: "Nesta área do mapa" });
    expect(area.textContent).toContain("3 demandas");
    // No address search without a MapTiler key.
    expect(screen.queryByRole("search")).toBeNull();
  });

  it("filters the markers by category and by status", async () => {
    const user = userEvent.setup();
    render(<PainelDoMapa demandas={DEMANDAS} truncado={false} tiles={{ tipo: "osm" }} />);

    await user.click(screen.getByRole("button", { name: /^Esgoto/ }));
    expect(marcadores()).toEqual(["marcador 2"]);
    expect(screen.getByRole("button", { name: /^Esgoto/ }).getAttribute("aria-pressed")).toBe("true");

    await user.click(screen.getByRole("button", { name: "Todas" }));
    await user.selectOptions(screen.getByRole("combobox", { name: "Situação" }), "ABERTA");
    expect(marcadores()).toEqual(["marcador 1", "marcador 3"]);
  });

  it("opens the selected demanda in the side panel with its links and photos", async () => {
    const user = userEvent.setup();
    render(<PainelDoMapa demandas={DEMANDAS} truncado={false} tiles={{ tipo: "osm" }} />);

    await user.click(screen.getByRole("button", { name: "marcador 1" }));

    const painel = screen.getByRole("region", { name: "Demanda 1 selecionada" });
    expect(painel.textContent).toContain("relatos independentes");
    expect(painel.textContent).toContain("34 dias");
    expect(painel.textContent).toContain("Não informado");
    expect(painel.textContent).toContain("1º");
    expect(within(painel).getByRole("link", { name: "Abrir demanda" }).getAttribute("href")).toBe("/demandas/1");
    expect(within(painel).getByRole("link", { name: "Alterar situação" }).getAttribute("href")).toBe(
      "/demandas/1?acao=situacao",
    );
    expect(mocks.fotosDaDemanda).toHaveBeenCalledWith(1);
    const foto = await within(painel).findByRole("img");
    expect(foto.getAttribute("src")).toBe("/api/fotos/9");
    expect(painel.textContent).toContain("+4");

    await user.click(within(painel).getByRole("button", { name: "Fechar" }));
    expect(screen.queryByRole("region", { name: "Demanda 1 selecionada" })).toBeNull();
  });

  it("says when the map does not show every demanda", () => {
    render(<PainelDoMapa demandas={DEMANDAS} truncado tiles={{ tipo: "osm" }} />);

    expect(screen.getByRole("status").textContent).toContain("Há mais demandas do que o mapa mostra");
  });

  it("offers the address search only with a MapTiler key", () => {
    render(<PainelDoMapa demandas={DEMANDAS} truncado={false} tiles={{ tipo: "maptiler", chave: "k" }} />);

    expect(screen.getByRole("searchbox", { name: "Ir para endereço ou bairro" })).toBeTruthy();
  });
});
