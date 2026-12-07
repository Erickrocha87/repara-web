import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { FotosDaRevisao, MaisFotos, ProvedorDeFotos, RegistroDaCandidata } from "./FotosDaRevisao";

const NOVAS = [{ id: "n1" }, { id: "n2" }];
const CANDIDATA = [{ id: "c1" }, { id: "c2" }, { id: "c3" }, { id: "c4" }];

function Tela() {
  return (
    <ProvedorDeFotos nova={NOVAS}>
      <FotosDaRevisao lado="nova" fotos={NOVAS} data="hoje" />
      <FotosDaRevisao
        lado="candidata"
        fotos={CANDIDATA.slice(0, 2)}
        todas={CANDIDATA}
        data="demanda 7"
        demandaId={7}
      />
      <MaisFotos primeiraOculta={2} />
    </ProvedorDeFotos>
  );
}

const painelNova = () => screen.getByRole("region", { name: "Nova ocorrência" });
const painelCandidata = () => screen.getByRole("region", { name: "Demanda candidata 7" });

describe("CompararFotos", () => {
  it("opens from a review thumbnail, on that photo, with the candidate's first photo beside it", async () => {
    const user = userEvent.setup();
    render(<Tela />);

    await user.click(screen.getByRole("button", { name: "Comparar fotos: foto 2 da nova ocorrência" }));

    const dialogo = screen.getByRole("dialog", { name: "Comparar fotos" });
    expect(within(dialogo).getByRole("button", { name: "Fechar comparação" })).toBeTruthy();
    expect(within(painelNova()).getByText("foto 2 de 2")).toBeTruthy();
    expect(within(painelCandidata()).getByText("foto 1 de 4")).toBeTruthy();
    // The enlarged-photo dialog of the demanda is not used here.
    expect(screen.queryByRole("button", { name: /Ampliar foto/ })).toBeNull();
  });

  it("opens from 'Mais fotos' on the first photo the card does not show", async () => {
    const user = userEvent.setup();
    render(<Tela />);

    await user.click(screen.getByRole("button", { name: "Mais fotos" }));

    expect(within(painelCandidata()).getByText("foto 3 de 4")).toBeTruthy();
    expect(within(painelNova()).getByText("foto 1 de 2")).toBeTruthy();
  });

  it("names the side buttons per side, disables them at the ends and moves each side alone", async () => {
    const user = userEvent.setup();
    render(<Tela />);
    await user.click(screen.getByRole("button", { name: "Comparar fotos: foto 1 da nova ocorrência" }));

    const anteriorNova = within(painelNova()).getByRole("button", { name: "Foto anterior da nova ocorrência" });
    const proximaNova = within(painelNova()).getByRole("button", { name: "Próxima foto da nova ocorrência" });
    expect(anteriorNova.getAttribute("aria-disabled")).toBe("true");
    expect(proximaNova.getAttribute("aria-disabled")).toBeNull();

    await user.click(anteriorNova);
    expect(within(painelNova()).getByText("foto 1 de 2")).toBeTruthy();

    await user.click(proximaNova);

    expect(within(painelNova()).getByText("foto 2 de 2")).toBeTruthy();
    expect(proximaNova.getAttribute("aria-disabled")).toBe("true");
    expect(anteriorNova.getAttribute("aria-disabled")).toBeNull();
    expect(within(painelCandidata()).getByText("foto 1 de 4")).toBeTruthy();
    expect(
      within(painelCandidata()).getByRole("button", { name: "Foto anterior da candidata" }).getAttribute("aria-disabled"),
    ).toBe("true");
    await user.click(within(painelCandidata()).getByRole("button", { name: "Próxima foto da candidata" }));
    expect(within(painelCandidata()).getByText("foto 2 de 4")).toBeTruthy();
    expect(within(painelNova()).getByText("foto 2 de 2")).toBeTruthy();
  });

  it("marks the shown thumbnail with aria-current and picks one by clicking it", async () => {
    const user = userEvent.setup();
    render(<Tela />);
    await user.click(screen.getByRole("button", { name: "Comparar fotos: foto 1 da candidata" }));

    const miniaturas = within(painelCandidata()).getAllByRole("button", { name: /^Foto \d da candidata/ });
    expect(miniaturas.map((m) => m.getAttribute("aria-current"))).toEqual(["true", null, null, null]);

    await user.click(miniaturas[3]);

    expect(within(painelCandidata()).getByText("foto 4 de 4")).toBeTruthy();
    expect(miniaturas.map((m) => m.getAttribute("aria-current"))).toEqual([null, null, null, "true"]);
  });

  it("switches the photo of the focused side with the arrow keys, and not the other side", async () => {
    const user = userEvent.setup();
    render(<Tela />);
    await user.click(screen.getByRole("button", { name: "Comparar fotos: foto 1 da nova ocorrência" }));
    within(painelNova()).getByRole("button", { name: "Foto 1 da nova ocorrência" }).focus();

    await user.keyboard("{ArrowRight}");

    expect(within(painelNova()).getByText("foto 2 de 2")).toBeTruthy();
    expect(within(painelCandidata()).getByText("foto 1 de 4")).toBeTruthy();

    await user.keyboard("{ArrowRight}");
    expect(within(painelNova()).getByText("foto 2 de 2")).toBeTruthy();

    await user.keyboard("{ArrowLeft}");
    expect(within(painelNova()).getByText("foto 1 de 2")).toBeTruthy();
  });

  it("closes with Esc and gives the focus back to the thumbnail that opened it", async () => {
    const user = userEvent.setup();
    render(<Tela />);
    const abridor = screen.getByRole("button", { name: "Comparar fotos: foto 2 da nova ocorrência" });
    await user.click(abridor);
    expect(screen.getByRole("dialog", { name: "Comparar fotos" })).toBeTruthy();

    await user.keyboard("{Escape}");

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(abridor);
  });

  it("closes with the close button and gives the focus back to 'Mais fotos'", async () => {
    const user = userEvent.setup();
    render(<Tela />);
    const abridor = screen.getByRole("button", { name: "Mais fotos" });
    await user.click(abridor);

    await user.click(screen.getByRole("button", { name: "Fechar comparação" }));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(abridor);
  });

  it("loads pictures only through the photo proxy", async () => {
    const user = userEvent.setup();
    render(<Tela />);
    await user.click(screen.getByRole("button", { name: "Comparar fotos: foto 1 da nova ocorrência" }));

    const fontes = Array.from(document.querySelectorAll("img")).map((img) => img.getAttribute("src"));
    expect(fontes.length).toBeGreaterThan(0);
    for (const fonte of fontes) expect(fonte).toMatch(/^\/api\/fotos\/(n|c)\d(\?tentativa=\d+)?$/);
    // The stage shows the picture asked for, with its name.
    expect(within(painelNova()).getByRole("img", { name: "Foto 1 da nova ocorrência" }).getAttribute("src")).toBe(
      "/api/fotos/n1",
    );
  });

  it("shows 'Foto indisponível' on the stage after the retries fail, and can try again", () => {
    vi.useFakeTimers();
    try {
      render(<Tela />);
      fireEvent.click(screen.getByRole("button", { name: "Comparar fotos: foto 1 da nova ocorrência" }));
      const palco = () => within(painelNova()).getByRole("img", { name: "Foto 1 da nova ocorrência" });

      // Each failure waits and asks again (`carregamento-foto.ts`: 5 s, 15 s, 45 s plus jitter).
      for (const espera of [6_100, 16_100, 46_100]) {
        fireEvent.error(palco());
        expect(within(painelNova()).queryByRole("img", { name: "Foto 1 da nova ocorrência" })).toBeNull();
        act(() => {
          vi.advanceTimersByTime(espera);
        });
      }
      fireEvent.error(palco());

      expect(within(painelNova()).getByText("Foto indisponível.")).toBeTruthy();
      fireEvent.click(within(painelNova()).getByRole("button", { name: "Tentar de novo" }));
      expect(palco().getAttribute("src")).toMatch(/^\/api\/fotos\/n1\?tentativa=\d+$/);
    } finally {
      vi.useRealTimers();
    }
  });

  it("without a candidate the new occurrence's thumbnails keep the enlarged-photo dialog", async () => {
    const user = userEvent.setup();
    render(
      <ProvedorDeFotos nova={NOVAS} comCandidata={false}>
        <FotosDaRevisao lado="nova" fotos={NOVAS} data="hoje" />
      </ProvedorDeFotos>,
    );

    expect(screen.queryByRole("button", { name: /Comparar fotos/ })).toBeNull();
    await user.click(screen.getAllByRole("button", { name: /Ampliar foto/ })[0]);

    expect(screen.queryByRole("dialog", { name: "Comparar fotos" })).toBeNull();
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("opens with an empty candidate pane when the selected candidate has no photos", async () => {
    const user = userEvent.setup();
    render(
      <ProvedorDeFotos nova={NOVAS}>
        <FotosDaRevisao lado="nova" fotos={NOVAS} data="hoje" />
        <RegistroDaCandidata demandaId={7} fotos={[]} />
      </ProvedorDeFotos>,
    );

    await user.click(screen.getByRole("button", { name: "Comparar fotos: foto 1 da nova ocorrência" }));

    expect(screen.getByRole("dialog", { name: "Comparar fotos" })).toBeTruthy();
    expect(within(painelCandidata()).getByText("Sem fotos")).toBeTruthy();
    expect(within(painelNova()).getByText("foto 1 de 2")).toBeTruthy();
  });
});
