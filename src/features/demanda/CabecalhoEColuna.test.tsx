import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { DemandaDetalhe } from "@/server/painel/dominio";

const mocks = vi.hoisted(() => ({ enderecoAproximado: vi.fn() }));

vi.mock("@/features/mapa/geocodificacao", () => ({ enderecoAproximado: mocks.enderecoAproximado }));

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
  it("titles the demanda by its number, with status, category, indicators and the official protocol", () => {
    render(
      <CabecalhoDemanda
        demanda={demanda({ endereco: "Rua A, 10", bairro: "Centro", numeroProtocolo: "2026/123", status: "EM_ANDAMENTO" })}
        agora={AGORA}
      />,
    );

    // The trail lives in the top bar of the shell (BarraDoTopo), not in the header.
    expect(screen.queryByRole("navigation", { name: "Trilha" })).toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: "Demanda 42" }).textContent).toBe("Demanda #42");
    expect(screen.getByText("Em andamento")).toBeTruthy();
    const indicadores = within(screen.getByRole("list", { name: "Indicadores" })).getAllByRole("listitem");
    expect(indicadores[0]?.textContent).toBe("Categoria:Buraco");
    expect(screen.getByText("relatos independentes")).toBeTruthy();
    expect(screen.getByText("10 dias em aberto, desde 12 nov")).toBeTruthy();
    expect(screen.getByText("2026/123")).toBeTruthy();
    // The address is in the side card now (RaioAgrupamento).
    expect(screen.queryByText(/Rua A, 10/)).toBeNull();
    expect(screen.queryByText("Demanda encerrada.")).toBeNull();
  });

  it("falls back to 'Sem protocolo oficial' and the singular", () => {
    render(<CabecalhoDemanda demanda={demanda({ relatos: 1 })} agora={AGORA} />);

    expect(screen.getByText("Sem protocolo oficial")).toBeTruthy();
    expect(screen.getByText("relato independente")).toBeTruthy();
  });

  it("a closed demanda says so", () => {
    render(<CabecalhoDemanda demanda={demanda({ status: "RESOLVIDA", encerradoEm: "2026-11-20T15:00:00Z" })} agora={AGORA} />);

    expect(screen.getByText("Demanda encerrada.")).toBeTruthy();
    expect(screen.getByText("Encerrada em 20 nov")).toBeTruthy();
  });

  it("a closed demanda says when, by whom and with which protocol it was closed (C9)", () => {
    render(
      <CabecalhoDemanda
        demanda={demanda({
          status: "RESOLVIDA",
          encerradoEm: "2026-11-20T15:00:00Z",
          numeroProtocolo: "OBRAS 2026/0151",
          historico: [
            { status: "ABERTA", em: "2026-11-12T15:00:00Z" },
            { status: "EM_ANDAMENTO", em: "2026-11-13T15:00:00Z", gestorNome: "Bia" },
            { status: "RESOLVIDA", em: "2026-11-20T15:00:00Z", gestorNome: "Ana Souza" },
          ],
        })}
        agora={AGORA}
      />,
    );

    const titulo = screen.getByText("Demanda encerrada.");
    expect(titulo.id).toBe("aviso-demanda-encerrada");
    expect(titulo.parentElement?.textContent).toBe(
      "Demanda encerrada. Resolvida em 20/11/2026 12:00, por Ana Souza, com o protocolo OBRAS 2026/0151. Unir, separar e corrigir categoria ficam indisponíveis; para mudar algo, reabra a demanda.",
    );
  });

  it("the closed notice leaves out what the history does not know (C9)", () => {
    render(<CabecalhoDemanda demanda={demanda({ status: "REJEITADA" })} agora={AGORA} />);

    expect(screen.getByText("Demanda encerrada.").parentElement?.textContent).toBe(
      "Demanda encerrada. Rejeitada. Unir, separar e corrigir categoria ficam indisponíveis; para mudar algo, reabra a demanda.",
    );
  });

  it("an open demanda without protocol explains why 'Em andamento' asks for one (C10)", () => {
    render(<CabecalhoDemanda demanda={demanda()} agora={AGORA} />);

    expect(
      screen.getByText(
        "Para colocar esta demanda em andamento, registre o protocolo oficial do órgão responsável.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText("Demanda encerrada.")).toBeNull();
  });

  it("the protocol note is absent with a protocol, in andamento and when closed (C10)", () => {
    const frase = /registre o protocolo oficial/;
    const { rerender } = render(
      <CabecalhoDemanda demanda={demanda({ numeroProtocolo: "2026/1" })} agora={AGORA} />,
    );
    expect(screen.queryByText(frase)).toBeNull();

    rerender(<CabecalhoDemanda demanda={demanda({ status: "EM_ANDAMENTO" })} agora={AGORA} />);
    expect(screen.queryByText(frase)).toBeNull();

    rerender(<CabecalhoDemanda demanda={demanda({ status: "RESOLVIDA" })} agora={AGORA} />);
    expect(screen.queryByText(frase)).toBeNull();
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
    expect(screen.queryByText("Coordenadas aproximadas")).toBeNull();
  });

  it("shows the backend's approximate address above the coordinates: street, then neighbourhood", () => {
    mocks.enderecoAproximado.mockClear();
    render(
      <RaioAgrupamento
        metros={50}
        coordenadas={{ latitude: -29.75, longitude: -50.01 }}
        endereco="Rua Tibiriçá"
        bairro="Zona Norte, Capão da Canoa"
        tiles={{ tipo: "osm" }}
      />,
    );

    const rotulo = screen.getByText("Endereço aproximado");
    expect(rotulo.getAttribute("title")).toMatch(/arredondada em cerca de 55 m/);
    expect(screen.getByText("Rua Tibiriçá")).toBeTruthy();
    expect(screen.getByText("Zona Norte, Capão da Canoa")).toBeTruthy();
    // Above the coordinates, and no browser lookup when the backend has the address.
    expect(rotulo.compareDocumentPosition(screen.getByText("Coordenadas aproximadas")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(mocks.enderecoAproximado).not.toHaveBeenCalled();
  });

  it("looks up the approximate address of the point when the backend has none", async () => {
    mocks.enderecoAproximado.mockResolvedValue({ via: "Rua Sepé", regiao: "Centro, Capão da Canoa" });
    render(<RaioAgrupamento metros={50} coordenadas={{ latitude: -29.75, longitude: -50.01 }} tiles={{ tipo: "osm" }} />);

    expect(await screen.findByText("Rua Sepé")).toBeTruthy();
    expect(screen.getByText("Centro, Capão da Canoa")).toBeTruthy();
    expect(mocks.enderecoAproximado).toHaveBeenCalledWith(-29.75, -50.01, { tipo: "osm" });
  });

  it("says 'Endereço indisponível' without an address and without a point", () => {
    render(<RaioAgrupamento metros={50} />);

    expect(screen.getByText("Endereço indisponível")).toBeTruthy();
  });

  it("shows the point's coordinates with a copy button", () => {
    render(<RaioAgrupamento metros={50} coordenadas={{ latitude: -29.746_123, longitude: -50.012_345 }} />);

    expect(screen.getByText("Coordenadas aproximadas")).toBeTruthy();
    expect(screen.getByText("-29.74612, -50.01235")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Copiar as coordenadas" })).toBeTruthy();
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
