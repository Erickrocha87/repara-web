import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { Ocorrencia } from "@/server/painel/dominio";

import { OcorrenciaCard, rotuloOrigem } from "./OcorrenciaCard";

function ocorrencia(extra: Partial<Ocorrencia> = {}): Ocorrencia {
  return {
    id: 1,
    criadoEm: "2026-11-01T15:05:00Z",
    descricao: "Buraco grande na esquina",
    distanciaMetros: 12.4,
    identificada: false,
    origem: "AUTOMATICA",
    imagens: [],
    ...extra,
  };
}

describe("OcorrenciaCard", () => {
  it("labels an anonymous author and shows date, distance and the automatic origin", () => {
    render(<OcorrenciaCard ocorrencia={ocorrencia()} />);

    expect(screen.getByRole("heading", { level: 3 }).textContent).toBe("Relato anônimo");
    expect(screen.getByText("01/11/2026 12:05")).toBeTruthy();
    expect(screen.getByText("A 12 m do centro da demanda")).toBeTruthy();
    expect(screen.getByText("Agrupada automaticamente")).toBeTruthy();
    expect(screen.getByText("Buraco grande na esquina")).toBeTruthy();
  });

  it("labels an author with an account without any name or e-mail", () => {
    render(<OcorrenciaCard ocorrencia={ocorrencia({ identificada: true })} />);

    expect(screen.getByRole("heading", { level: 3 }).textContent).toBe("Relato com conta");
    expect(document.body.textContent).not.toMatch(/@/);
  });

  it("shows the GPS accuracy only when it exists", () => {
    const { rerender } = render(<OcorrenciaCard ocorrencia={ocorrencia({ precisaoGps: 7.6 })} />);
    expect(screen.getByText("GPS ±8 m")).toBeTruthy();

    rerender(<OcorrenciaCard ocorrencia={ocorrencia()} />);
    expect(screen.queryByText(/GPS/)).toBeNull();
  });

  it("renders a hostile description as plain text", () => {
    render(
      <OcorrenciaCard ocorrencia={ocorrencia({ descricao: '<img src=x onerror="alert(1)"><script>x</script>' })} />,
    );

    expect(document.querySelector("img")).toBeNull();
    expect(document.querySelector("script")).toBeNull();
    expect(screen.getByText('<img src=x onerror="alert(1)"><script>x</script>')).toBeTruthy();
  });

  it("shows the photos with alt text, and none when there are no photos", () => {
    const { rerender } = render(<OcorrenciaCard ocorrencia={ocorrencia({ imagens: [{ id: "1-1" }] })} />);
    expect(screen.getByRole("img", { name: "Foto 1 do relato de 01/11/2026 12:05" })).toBeTruthy();

    rerender(<OcorrenciaCard ocorrencia={ocorrencia()} />);
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("renders the actions slot inside the card, and nothing when there is none", () => {
    const { rerender } = render(
      <OcorrenciaCard ocorrencia={ocorrencia()} acoes={<button type="button">Ação</button>} />,
    );
    expect(screen.getByRole("article").contains(screen.getByRole("button", { name: "Ação" }))).toBe(true);

    rerender(<OcorrenciaCard ocorrencia={ocorrencia()} />);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("says the date is unavailable for an invalid one instead of showing 'Invalid Date'", () => {
    render(<OcorrenciaCard ocorrencia={ocorrencia({ criadoEm: "lixo", imagens: [{ id: "1-1" }] })} />);

    expect(screen.getByText("Data indisponível")).toBeTruthy();
    expect(document.body.textContent).not.toContain("Invalid");
    expect(screen.getByRole("img", { name: "Foto 1 do relato de data indisponível" })).toBeTruthy();
  });
});

describe("rotuloOrigem", () => {
  it("maps each origin", () => {
    expect(rotuloOrigem(ocorrencia({ origem: "AUTOMATICA" }))).toBe("Agrupada automaticamente");
    expect(rotuloOrigem(ocorrencia({ origem: "REVISAO", revisadaPor: "Ana" }))).toBe(
      "Confirmada na revisão por Ana",
    );
    expect(rotuloOrigem(ocorrencia({ origem: "REVISAO" }))).toBe("Confirmada na revisão");
    expect(rotuloOrigem(ocorrencia({ origem: "MANUAL" }))).toBeUndefined();
  });
});
