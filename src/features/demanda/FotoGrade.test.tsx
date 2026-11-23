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
    expect(within(dialogo).getByRole("img").getAttribute("src")).toBe("/api/fotos/11-2");

    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("shows 'Foto indisponível' instead of a broken thumbnail", () => {
    render(<FotoGrade fotos={[{ id: "11-1" }, { id: "11-2" }]} data={DATA} />);

    fireEvent.error(screen.getByRole("img", { name: `Foto 1 do relato de ${DATA}` }));

    expect(screen.getByText("Foto indisponível")).toBeTruthy();
    expect(screen.queryByRole("img", { name: `Foto 1 do relato de ${DATA}` })).toBeNull();
    expect(screen.getByRole("img", { name: `Foto 2 do relato de ${DATA}` })).toBeTruthy();
  });
});
