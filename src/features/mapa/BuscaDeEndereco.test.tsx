import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { LugarEncontrado } from "./geocodificacao";

const mocks = vi.hoisted(() => ({ buscarLugares: vi.fn() }));

vi.mock("./geocodificacao", async (original) => ({
  ...(await original<typeof import("./geocodificacao")>()),
  buscarLugares: mocks.buscarLugares,
}));

const { BuscaDeEndereco } = await import("./BuscaDeEndereco");

const SEPE: LugarEncontrado = {
  nome: "Rua Sepé",
  descricao: "Centro, Capão da Canoa",
  destino: { oeste: -50.1, sul: -29.8, leste: -50.0, norte: -29.7 },
};
const SEPE_TIARAJU: LugarEncontrado = {
  nome: "Rua Sepé Tiaraju",
  descricao: "Navegantes, Capão da Canoa",
  destino: { lat: -29.75, lng: -50.02 },
};
const CENTRO = { lat: -29.75, lng: -50.01 };
const TILES = { tipo: "osm" } as const;

function renderizar() {
  const aoEscolher = vi.fn();
  render(<BuscaDeEndereco tiles={TILES} centro={() => CENTRO} aoEscolher={aoEscolher} />);
  return { aoEscolher, campo: screen.getByRole("combobox", { name: "Ir para endereço ou bairro" }) };
}

function opcoes(): string[] {
  return within(screen.getByRole("listbox", { name: "Sugestões de endereço" }))
    .getAllByRole("option")
    .map((o) => o.textContent ?? "");
}

beforeEach(() => {
  mocks.buscarLugares.mockReset().mockResolvedValue([SEPE, SEPE_TIARAJU]);
});

describe("BuscaDeEndereco", () => {
  it("suggests places once 3 characters are typed, near the map centre", async () => {
    const user = userEvent.setup();
    const { campo } = renderizar();

    await user.type(campo, "Se");
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(mocks.buscarLugares).not.toHaveBeenCalled();
    expect(campo.getAttribute("aria-expanded")).toBe("false");

    await user.type(campo, "p");
    expect(await screen.findByRole("option", { name: /Rua Sepé Tiaraju/ })).toBeTruthy();
    expect(mocks.buscarLugares).toHaveBeenCalledTimes(1);
    expect(mocks.buscarLugares).toHaveBeenCalledWith("Sep", TILES, CENTRO);
    expect(opcoes()).toEqual(["Rua SepéCentro, Capão da Canoa", "Rua Sepé TiarajuNavegantes, Capão da Canoa"]);
    expect(campo.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("2 sugestões. Use as setas para escolher.")).toBeTruthy();
  });

  it("picks with the arrows and Enter, goes there and does not search the picked name again", async () => {
    const user = userEvent.setup();
    const { campo, aoEscolher } = renderizar();

    await user.type(campo, "Sep");
    await screen.findByRole("option", { name: /Rua Sepé Tiaraju/ });
    await user.keyboard("{ArrowDown}{ArrowDown}");
    expect(campo.getAttribute("aria-activedescendant")).toBe(screen.getAllByRole("option")[1]!.id);
    expect(screen.getAllByRole("option")[1]!.getAttribute("aria-selected")).toBe("true");
    await user.keyboard("{Enter}");

    expect(aoEscolher).toHaveBeenCalledWith(SEPE_TIARAJU.destino);
    expect((campo as HTMLInputElement).value).toBe("Rua Sepé Tiaraju");
    expect(campo.getAttribute("aria-expanded")).toBe("false");
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(mocks.buscarLugares).toHaveBeenCalledTimes(1);
  });

  it("picks a suggestion with the mouse", async () => {
    const user = userEvent.setup();
    const { campo, aoEscolher } = renderizar();

    await user.type(campo, "Sep");
    await user.click(await screen.findByRole("option", { name: /^Rua SepéCentro/ }));

    expect(aoEscolher).toHaveBeenCalledWith(SEPE.destino);
    expect((campo as HTMLInputElement).value).toBe("Rua Sepé");
  });

  it("closes the list with Escape, then clears the field", async () => {
    const user = userEvent.setup();
    const { campo } = renderizar();

    await user.type(campo, "Sep");
    await screen.findByRole("option", { name: /Rua Sepé Tiaraju/ });
    await user.keyboard("{Escape}");
    expect(campo.getAttribute("aria-expanded")).toBe("false");
    expect((campo as HTMLInputElement).value).toBe("Sep");
    await user.keyboard("{Escape}");
    expect((campo as HTMLInputElement).value).toBe("");
  });

  it("goes to the first place on Enter before the suggestions arrive", async () => {
    const user = userEvent.setup();
    const { campo, aoEscolher } = renderizar();

    await user.type(campo, "Sep{Enter}");

    await vi.waitFor(() => expect(aoEscolher).toHaveBeenCalledWith(SEPE.destino));
    expect(mocks.buscarLugares).toHaveBeenCalledTimes(1);
  });

  it("asks for 3 characters, and says when nothing is found or the search failed", async () => {
    const user = userEvent.setup();
    const { campo, aoEscolher } = renderizar();

    await user.type(campo, "Se{Enter}");
    expect(screen.getByText("Digite ao menos 3 caracteres.")).toBeTruthy();

    mocks.buscarLugares.mockResolvedValue([]);
    await user.type(campo, "x");
    expect(await screen.findByText("Endereço não encontrado.")).toBeTruthy();
    expect(screen.queryByRole("listbox")).toBeNull();

    mocks.buscarLugares.mockResolvedValue(undefined);
    await user.type(campo, "y");
    expect(await screen.findByText("A busca de endereços não respondeu. Tente de novo.")).toBeTruthy();
    expect(aoEscolher).not.toHaveBeenCalled();
  });

  it("ignores an answer that arrives after the text changed", async () => {
    const user = userEvent.setup();
    let responder: (lugares: LugarEncontrado[]) => void = () => {};
    mocks.buscarLugares.mockImplementationOnce(
      () => new Promise<LugarEncontrado[]>((resolve) => (responder = resolve)),
    );
    const { campo } = renderizar();

    await user.type(campo, "Sep");
    await vi.waitFor(() => expect(mocks.buscarLugares).toHaveBeenCalledTimes(1));
    mocks.buscarLugares.mockResolvedValue([SEPE_TIARAJU]);
    await user.type(campo, "é T");
    responder([SEPE]);

    await vi.waitFor(() => expect(mocks.buscarLugares).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole("option", { name: /Rua Sepé Tiaraju/ })).toBeTruthy();
    expect(opcoes()).toEqual(["Rua Sepé TiarajuNavegantes, Capão da Canoa"]);
  });
});
