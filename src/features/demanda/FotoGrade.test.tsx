import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Activity } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  ESPERAS_FOTO_MS,
  filaDeMiniaturas,
  FOLGA_ALEATORIA_MS,
  LIMITE_SEM_RESPOSTA_MS,
  MAX_FOTOS_SIMULTANEAS,
  RITMO_MINIATURAS,
} from "./carregamento-foto";
import { FotoGrade } from "./FotoGrade";

const DATA = "01/11/2026 12:00";
const NOME_1 = `Foto 1 do relato de ${DATA}`;
const AMPLIAR_1 = `Ampliar foto 1 do relato de ${DATA}`;
const INDISPONIVEL_1 = `Foto indisponível. Tentar de novo: foto 1 do relato de ${DATA}`;

// The queue is shared by the whole page, so one test must not pace the next.
beforeEach(() => {
  filaDeMiniaturas.reiniciarRitmo();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function esperar(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

/** Fails the picture on screen until every automatic retry is used. Needs fake timers. */
function falharAteDesistir(imagem: () => Element) {
  for (const espera of ESPERAS_FOTO_MS) {
    fireEvent.error(imagem());
    esperar(espera + FOLGA_ALEATORIA_MS);
  }
  fireEvent.error(imagem());
}

const miniaturas = () => Array.from(document.querySelectorAll("li img"));
const enderecos = () => miniaturas().map((img) => img.getAttribute("src"));
const rotas = (...ids: string[]) => ids.map((id) => `/api/fotos/${id}`);
const fotosDe = (prefixo: number, total: number) =>
  Array.from({ length: total }, (_, i) => ({ id: `${prefixo}-${i + 1}` }));

/** An `IntersectionObserver` that the test drives, one thumbnail (by position) at a time. */
function observadorControlado() {
  const observadores: ObservadorFalso[] = [];
  class ObservadorFalso {
    alvo: Element | undefined;
    ligado = true;
    constructor(private readonly avisar: (entradas: { isIntersecting: boolean }[]) => void) {
      observadores.push(this);
    }
    observe(alvo: Element) {
      this.alvo = alvo;
    }
    disconnect() {
      this.ligado = false;
    }
    mudar(...estados: boolean[]) {
      this.avisar(estados.map((isIntersecting) => ({ isIntersecting })));
    }
  }
  vi.stubGlobal("IntersectionObserver", ObservadorFalso);
  return {
    ligados: () => observadores.filter((o) => o.ligado),
    /** Like the browser, only a connected observer is told. */
    mudar(posicao: number, ...estados: boolean[]) {
      const alvo = document.querySelectorAll("li")[posicao];
      act(() => {
        for (const o of observadores) if (o.ligado && o.alvo === alvo) o.mudar(...estados);
      });
    },
  };
}

describe("FotoGrade", () => {
  it("shows each photo from the proxy with the required alt text, without a referrer", () => {
    render(<FotoGrade fotos={[{ id: "11-1" }, { id: "11-2" }]} data={DATA} />);

    const primeira = screen.getByRole("img", { name: `Foto 1 do relato de ${DATA}` });
    expect(primeira.getAttribute("src")).toBe("/api/fotos/11-1");
    // The queue waits for the viewport; a native lazy image could sit on its slot.
    expect(primeira.hasAttribute("loading")).toBe(false);
    expect(primeira.getAttribute("referrerpolicy")).toBe("no-referrer");
    expect(screen.getByRole("img", { name: `Foto 2 do relato de ${DATA}` }).getAttribute("src")).toBe(
      "/api/fotos/11-2",
    );
  });

  it("encodes the id in the path, so it cannot escape the proxy route", () => {
    render(<FotoGrade fotos={[{ id: "a/../b?x=1" }]} data={DATA} />);

    expect(screen.getByRole("img").getAttribute("src")).toBe("/api/fotos/a%2F..%2Fb%3Fx%3D1");
  });

  it("opens the photo enlarged in a labelled dialog and closes it with Escape", async () => {
    render(<FotoGrade fotos={[{ id: "11-1" }, { id: "11-2" }]} data={DATA} />);

    await userEvent.click(screen.getByRole("button", { name: `Ampliar foto 2 do relato de ${DATA}` }));

    const dialogo = screen.getByRole("dialog", { name: `Foto 2 do relato de ${DATA}` });
    const ampliada = dialogo.querySelector("img");
    expect(ampliada?.getAttribute("src")).toBe("/api/fotos/11-2");

    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("the enlarged picture has an empty alt: the dialog title already names it", async () => {
    render(<FotoGrade fotos={[{ id: "11-1" }]} data={DATA} />);

    await userEvent.click(screen.getByRole("button", { name: AMPLIAR_1 }));

    const dialogo = screen.getByRole("dialog", { name: NOME_1 });
    expect(dialogo.querySelector("img")?.getAttribute("alt")).toBe("");
    // Only the thumbnail is announced as a named image.
    expect(screen.getAllByRole("img", { name: NOME_1 })).toHaveLength(1);
  });

  it("a failed thumbnail is retried later, not marked unavailable at once", () => {
    vi.useFakeTimers();
    render(<FotoGrade fotos={[{ id: "11-1" }]} data={DATA} />);

    fireEvent.error(screen.getByRole("img", { name: NOME_1 }));

    expect(screen.getByText("Carregando foto…")).toBeTruthy();
    expect(screen.queryByText("Foto indisponível")).toBeNull();
    // Not before the wait the backend asks for (`Retry-After: 5`).
    esperar(ESPERAS_FOTO_MS[0] - 1);
    expect(screen.queryByRole("img")).toBeNull();
    esperar(FOLGA_ALEATORIA_MS + 1);
    expect(screen.getByRole("img", { name: NOME_1 }).getAttribute("src")).toBe(
      "/api/fotos/11-1?tentativa=1",
    );
  });

  it("the first wait covers the backend Retry-After and all of them outlast a rate limit minute", () => {
    expect(ESPERAS_FOTO_MS[0]).toBeGreaterThanOrEqual(5_000);
    expect(ESPERAS_FOTO_MS.reduce((soma, ms) => soma + ms, 0)).toBeGreaterThan(60_000);
  });

  it("a retry that loads stays on screen", () => {
    vi.useFakeTimers();
    render(<FotoGrade fotos={[{ id: "11-1" }]} data={DATA} />);

    fireEvent.error(screen.getByRole("img"));
    esperar(ESPERAS_FOTO_MS[0] + FOLGA_ALEATORIA_MS);
    fireEvent.load(screen.getByRole("img"));
    esperar(10 * 60_000);

    expect(screen.getByRole("img", { name: NOME_1 }).getAttribute("src")).toBe(
      "/api/fotos/11-1?tentativa=1",
    );
  });

  it("shows 'Foto indisponível' only after the last retry, and asks no more by itself", () => {
    vi.useFakeTimers();
    render(<FotoGrade fotos={[{ id: "11-1" }, { id: "11-2" }]} data={DATA} />);
    fireEvent.load(screen.getByRole("img", { name: `Foto 2 do relato de ${DATA}` }));

    falharAteDesistir(() => screen.getByRole("img", { name: NOME_1 }));

    expect(screen.getByText("Foto indisponível")).toBeTruthy();
    esperar(10 * 60_000);
    expect(screen.queryByRole("img", { name: NOME_1 })).toBeNull();
    expect(screen.getByRole("img", { name: `Foto 2 do relato de ${DATA}` })).toBeTruthy();
  });

  it("announces the change to unavailable in a live region that was already there", () => {
    vi.useFakeTimers();
    render(<FotoGrade fotos={[{ id: "11-1" }]} data={DATA} />);
    const regiao = document.querySelector("li [aria-live='polite']");
    expect(regiao?.textContent).toBe("");

    falharAteDesistir(() => screen.getByRole("img"));

    expect(document.querySelector("li [aria-live='polite']")).toBe(regiao);
    expect(regiao?.textContent).toBe(`${NOME_1} indisponível.`);
  });

  it("an unavailable photo can be asked again by hand, on the same button, without a dialog", () => {
    vi.useFakeTimers();
    render(<FotoGrade fotos={[{ id: "11-1" }]} data={DATA} />);
    const gatilho = screen.getByRole("button", { name: AMPLIAR_1 });
    falharAteDesistir(() => screen.getByRole("img"));
    expect(screen.getByRole("button", { name: INDISPONIVEL_1 })).toBe(gatilho);
    // The name starts with what is written on the button.
    for (const texto of gatilho.querySelectorAll("span")) {
      expect(INDISPONIVEL_1).toContain(texto.textContent);
    }

    fireEvent.click(gatilho);

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("img", { name: NOME_1 }).getAttribute("src")).toBe(
      `/api/fotos/11-1?tentativa=${ESPERAS_FOTO_MS.length + 1}`,
    );
    // The automatic retries start over.
    fireEvent.error(screen.getByRole("img"));
    expect(screen.getByText("Carregando foto…")).toBeTruthy();
  });

  it("the enlarged picture is retried too and keeps the trigger, so focus returns to it", () => {
    vi.useFakeTimers();
    render(<FotoGrade fotos={[{ id: "11-1" }]} data={DATA} />);
    const gatilho = screen.getByRole("button", { name: AMPLIAR_1 });
    // `fireEvent.click` does not focus by itself, as a real click would.
    gatilho.focus();
    fireEvent.click(gatilho);
    const dialogo = screen.getByRole("dialog");
    expect(dialogo.contains(document.activeElement)).toBe(true);
    const ampliada = () => {
      const imagem = dialogo.querySelector("img");
      if (imagem === null) throw new Error("no enlarged picture");
      return imagem;
    };

    fireEvent.error(ampliada());
    expect(within(dialogo).getByText("Carregando foto…")).toBeTruthy();
    esperar(ESPERAS_FOTO_MS[0] + FOLGA_ALEATORIA_MS);
    expect(ampliada().getAttribute("src")).toBe("/api/fotos/11-1?tentativa=1");
    // Only the retries that are left.
    for (const espera of ESPERAS_FOTO_MS.slice(1)) {
      fireEvent.error(ampliada());
      esperar(espera + FOLGA_ALEATORIA_MS);
    }
    fireEvent.error(ampliada());

    expect(within(dialogo).getByText("Foto indisponível.")).toBeTruthy();
    expect(gatilho.isConnected).toBe(true);
    fireEvent.keyDown(dialogo, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(gatilho);
  });

  it("the unavailable enlarged picture can be asked again, announced, keeping focus inside", () => {
    vi.useFakeTimers();
    render(<FotoGrade fotos={[{ id: "11-1" }]} data={DATA} />);
    fireEvent.load(screen.getByRole("img"));
    fireEvent.click(screen.getByRole("button", { name: AMPLIAR_1 }));
    const dialogo = screen.getByRole("dialog");
    const regiao = dialogo.querySelector("[aria-live='polite']");
    falharAteDesistir(() => {
      const imagem = dialogo.querySelector("img");
      if (imagem === null) throw new Error("no enlarged picture");
      return imagem;
    });
    expect(regiao?.textContent).toContain("Foto indisponível.");
    const repetir = within(dialogo).getByRole("button", { name: "Tentar de novo" });
    repetir.focus();

    fireEvent.click(repetir);

    expect(dialogo.querySelector("img")?.getAttribute("src")).toBe(
      `/api/fotos/11-1?tentativa=${ESPERAS_FOTO_MS.length + 1}`,
    );
    expect(dialogo.contains(document.activeElement)).toBe(true);
  });

  it("an enlarged picture that never settles is treated as failed", () => {
    vi.useFakeTimers();
    render(<FotoGrade fotos={[{ id: "11-1" }]} data={DATA} />);
    fireEvent.load(screen.getByRole("img"));
    fireEvent.click(screen.getByRole("button", { name: AMPLIAR_1 }));
    const dialogo = screen.getByRole("dialog");

    esperar(LIMITE_SEM_RESPOSTA_MS);

    expect(dialogo.querySelector("img")).toBeNull();
    expect(within(dialogo).getByText("Carregando foto…")).toBeTruthy();
  });

  it("loads only a few thumbnails at once and starts the next when one settles", () => {
    vi.useFakeTimers();
    render(<FotoGrade fotos={fotosDe(1, MAX_FOTOS_SIMULTANEAS + 2)} data={DATA} />);

    expect(miniaturas()).toHaveLength(MAX_FOTOS_SIMULTANEAS);

    // A loaded one stays on screen and frees its slot.
    fireEvent.load(miniaturas()[0]);
    expect(miniaturas()).toHaveLength(MAX_FOTOS_SIMULTANEAS + 1);

    // A failed one frees its slot while it waits.
    fireEvent.error(miniaturas()[1]);
    expect(enderecos()).toEqual(rotas("1-1", "1-3", "1-4", "1-5", "1-6"));
  });

  it("starts a short burst of thumbnails and then paces them, failed ones counted", () => {
    vi.useFakeTimers();
    const { rajada, intervaloMs } = RITMO_MINIATURAS;
    render(<FotoGrade fotos={fotosDe(1, rajada + 2)} data={DATA} />);
    // The first one fails once: that attempt still spends a grant of the burst.
    fireEvent.error(miniaturas()[0]);
    const carregar = () => {
      for (;;) {
        const pendente = miniaturas().find((img) => !img.hasAttribute("data-carregada"));
        if (pendente === undefined) return;
        pendente.setAttribute("data-carregada", "");
        fireEvent.load(pendente);
      }
    };

    carregar();
    // The failed one is off screen; every other grant of the burst is on it.
    expect(miniaturas()).toHaveLength(rajada - 1);
    esperar(intervaloMs - 1);
    expect(miniaturas()).toHaveLength(rajada - 1);
    esperar(1);
    expect(miniaturas()).toHaveLength(rajada);
  });

  it("a retry waits for the pace once the burst is used", () => {
    vi.useFakeTimers();
    // No random extra wait: the retry is due at a known instant.
    vi.spyOn(Math, "random").mockReturnValue(0);
    const { rajada, intervaloMs } = RITMO_MINIATURAS;
    render(<FotoGrade fotos={[{ id: "11-1" }]} data={DATA} />);
    fireEvent.error(screen.getByRole("img"));
    // Use up the saved grants 1 ms before the retry is due.
    esperar(ESPERAS_FOTO_MS[0] - 1);
    for (let i = 0; i < rajada; i += 1) filaDeMiniaturas.pedir(() => undefined)();

    // The retry is due now, but the next grant is not.
    esperar(1);
    expect(screen.queryByRole("img")).toBeNull();
    // 1 ms before a full interval has passed since the last grant.
    esperar(intervaloMs - 2);
    expect(screen.queryByRole("img")).toBeNull();
    esperar(1);

    expect(screen.getByRole("img").getAttribute("src")).toBe("/api/fotos/11-1?tentativa=1");
  });

  it("failures in a row pause the next thumbnails", () => {
    vi.useFakeTimers();
    const { falhasParaPausar, pausaMs } = RITMO_MINIATURAS;
    render(<FotoGrade fotos={fotosDe(1, falhasParaPausar + MAX_FOTOS_SIMULTANEAS)} data={DATA} />);

    for (let i = 0; i < falhasParaPausar; i += 1) fireEvent.error(miniaturas()[0]);

    // The three still loading stay; the freed slot is not used during the pause.
    expect(miniaturas()).toHaveLength(MAX_FOTOS_SIMULTANEAS - 1);
    esperar(pausaMs - 1);
    expect(enderecos().filter((src) => src === "/api/fotos/1-9")).toHaveLength(0);
    expect(miniaturas()).toHaveLength(MAX_FOTOS_SIMULTANEAS - 1);
    esperar(1);
    expect(miniaturas()).toHaveLength(MAX_FOTOS_SIMULTANEAS);
  });

  it("a thumbnail that loads resets the run of failures, so the queue does not pause", () => {
    vi.useFakeTimers();
    const { falhasParaPausar, intervaloMs } = RITMO_MINIATURAS;
    render(<FotoGrade fotos={fotosDe(1, 3 * MAX_FOTOS_SIMULTANEAS)} data={DATA} />);

    for (let i = 0; i < falhasParaPausar - 1; i += 1) fireEvent.error(miniaturas()[0]);
    fireEvent.load(miniaturas()[0]);
    // The last one on screen is surely not the loaded one.
    fireEvent.error(miniaturas().at(-1) as Element);
    // Long enough for the pace, much shorter than a pause or a retry.
    esperar(3 * intervaloMs);

    // The loaded one plus a full set of slots.
    expect(miniaturas()).toHaveLength(MAX_FOTOS_SIMULTANEAS + 1);
  });

  it("a thumbnail that never settles is treated as failed and frees its slot", () => {
    vi.useFakeTimers();
    render(<FotoGrade fotos={fotosDe(1, MAX_FOTOS_SIMULTANEAS + 1)} data={DATA} />);

    esperar(LIMITE_SEM_RESPOSTA_MS - 1);
    expect(enderecos()).toEqual(rotas("1-1", "1-2", "1-3", "1-4"));
    esperar(1);

    expect(enderecos()).toEqual(rotas("1-5"));
    // It is retried like any failure.
    esperar(ESPERAS_FOTO_MS[0] + FOLGA_ALEATORIA_MS);
    expect(enderecos()).toContain("/api/fotos/1-1?tentativa=1");
  });

  it("a thumbnail that loaded is not failed by the watchdog", () => {
    vi.useFakeTimers();
    render(<FotoGrade fotos={[{ id: "11-1" }]} data={DATA} />);
    fireEvent.load(screen.getByRole("img"));

    esperar(10 * LIMITE_SEM_RESPOSTA_MS);

    expect(screen.getByRole("img").getAttribute("src")).toBe("/api/fotos/11-1");
  });

  it("the limit is shared by all grids, and grids that leave give their slots back", () => {
    const primeira = render(<FotoGrade fotos={fotosDe(1, MAX_FOTOS_SIMULTANEAS)} data={DATA} />);
    render(<FotoGrade fotos={[{ id: "2-1" }]} data="outro" />);
    expect(miniaturas()).toHaveLength(MAX_FOTOS_SIMULTANEAS);

    primeira.unmount();

    expect(enderecos()).toEqual(rotas("2-1"));
  });

  it("a grid that leaves while queued never takes a slot", () => {
    render(<FotoGrade fotos={fotosDe(1, MAX_FOTOS_SIMULTANEAS)} data={DATA} />);
    const desistente = render(<FotoGrade fotos={[{ id: "2-1" }]} data="outro" />);
    render(<FotoGrade fotos={[{ id: "3-1" }]} data="mais um" />);

    desistente.unmount();
    fireEvent.load(miniaturas()[0]);

    expect(enderecos()).toContain("/api/fotos/3-1");
  });

  it("leaving during a retry pause cancels the retry", () => {
    vi.useFakeTimers();
    // React may schedule work of its own: only the retry timer is followed.
    const agendar = vi.spyOn(globalThis, "setTimeout");
    const cancelar = vi.spyOn(globalThis, "clearTimeout");
    const { unmount } = render(<FotoGrade fotos={[{ id: "11-1" }]} data={DATA} />);
    fireEvent.error(screen.getByRole("img"));
    const indice = agendar.mock.calls.findIndex(
      ([, ms]) => ms !== undefined && ms >= ESPERAS_FOTO_MS[0] && ms < ESPERAS_FOTO_MS[1],
    );
    expect(indice).toBeGreaterThanOrEqual(0);

    unmount();

    expect(cancelar).toHaveBeenCalledWith(agendar.mock.results[indice].value);
    expect(vi.getTimerCount()).toBe(0);
    agendar.mockRestore();
    cancelar.mockRestore();
  });

  it("asks for a thumbnail only when it is near the viewport", () => {
    const observador = observadorControlado();
    render(<FotoGrade fotos={[{ id: "11-1" }, { id: "11-2" }]} data={DATA} />);

    expect(screen.queryByRole("img")).toBeNull();
    observador.mudar(0, false);
    expect(screen.queryByRole("img")).toBeNull();
    observador.mudar(1, true);

    expect(enderecos()).toEqual(rotas("11-2"));
  });

  it("when several changes arrive together, the last one counts", () => {
    const observador = observadorControlado();
    render(<FotoGrade fotos={[{ id: "11-1" }, { id: "11-2" }]} data={DATA} />);

    observador.mudar(0, true, false);
    observador.mudar(1, false, true);

    expect(enderecos()).toEqual(rotas("11-2"));
  });

  it("thumbnails scrolled away while loading keep their slot and their img until they settle", () => {
    vi.useFakeTimers();
    const observador = observadorControlado();
    render(<FotoGrade fotos={fotosDe(1, 2 * MAX_FOTOS_SIMULTANEAS)} data={DATA} />);
    for (let i = 0; i < MAX_FOTOS_SIMULTANEAS; i += 1) observador.mudar(i, true);

    const primeira = miniaturas()[0];

    // Jump to the end: the first ones have not answered and leave the viewport.
    for (let i = MAX_FOTOS_SIMULTANEAS; i < 2 * MAX_FOTOS_SIMULTANEAS; i += 1) {
      observador.mudar(i, true);
    }
    for (let i = 0; i < MAX_FOTOS_SIMULTANEAS; i += 1) observador.mudar(i, false);

    expect(enderecos()).toEqual(rotas("1-1", "1-2", "1-3", "1-4"));
    expect(miniaturas()[0]).toBe(primeira);
    // Each one that settles, off screen, makes room for one on screen.
    fireEvent.load(primeira);
    expect(enderecos()).toEqual(rotas("1-1", "1-2", "1-3", "1-4", "1-5"));
    fireEvent.error(miniaturas()[1]);
    expect(enderecos()).toEqual(rotas("1-1", "1-3", "1-4", "1-5", "1-6"));
  });

  it("a thumbnail scrolled away that never answers is freed by the watchdog and does not ask again", () => {
    vi.useFakeTimers();
    const observador = observadorControlado();
    render(<FotoGrade fotos={fotosDe(1, MAX_FOTOS_SIMULTANEAS + 1)} data={DATA} />);
    for (let i = 0; i <= MAX_FOTOS_SIMULTANEAS; i += 1) observador.mudar(i, true);
    for (let i = 0; i < MAX_FOTOS_SIMULTANEAS; i += 1) observador.mudar(i, false);

    esperar(LIMITE_SEM_RESPOSTA_MS - 1);
    expect(enderecos()).toEqual(rotas("1-1", "1-2", "1-3", "1-4"));
    esperar(1);
    expect(enderecos()).toEqual(rotas("1-5"));
    // The retry is due, but nothing is asked for off screen.
    esperar(ESPERAS_FOTO_MS[0] + FOLGA_ALEATORIA_MS);
    expect(enderecos()).toEqual(rotas("1-5"));
    observador.mudar(0, true);

    expect(enderecos()).toEqual(rotas("1-1?tentativa=1", "1-5"));
  });

  it("a thumbnail scrolled away while queued leaves the queue", () => {
    const observador = observadorControlado();
    render(<FotoGrade fotos={fotosDe(1, MAX_FOTOS_SIMULTANEAS + 2)} data={DATA} />);
    for (let i = 0; i < MAX_FOTOS_SIMULTANEAS + 2; i += 1) observador.mudar(i, true);

    observador.mudar(MAX_FOTOS_SIMULTANEAS, false);
    fireEvent.load(miniaturas()[0]);

    expect(enderecos()).toEqual(rotas("1-1", "1-2", "1-3", "1-4", "1-6"));
  });

  it("repeated visible notices ask for one slot only", () => {
    const observador = observadorControlado();
    render(<FotoGrade fotos={fotosDe(1, MAX_FOTOS_SIMULTANEAS)} data={DATA} />);
    observador.mudar(0, true);
    observador.mudar(0, true);
    observador.mudar(0, false);
    render(<FotoGrade fotos={fotosDe(2, MAX_FOTOS_SIMULTANEAS)} data="outro" />);

    for (let i = MAX_FOTOS_SIMULTANEAS; i < 2 * MAX_FOTOS_SIMULTANEAS; i += 1) {
      observador.mudar(i, true);
    }

    expect(miniaturas()).toHaveLength(MAX_FOTOS_SIMULTANEAS);
  });

  it("stops observing a thumbnail once it loads", () => {
    const observador = observadorControlado();
    render(<FotoGrade fotos={[{ id: "11-1" }, { id: "11-2" }]} data={DATA} />);
    observador.mudar(0, true);
    expect(observador.ligados()).toHaveLength(2);

    fireEvent.load(screen.getByRole("img"));

    expect(observador.ligados()).toHaveLength(1);
    expect(enderecos()).toEqual(rotas("11-1"));
  });

  it("disconnects every observer when the grid leaves", () => {
    const observador = observadorControlado();
    const { unmount } = render(<FotoGrade fotos={[{ id: "11-1" }, { id: "11-2" }]} data={DATA} />);
    observador.mudar(0, true);
    expect(observador.ligados()).toHaveLength(2);

    unmount();

    expect(observador.ligados()).toHaveLength(0);
  });

  it("a grid hidden by Activity gives its grant up and waits for a slot when shown again", () => {
    const escondivel = (mode: "visible" | "hidden") => (
      <Activity mode={mode}>
        <FotoGrade fotos={[{ id: "9-1" }]} data="escondido" />
      </Activity>
    );
    const primeira = render(escondivel("visible"));
    expect(enderecos()).toEqual(rotas("9-1"));
    act(() => primeira.rerender(escondivel("hidden")));
    render(<FotoGrade fotos={fotosDe(1, MAX_FOTOS_SIMULTANEAS)} data={DATA} />);

    act(() => primeira.rerender(escondivel("visible")));

    expect(enderecos()).not.toContain("/api/fotos/9-1");
    expect(miniaturas()).toHaveLength(MAX_FOTOS_SIMULTANEAS);
  });
});
