import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { criarFila, RITMO_MINIATURAS, type FilaDeCarregamento } from "./carregamento-foto";

describe("criarFila", () => {
  it("grants at most the maximum, in order, as slots come back", () => {
    const fila = criarFila(2);
    const [a, b, c, d] = [vi.fn(), vi.fn(), vi.fn(), vi.fn()];
    const liberarA = fila.pedir(a);
    fila.pedir(b);
    fila.pedir(c);
    fila.pedir(d);

    expect([a, b, c, d].map((f) => f.mock.calls.length)).toEqual([1, 1, 0, 0]);
    liberarA();
    expect([a, b, c, d].map((f) => f.mock.calls.length)).toEqual([1, 1, 1, 0]);
  });

  it("a request that leaves while waiting is never granted and frees nothing", () => {
    const fila = criarFila(1);
    const [b, c] = [vi.fn(), vi.fn()];
    const liberarA = fila.pedir(vi.fn());
    const desistir = fila.pedir(b);
    fila.pedir(c);

    desistir();
    expect(c).not.toHaveBeenCalled();
    liberarA();

    expect(b).not.toHaveBeenCalled();
    expect(c).toHaveBeenCalledTimes(1);
  });

  it("giving a slot back twice does not open a second one", () => {
    const fila = criarFila(1);
    const [b, c] = [vi.fn(), vi.fn()];
    const liberarA = fila.pedir(vi.fn());
    fila.pedir(b);
    fila.pedir(c);

    liberarA();
    liberarA();

    expect(b).toHaveBeenCalledTimes(1);
    expect(c).not.toHaveBeenCalled();
  });
});

describe("criarFila with a pace", () => {
  const RITMO = { rajada: 2, intervaloMs: 1_000, falhasParaPausar: 3, pausaMs: 10_000 };

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  /** Asks for a slot and gives it back as soon as it is granted. */
  function pedirELiberar(fila: FilaDeCarregamento, aoConceder: () => void) {
    const pedido: { concedido: boolean; liberar?: () => void } = { concedido: false };
    pedido.liberar = fila.pedir(() => {
      pedido.concedido = true;
      aoConceder();
      pedido.liberar?.();
    });
    // Granted during `pedir`, before there was anything to call.
    if (pedido.concedido) pedido.liberar();
  }

  it("grants a small burst at once and then one per interval", () => {
    const fila = criarFila(10, RITMO);
    const concedido = vi.fn();
    for (let i = 0; i < 5; i += 1) fila.pedir(concedido);

    expect(concedido).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(999);
    expect(concedido).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(1);
    expect(concedido).toHaveBeenCalledTimes(3);
    vi.advanceTimersByTime(2_000);
    expect(concedido).toHaveBeenCalledTimes(5);
  });

  it("a quiet period gives the burst back, never more than the burst", () => {
    const fila = criarFila(10, RITMO);
    const concedido = vi.fn();
    for (let i = 0; i < 2; i += 1) fila.pedir(vi.fn());
    vi.advanceTimersByTime(60_000);

    for (let i = 0; i < 5; i += 1) fila.pedir(concedido);

    expect(concedido).toHaveBeenCalledTimes(2);
  });

  it("the thumbnail pace stays within 158 grants in any minute, below the 300 per minute photo limit", () => {
    const fila = criarFila(4, RITMO_MINIATURAS);
    const concedido = vi.fn();
    for (let i = 0; i < 500; i += 1) pedirELiberar(fila, concedido);

    // The first screen does not wait.
    expect(concedido.mock.calls.length).toBeGreaterThanOrEqual(4);
    vi.advanceTimersByTime(60_000);
    expect(concedido.mock.calls.length).toBeLessThanOrEqual(158);
    // Nor in a later minute.
    const antes = concedido.mock.calls.length;
    vi.advanceTimersByTime(60_000);
    expect(concedido.mock.calls.length - antes).toBeLessThanOrEqual(158);
    expect(concedido.mock.calls.length - antes).toBeGreaterThan(0);
  });

  it("failures in a row pause the grants, even with a free slot", () => {
    const fila = criarFila(10, RITMO);
    const concedido = vi.fn();
    for (let i = 0; i < RITMO.falhasParaPausar; i += 1) fila.registrar(false);

    fila.pedir(concedido);
    vi.advanceTimersByTime(RITMO.pausaMs - 1);
    expect(concedido).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);

    expect(concedido).toHaveBeenCalledTimes(1);
  });

  it("a picture that loads breaks the run of failures", () => {
    const fila = criarFila(10, RITMO);
    const concedido = vi.fn();
    fila.registrar(false);
    fila.registrar(false);
    fila.registrar(true);
    fila.registrar(false);
    fila.registrar(false);

    fila.pedir(concedido);

    expect(concedido).toHaveBeenCalledTimes(1);
  });

  it("a pause starts the count again: one later failure does not pause", () => {
    const fila = criarFila(10, RITMO);
    const concedido = vi.fn();
    for (let i = 0; i < RITMO.falhasParaPausar; i += 1) fila.registrar(false);
    vi.advanceTimersByTime(RITMO.pausaMs);
    fila.registrar(false);

    fila.pedir(concedido);

    expect(concedido).toHaveBeenCalledTimes(1);
  });

  it("a clock set backwards does not stretch the pause", () => {
    const fila = criarFila(10, RITMO);
    const concedido = vi.fn();
    for (let i = 0; i < RITMO.falhasParaPausar; i += 1) fila.registrar(false);
    vi.setSystemTime(Date.now() - 3_600_000);

    fila.pedir(concedido);
    vi.advanceTimersByTime(RITMO.pausaMs);

    expect(concedido).toHaveBeenCalledTimes(1);
  });

  it("leaves no timer behind when the last waiting request gives up", () => {
    const fila = criarFila(10, RITMO);
    fila.pedir(vi.fn());
    fila.pedir(vi.fn());
    const desistir = fila.pedir(vi.fn());
    expect(vi.getTimerCount()).toBe(1);

    desistir();

    expect(vi.getTimerCount()).toBe(0);
  });
});
