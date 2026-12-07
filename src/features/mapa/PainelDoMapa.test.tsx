import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Notificacoes } from "@/ui/Notificacoes";

import type { DemandaDoMapa } from "./tipos";

// Leaflet does not run in jsdom: a stand-in lists the markers it gets as buttons, reports every
// demanda as visible and exposes the highlighted one.
vi.mock("./MapaLeaflet", () => ({
  MapaLeaflet: ({
    demandas,
    destacadaId,
    aoClicarMarcador,
    aoMudarArea,
  }: {
    demandas: readonly DemandaDoMapa[];
    destacadaId: number | undefined;
    aoClicarMarcador: (id: number) => void;
    aoMudarArea: (ids: ReadonlySet<number>) => void;
  }) => {
    useEffect(() => {
      aoMudarArea(new Set(demandas.map((d) => d.id)));
    }, [demandas, aoMudarArea]);
    return (
      <ul aria-label="marcadores" data-destacada={destacadaId ?? ""}>
        {demandas.map((d) => (
          <li key={d.id}>
            <button type="button" onClick={() => aoClicarMarcador(d.id)}>
              {`marcador ${d.id}`}
            </button>
          </li>
        ))}
      </ul>
    );
  },
}));

const { PainelDoMapa } = await import("./PainelDoMapa");

/** The panel with the layout's toaster, as on the page. */
function renderizar(props: { truncado?: boolean } = {}) {
  return render(
    <>
      <PainelDoMapa demandas={DEMANDAS} truncado={props.truncado ?? false} tiles={{ tipo: "osm" }} />
      <Notificacoes />
    </>,
  );
}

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
  demanda(3, { relatos: 4, dias: 0 }),
];

function marcadores(): string[] {
  return within(screen.getByRole("list", { name: "marcadores" }))
    .queryAllByRole("button")
    .map((b) => b.textContent ?? "");
}

function linhas(): HTMLElement[] {
  return within(screen.getByRole("list", { name: "Demandas desta área" })).getAllByRole("listitem");
}

function destacada(): string | null {
  return screen.getByRole("list", { name: "marcadores" }).getAttribute("data-destacada");
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("PainelDoMapa", () => {
  it("shows the total, a chip per category with its count and the visible-area counts", () => {
    renderizar();

    expect(screen.getByRole("heading", { level: 1, name: "Mapa de demandas" })).toBeTruthy();
    expect(screen.getByText(/3 demandas não encerradas/)).toBeTruthy();
    expect(screen.getByText(/O número no marcador é a quantidade de relatos/)).toBeTruthy();
    // No selected-demanda card any more (owner decision 2026-12-04, proposta A).
    expect(screen.queryByText(/demanda selecionada/i)).toBeNull();
    const chips = within(screen.getByRole("group", { name: "Filtrar por categoria" })).getAllByRole("button");
    expect(chips.map((c) => c.textContent)).toEqual(["Todas", "Buraco2", "Esgoto1"]);
    const area = screen.getByRole("region", { name: "Nesta área do mapa" });
    expect(area.textContent).toContain("3 demandas · 14 relatos");
    const porCategoria = within(area).getByRole("list", { name: "Por categoria" });
    expect(within(porCategoria).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Buraco2", "Esgoto1"]);
    // Two columns (owner decision 2026-12-04): the filters sit in the map's column, next to the list.
    const filtros = screen.getByRole("group", { name: "Filtrar por categoria" });
    const lista = screen.getByRole("complementary", { name: "Demandas nesta área" });
    expect(lista.contains(filtros)).toBe(false);
    expect(lista.parentElement?.contains(filtros)).toBe(true);
    expect(filtros.parentElement?.parentElement?.contains(screen.getByRole("list", { name: "marcadores" }))).toBe(true);
    // The address search is there without a MapTiler key too (Photon).
    expect(screen.getByRole("combobox", { name: "Ir para endereço ou bairro" })).toBeTruthy();
  });

  it("filters the markers by category and by status", async () => {
    const user = userEvent.setup();
    renderizar();

    await user.click(screen.getByRole("button", { name: /^Esgoto/ }));
    expect(marcadores()).toEqual(["marcador 2"]);
    expect(screen.getByRole("button", { name: /^Esgoto/ }).getAttribute("aria-pressed")).toBe("true");

    await user.click(screen.getByRole("button", { name: "Todas" }));
    await user.selectOptions(screen.getByRole("combobox", { name: "Situação" }), "ABERTA");
    expect(marcadores()).toEqual(["marcador 1", "marcador 3"]);
  });

  it("lists the demandas in view, by most reports or longest open, with the wait in amber past 30 days", async () => {
    const user = userEvent.setup();
    renderizar();

    expect(linhas().map((li) => li.textContent)).toEqual([
      "BuracoDemanda 1 · em aberto há 34 dias7relatos",
      "BuracoDemanda 3 · aberta hoje4relatos",
      "EsgotoDemanda 2 · em aberto há 5 dias3relatos",
    ]);
    expect(within(linhas()[0]!).getByText("em aberto há 34 dias").className).toContain("text-warn");
    expect(within(linhas()[2]!).getByText("em aberto há 5 dias").className).not.toContain("text-warn");

    await user.click(screen.getByRole("button", { name: "Mais antigas" }));
    expect(screen.getByRole("button", { name: "Mais antigas" }).getAttribute("aria-pressed")).toBe("true");
    expect(linhas().map((li) => within(li).getByText(/^Demanda/).textContent?.split(" · ")[0])).toEqual([
      "Demanda 1",
      "Demanda 2",
      "Demanda 3",
    ]);
    // Owner decision (2026-12-04): no "Copie o número e consulte na fila" hint above the list.
    expect(screen.queryByText(/Copie o número/)).toBeNull();
    // Rows are not links: nothing opens from the list.
    expect(within(screen.getByRole("list", { name: "Demandas desta área" })).queryAllByRole("link")).toEqual([]);
  });

  it("copies the demanda number and confirms it", async () => {
    const user = userEvent.setup();
    renderizar();

    await user.click(screen.getByRole("button", { name: "Copiar o número da demanda 2" }));

    expect(await navigator.clipboard.readText()).toBe("2");
    const notificacoes = screen.getByRole("region", { name: /Notificações/ });
    const aviso = await within(notificacoes).findByText("Número da demanda 2 copiado");
    expect(aviso.closest("[data-sonner-toast]")?.className).toContain("bg-brand");
    expect(within(notificacoes).getByText("Cole na busca da fila.")).toBeTruthy();
    // No tooltip on the button any more: the toast says it.
    expect(within(linhas()[2]!).queryByText("Copiado")).toBeNull();

    // Copying another number replaces the toast instead of stacking a second one.
    await user.click(screen.getByRole("button", { name: "Copiar o número da demanda 1" }));
    expect(await within(notificacoes).findByText("Número da demanda 1 copiado")).toBeTruthy();
    expect(within(notificacoes).queryByText("Número da demanda 2 copiado")).toBeNull();

    // It can be closed before its time.
    await user.click(within(notificacoes).getByRole("button", { name: "Fechar aviso" }));
    await waitFor(() => expect(within(notificacoes).queryByText("Número da demanda 1 copiado")).toBeNull());
  });

  it("says so, with the number, when the browser refuses to copy", async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("negado"));
    const execCommand = vi.fn(() => false);
    Object.defineProperty(document, "execCommand", { value: execCommand, configurable: true });
    renderizar();

    await user.click(screen.getByRole("button", { name: "Copiar o número da demanda 1" }));

    expect(execCommand).toHaveBeenCalledWith("copy");
    const aviso = await screen.findByText("Não foi possível copiar");
    expect(aviso.closest("[data-sonner-toast]")?.className).toContain("bg-erro");
    expect(screen.getByText("O número da demanda é 1.")).toBeTruthy();
    // The hidden textarea of the fallback is gone.
    expect(document.querySelector("textarea")).toBeNull();
  });

  it("highlights the marker of a hovered row and the row of a clicked marker", async () => {
    const user = userEvent.setup();
    renderizar();

    await user.hover(linhas()[1]!);
    expect(destacada()).toBe("3");
    await user.unhover(linhas()[1]!);
    expect(destacada()).toBe("");

    await user.click(screen.getByRole("button", { name: "marcador 2" }));
    expect(destacada()).toBe("2");
    expect(linhas()[2]!.className).toContain("bg-hover");
  });

  it("shows an empty state when no demanda is in view", async () => {
    const user = userEvent.setup();
    renderizar();

    await user.selectOptions(screen.getByRole("combobox", { name: "Situação" }), "EM_ANDAMENTO");
    await user.click(screen.getByRole("button", { name: /^Buraco/ }));

    expect(screen.getByText("Nenhuma demanda nesta área. Afaste o mapa ou mude os filtros.")).toBeTruthy();
    expect(screen.queryByRole("list", { name: "Demandas desta área" })).toBeNull();
  });

  it("says when the map does not show every demanda", () => {
    renderizar({ truncado: true });

    expect(screen.getByText("Há mais demandas do que o mapa mostra. Use os filtros.").getAttribute("role")).toBe("status");
  });

  it("offers the address search with or without a MapTiler key", () => {
    // Its behaviour is tested in BuscaDeEndereco.test.tsx.
    render(<PainelDoMapa demandas={DEMANDAS} truncado={false} tiles={{ tipo: "maptiler", chave: "k" }} />);

    expect(screen.getByRole("combobox", { name: "Ir para endereço ou bairro" })).toBeTruthy();
  });
});
