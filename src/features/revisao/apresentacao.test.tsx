import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { CandidataRevisao, OcorrenciaEmRevisao } from "@/server/painel/dominio";

import { CandidataCard, DICA_DESCRICAO } from "./CandidataCard";
import { NovaOcorrencia } from "./NovaOcorrencia";
import { percentual, SinaisSemelhanca, textoDeLocalizacao } from "./SinaisSemelhanca";

const BURACO = { id: 1, codigo: "BURACO", nome: "Buraco" };

function candidata(extra: Partial<CandidataRevisao> = {}): CandidataRevisao {
  return {
    demanda: {
      id: 12,
      categoria: BURACO,
      status: "EM_ANDAMENTO",
      relatos: 3,
      criadoEm: "2026-11-01T10:00:00Z",
      endereco: "Rua A, 10",
      numeroProtocolo: "SMMU 2026/000001",
    },
    scoreLocalizacao: 0.874,
    scoreImagem: 0.5,
    scoreDescricao: undefined,
    scoreFinal: 0.8,
    distanciaMetros: 20.4,
    raioMetros: 40,
    imagens: [],
    ...extra,
  };
}

function ocorrencia(extra: Partial<OcorrenciaEmRevisao> = {}): OcorrenciaEmRevisao {
  return {
    id: 5,
    criadoEm: "2026-11-20T15:05:00Z",
    descricao: "Buraco grande <b>na</b> esquina",
    identificada: true,
    imagens: [{ id: "5-1" }],
    precisaoGps: 7.4,
    codigoRastreio: "7K2MQ9XT",
    categoria: BURACO,
    endereco: "Rua B, 2",
    ...extra,
  };
}

describe("percentual", () => {
  it.each([
    [0.874, 87],
    [0, 0],
    [1, 100],
    [0.005, 1],
    [1.7, 100],
    [-0.4, 0],
  ])("%s is %s%%", (score, esperado) => {
    expect(percentual(score)).toBe(esperado);
  });

  it.each([undefined, Number.NaN, Number.POSITIVE_INFINITY])("%s is missing", (score) => {
    expect(percentual(score)).toBeUndefined();
  });
});

describe("textoDeLocalizacao", () => {
  it("says inside the radius up to and including the radius", () => {
    expect(textoDeLocalizacao(20.4, 40)).toBe("A 20 m, dentro do raio de 40 m");
    expect(textoDeLocalizacao(40, 40)).toBe("A 40 m, dentro do raio de 40 m");
  });

  it("says outside the radius beyond it", () => {
    expect(textoDeLocalizacao(41, 40)).toBe("A 41 m, fora do raio de 40 m");
  });
});

describe("CandidataCard", () => {
  it("shows id as a link, category, address, status, reports, days open and protocol", () => {
    render(<CandidataCard candidata={candidata()} dias={5} />);

    expect(screen.getByRole("link", { name: "Demanda 12" }).getAttribute("href")).toBe("/demandas/12");
    const cartao = screen.getByRole("article", { name: "Candidata: demanda 12" });
    expect(cartao.textContent).toContain("Buraco");
    expect(cartao.textContent).toContain("Rua A, 10");
    expect(cartao.textContent).toContain("Em andamento");
    expect(cartao.textContent).toContain("3 relatos");
    expect(cartao.textContent).toContain("Em aberto: 5 dias");
    expect(cartao.textContent).toContain("SMMU 2026/000001");
  });

  it("puts the queue's address (street, neighbourhood) and the distance in one Local cell", () => {
    const base = candidata();
    render(
      <CandidataCard candidata={{ ...base, demanda: { ...base.demanda, bairro: "Centro" } }} dias={5} />,
    );

    const local = screen.getByText("Local").parentElement as HTMLElement;
    expect(local.textContent).toBe("LocalRua A, 10CentroA 20 m, dentro do raio de 40 m");
    expect(screen.queryByText("Distância")).toBeNull();
  });

  it("falls back for a missing address, protocol and creation date", () => {
    const sem = candidata();
    render(
      <CandidataCard
        candidata={{ ...sem, demanda: { ...sem.demanda, endereco: undefined, numeroProtocolo: undefined } }}
        dias={undefined}
      />,
    );

    expect(screen.getByText("Endereço indisponível")).toBeTruthy();
    expect(screen.getByText("Não informado")).toBeTruthy();
    expect(screen.getByText("Data de abertura indisponível")).toBeTruthy();
    expect(screen.getByText("Descrição indisponível")).toBeTruthy();
    expect(screen.queryByRole("button", { name: DICA_DESCRICAO })).toBeNull();
  });

  it("shows the original report as the description, as text, never as HTML (regression: the row was empty)", () => {
    render(<CandidataCard candidata={candidata({ descricao: "Buraco <b>fundo</b> perto da escola" })} dias={1} />);

    expect(screen.getByText("Buraco <b>fundo</b> perto da escola", { exact: false })).toBeTruthy();
    // Its origin is a tooltip at the end of the text, a button named by it (owner, 2026-12-07).
    const dica = screen.getByRole("button", { name: DICA_DESCRICAO });
    expect(dica.closest("p")?.textContent).toContain("Buraco <b>fundo</b> perto da escola");
    expect(screen.queryByText("Do primeiro relato da demanda")).toBeNull();
    expect(screen.queryByText("Descrição indisponível")).toBeNull();
    // The card's own <b> (category name) is fine; the citizen's markup must not become one.
    expect([...document.querySelectorAll("b")].some((b) => b.textContent === "fundo")).toBe(false);
  });

  it("shows the four signals as whole percentages with text, and 'Sem dado' for a missing one", () => {
    render(<SinaisSemelhanca candidata={candidata()} />);

    const sinais = screen.getByRole("list", { name: "Sinais de semelhança" });
    const itens = within(sinais).getAllByRole("listitem");
    expect(itens.map((i) => i.textContent)).toEqual([
      "Localização87%A 20 m, dentro do raio de 40 m",
      "Imagem50%",
      "DescriçãoSem dado",
      "Semelhança combinada80%",
    ]);
  });

  it("shows at most 2 photos and says there are more, with no number", () => {
    render(
      <CandidataCard
        candidata={candidata({ imagens: [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }] })}
        dias={0}
      />,
    );

    expect(screen.getAllByRole("button", { name: /Ampliar foto/ })).toHaveLength(2);
    expect(screen.getByText(/^Mais /).textContent).toBe("Mais fotos");
  });

  it("says 'Mais fotos' for one hidden photo and nothing for two or fewer", () => {
    const { rerender } = render(
      <CandidataCard candidata={candidata({ imagens: [{ id: "a" }, { id: "b" }, { id: "c" }] })} dias={0} />,
    );
    expect(screen.getByText(/^Mais /).textContent).toBe("Mais fotos");

    rerender(<CandidataCard candidata={candidata({ imagens: [{ id: "a" }, { id: "b" }] })} dias={0} />);
    expect(screen.queryByText(/^Mais /)).toBeNull();

    rerender(<CandidataCard candidata={candidata({ imagens: [] })} dias={0} />);
    expect(screen.queryByRole("button", { name: /Ampliar foto/ })).toBeNull();
  });
});

describe("NovaOcorrencia", () => {
  it("shows the code as RPR-XXXX-XXXX, category, address, author, date and GPS precision", () => {
    render(<NovaOcorrencia ocorrencia={ocorrencia()} />);

    const coluna = screen.getByRole("region", { name: "Nova ocorrência" });
    expect(coluna.textContent).toContain("RPR-7K2M-Q9XT");
    expect(coluna.textContent).toContain("Buraco");
    expect(coluna.textContent).toContain("Rua B, 2");
    expect(coluna.textContent).toContain("Relato com conta");
    expect(coluna.textContent).toContain("20/11/2026 12:05");
    expect(coluna.textContent).toContain("GPS ±7 m");
    expect(screen.getByRole("button", { name: /Ampliar foto 1/ })).toBeTruthy();
  });

  it("shows the occurrence's street and neighbourhood above the GPS precision", () => {
    render(<NovaOcorrencia ocorrencia={ocorrencia({ endereco: "Rua Sepé", bairro: "Centro" })} comparacao />);

    const local = screen.getByText("Local").parentElement as HTMLElement;
    expect(local.textContent).toBe("LocalRua SepéCentroGPS ±7 m");
  });

  it("renders the description as text, never as HTML", () => {
    render(<NovaOcorrencia ocorrencia={ocorrencia()} />);

    expect(screen.getByText("Buraco grande <b>na</b> esquina")).toBeTruthy();
    expect(document.querySelector("b")).toBeNull();
  });

  it("falls back for a missing address and GPS, shows an anonymous author and hides a non-canonical code", () => {
    render(
      <NovaOcorrencia
        ocorrencia={ocorrencia({
          endereco: undefined,
          precisaoGps: undefined,
          identificada: false,
          codigoRastreio: "codigo-estranho",
          imagens: [],
        })}
      />,
    );

    const coluna = screen.getByRole("region", { name: "Nova ocorrência" });
    expect(coluna.textContent).toContain("Endereço indisponível");
    expect(coluna.textContent).toContain("Relato anônimo");
    expect(coluna.textContent).not.toContain("GPS");
    expect(coluna.textContent).toContain("Código indisponível");
    expect(coluna.textContent).not.toContain("codigo-estranho");
    expect(screen.queryByRole("button", { name: /Ampliar foto/ })).toBeNull();
  });
});
