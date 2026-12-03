import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { DemandaDetalhe } from "@/server/painel/dominio";

import { CabecalhoDemanda, estaEncerrada, textoPeriodo } from "./CabecalhoDemanda";
import {
  CicloDeVida,
  etapasDoCiclo,
  HistoricoSituacao,
  RaioAgrupamento,
  UnioesDemanda,
} from "./ColunaLateral";

const AGORA = new Date("2026-11-22T15:00:00Z");

function demanda(extra: Partial<DemandaDetalhe> = {}): DemandaDetalhe {
  return {
    id: 42,
    categoria: { id: 1, codigo: "BURACO", nome: "Buraco" },
    status: "ABERTA",
    relatos: 3,
    criadoEm: "2026-11-12T15:00:00Z",
    raioAgrupamentoMetros: 40,
    historico: [],
    unioes: [],
    transicoesPermitidas: ["EM_ANDAMENTO"],
    versao: "v-secreta-1",
    totalOcorrencias: 3,
    ...extra,
  };
}

describe("textoPeriodo", () => {
  it("counts the days open since the creation day", () => {
    expect(textoPeriodo(demanda(), AGORA)).toBe("10 dias em aberto, desde 12 nov");
  });

  it("handles today and one day", () => {
    expect(textoPeriodo(demanda({ criadoEm: "2026-11-22T10:00:00Z" }), AGORA)).toBe("Aberta hoje, desde 22 nov");
    expect(textoPeriodo(demanda({ criadoEm: "2026-11-21T10:00:00Z" }), AGORA)).toBe("1 dia em aberto, desde 21 nov");
  });

  it("a closed demanda says when it ended", () => {
    expect(
      textoPeriodo(demanda({ status: "RESOLVIDA", encerradoEm: "2026-11-20T15:00:00Z" }), AGORA),
    ).toBe("Encerrada em 20 nov");
  });

  it("closed by status without a date, or an invalid date, never shows 'Invalid Date'", () => {
    expect(textoPeriodo(demanda({ status: "REJEITADA" }), AGORA)).toBe("Encerrada");
    expect(textoPeriodo(demanda({ criadoEm: "lixo" }), AGORA)).toBe("Data de abertura indisponível");
  });
});

describe("estaEncerrada", () => {
  it("is true for a terminal status or for encerradoEm", () => {
    expect(estaEncerrada(demanda())).toBe(false);
    expect(estaEncerrada(demanda({ status: "RESOLVIDA" }))).toBe(true);
    expect(estaEncerrada(demanda({ encerradoEm: "2026-11-20T15:00:00Z" }))).toBe(true);
  });
});

describe("CabecalhoDemanda", () => {
  it("shows breadcrumb, category, status, address, indicators and the official protocol", () => {
    render(
      <CabecalhoDemanda
        demanda={demanda({ endereco: "Rua A, 10", bairro: "Centro", numeroProtocolo: "2026/123", status: "EM_ANDAMENTO" })}
        agora={AGORA}
      />,
    );

    const trilha = screen.getByRole("navigation", { name: "Trilha" });
    expect(within(trilha).getByRole("link", { name: "Fila de demandas" }).getAttribute("href")).toBe("/demandas");
    expect(within(trilha).getByText("Demanda 42").getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Buraco");
    expect(screen.getByText("Em andamento")).toBeTruthy();
    expect(screen.getByText("Rua A, 10 – Centro")).toBeTruthy();
    expect(screen.getByText("relatos independentes")).toBeTruthy();
    expect(screen.getByText("10 dias em aberto, desde 12 nov")).toBeTruthy();
    expect(screen.getByText("2026/123")).toBeTruthy();
    expect(screen.queryByText("Demanda encerrada.")).toBeNull();
  });

  it("falls back to 'Endereço indisponível' and 'Não informado'", () => {
    render(<CabecalhoDemanda demanda={demanda({ relatos: 1 })} agora={AGORA} />);

    expect(screen.getByText("Endereço indisponível")).toBeTruthy();
    expect(screen.getByText("Não informado")).toBeTruthy();
    expect(screen.getByText("relato independente")).toBeTruthy();
  });

  it("a closed demanda says so", () => {
    render(<CabecalhoDemanda demanda={demanda({ status: "RESOLVIDA", encerradoEm: "2026-11-20T15:00:00Z" })} agora={AGORA} />);

    expect(screen.getByText("Demanda encerrada.")).toBeTruthy();
    expect(screen.getByText("Encerrada em 20 nov")).toBeTruthy();
  });

  it("does not render the concurrency token or the allowed transitions", () => {
    render(<CabecalhoDemanda demanda={demanda()} agora={AGORA} />);

    expect(document.body.innerHTML).not.toContain("v-secreta-1");
  });
});

describe("CicloDeVida", () => {
  it("marks the current stage with text and aria-current", () => {
    render(<CicloDeVida status="EM_ANDAMENTO" />);

    const itens = screen.getAllByRole("listitem");
    expect(itens.map((i) => i.textContent)).toEqual([
      "Aberta",
      "Em andamento (atual)Atual",
      "Resolvida ou rejeitadaEncerra a demanda",
    ]);
    expect(itens[1]?.getAttribute("aria-current")).toBe("step");
  });

  it("ends in Rejeitada for a rejected demanda and in Resolvida otherwise", () => {
    expect(etapasDoCiclo("REJEITADA")).toEqual(["ABERTA", "EM_ANDAMENTO", "REJEITADA"]);
    expect(etapasDoCiclo("ABERTA")).toEqual(["ABERTA", "EM_ANDAMENTO", "RESOLVIDA"]);
  });
});

describe("HistoricoSituacao", () => {
  it("shows status, date and who made the change, or 'pelo sistema'", () => {
    render(
      <HistoricoSituacao
        historico={[
          { status: "ABERTA", em: "2026-11-12T15:00:00Z" },
          { status: "EM_ANDAMENTO", em: "2026-11-13T15:00:00Z", gestorNome: "Ana" },
        ]}
      />,
    );

    expect(screen.getByText("12/11/2026 12:00 · pelo sistema")).toBeTruthy();
    expect(screen.getByText("13/11/2026 12:00 · por Ana")).toBeTruthy();
  });

  it("shows the reopening reason under its event only, as plain text", () => {
    render(
      <HistoricoSituacao
        historico={[
          { status: "RESOLVIDA", em: "2026-11-12T15:00:00Z" },
          {
            status: "ABERTA",
            statusAnterior: "RESOLVIDA",
            em: "2026-11-13T15:00:00Z",
            gestorNome: "Ana",
            motivo: '<img src=x onerror="alert(1)"> voltou',
          },
        ]}
      />,
    );

    const itens = screen.getAllByRole("listitem");
    expect(itens[0]?.textContent).not.toContain("Motivo da reabertura");
    expect(itens[1]?.textContent).toContain(
      'Motivo da reabertura: <img src=x onerror="alert(1)"> voltou',
    );
    expect(document.querySelector("img")).toBeNull();
  });

  it("says there is no change yet when the history is empty", () => {
    render(<HistoricoSituacao historico={[]} />);

    expect(screen.getByText("Sem alterações de situação.")).toBeTruthy();
  });
});

describe("RaioAgrupamento", () => {
  it("shows the radius in meters", () => {
    render(<RaioAgrupamento metros={40.4} />);

    expect(screen.getByRole("heading", { name: "Raio de agrupamento" })).toBeTruthy();
    expect(screen.getByText("40 m")).toBeTruthy();
  });
});

describe("UnioesDemanda", () => {
  it("renders nothing when no demanda was absorbed into this one", () => {
    const { container } = render(<UnioesDemanda unioes={[]} />);

    expect(container.innerHTML).toBe("");
    expect(screen.queryByRole("heading", { name: "Demandas unidas a esta" })).toBeNull();
  });

  it("lists each absorbed demanda with its id, protocol, date, time and manager", () => {
    render(
      <UnioesDemanda
        unioes={[
          { demandaId: 41, numeroProtocolo: "2026/041", em: "2026-11-21T10:00:00Z", gestorNome: "Maria Silva" },
          { demandaId: 39, em: "2026-11-22T13:30:00Z", gestorNome: "João" },
        ]}
      />,
    );

    expect(screen.getByRole("heading", { name: "Demandas unidas a esta" })).toBeTruthy();
    const itens = screen.getAllByRole("listitem");
    expect(itens.map((i) => i.textContent)).toEqual([
      "Demanda 41Protocolo 2026/04121/11/2026 07:00 · por Maria Silva",
      "Demanda 3922/11/2026 10:30 · por João",
    ]);
    expect(screen.getByText("Protocolo 2026/041")).toBeTruthy();
    expect(screen.getByText("21/11/2026 07:00 · por Maria Silva")).toBeTruthy();
  });

  it("shows 'Data indisponível' when the instant cannot be read", () => {
    render(<UnioesDemanda unioes={[{ demandaId: 41, em: "lixo", gestorNome: "Maria" }]} />);

    expect(screen.getByText("Data indisponível · por Maria")).toBeTruthy();
  });

  it("shows the names and protocols as plain text, with no link", () => {
    render(
      <UnioesDemanda
        unioes={[
          {
            demandaId: 41,
            numeroProtocolo: '<a href="https://exemplo.invalido">P</a>',
            em: "2026-11-21T10:00:00Z",
            gestorNome: '<img src=x onerror="alert(1)"> Ana',
          },
        ]}
      />,
    );

    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(document.querySelector("img")).toBeNull();
    expect(screen.getByText('Protocolo <a href="https://exemplo.invalido">P</a>')).toBeTruthy();
    expect(screen.getByText('21/11/2026 07:00 · por <img src=x onerror="alert(1)"> Ana')).toBeTruthy();
  });
});
