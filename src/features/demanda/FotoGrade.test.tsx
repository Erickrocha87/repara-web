import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { FotoGrade } from "./FotoGrade";

const DATA = "01/11/2026 12:00";

describe("FotoGrade", () => {
  it("shows each photo from the proxy with the required alt text, lazy, without a referrer", () => {
    render(<FotoGrade fotos={[{ id: "11-1" }, { id: "11-2" }]} data={DATA} />);

    const primeira = screen.getByRole("img", { name: `Foto 1 do relato de ${DATA}` });
    expect(primeira.getAttribute("src")).toBe("/api/fotos/11-1");
    expect(primeira.getAttribute("loading")).toBe("lazy");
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

    await userEvent.click(screen.getByRole("button", { name: `Ampliar foto 1 do relato de ${DATA}` }));

    const dialogo = screen.getByRole("dialog", { name: `Foto 1 do relato de ${DATA}` });
    expect(dialogo.querySelector("img")?.getAttribute("alt")).toBe("");
    // Only the thumbnail is announced as a named image.
    expect(screen.getAllByRole("img", { name: `Foto 1 do relato de ${DATA}` })).toHaveLength(1);
  });

  it("shows 'Foto indisponível' instead of a broken thumbnail", () => {
    render(<FotoGrade fotos={[{ id: "11-1" }, { id: "11-2" }]} data={DATA} />);

    fireEvent.error(screen.getByRole("img", { name: `Foto 1 do relato de ${DATA}` }));

    expect(screen.getByText("Foto indisponível")).toBeTruthy();
    expect(screen.queryByRole("img", { name: `Foto 1 do relato de ${DATA}` })).toBeNull();
    expect(screen.getByRole("img", { name: `Foto 2 do relato de ${DATA}` })).toBeTruthy();
  });

  it("keeps the trigger mounted when the enlarged picture breaks, so focus returns to it on close", async () => {
    render(<FotoGrade fotos={[{ id: "11-1" }]} data={DATA} />);
    const gatilho = screen.getByRole("button", { name: `Ampliar foto 1 do relato de ${DATA}` });

    await userEvent.click(gatilho);
    const dialogo = screen.getByRole("dialog");
    fireEvent.error(dialogo.querySelector("img") as HTMLImageElement);

    expect(within(dialogo).getByText("Foto indisponível.")).toBeTruthy();
    // The same DOM element (not a replacement) is still in the page, now marked unavailable.
    expect(gatilho.isConnected).toBe(true);

    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(gatilho);
    expect(gatilho.getAttribute("aria-disabled")).toBe("true");
  });

  it("a broken thumbnail stays focusable and does not open the dialog", async () => {
    render(<FotoGrade fotos={[{ id: "11-1" }]} data={DATA} />);
    fireEvent.error(screen.getByRole("img"));

    const botao = screen.getByRole("button", { name: `Foto 1 do relato de ${DATA} indisponível` });
    await userEvent.click(botao);

    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
