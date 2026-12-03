import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AbasSituacao } from "./AbasSituacao";
import { BuscaDemanda } from "./BuscaDemanda";
import { CarregandoFila } from "./CarregandoFila";
import { ErroDaFila } from "./ErroDaFila";
import { FiltrosFila } from "./FiltrosFila";
import { Paginacao } from "./Paginacao";
import type { ParametrosFila } from "./parametros";

const mocks = vi.hoisted(() => ({ buscarDemanda: vi.fn() }));

vi.mock("./actions", () => ({ buscarDemanda: mocks.buscarDemanda }));

const BASE: ParametrosFila = { aba: "abertas", pagina: 1 };
const CATEGORIAS = [
  { id: 1, codigo: "BURACO", nome: "Buraco" },
  { id: 2, codigo: "ESGOTO", nome: "Esgoto" },
];

beforeEach(() => {
  mocks.buscarDemanda.mockReset();
});

describe("AbasSituacao", () => {
  it("marks the current tab, shows both totals and links to the other tab", () => {
    render(<AbasSituacao parametros={BASE} totais={{ abertas: 59, encerradas: 12 }} />);

    const atual = screen.getByRole("link", { name: /Não encerradas/ });
    const outra = screen.getByRole("link", { name: /Encerradas/ });
    expect(atual.getAttribute("aria-current")).toBe("page");
    expect(outra.getAttribute("aria-current")).toBeNull();
    expect(atual.textContent).toContain("59");
    expect(outra.textContent).toContain("12");
    expect(outra.getAttribute("href")).toBe("/demandas?aba=encerradas");
  });

  it("switching tab drops the situacao and the page but keeps the other filters", () => {
    render(
      <AbasSituacao
        parametros={{ aba: "abertas", situacao: "EM_ANDAMENTO", categoria: 2, q: "rua", pagina: 4 }}
        totais={{ abertas: 1, encerradas: 1 }}
      />,
    );

    expect(screen.getByRole("link", { name: /Encerradas/ }).getAttribute("href")).toBe(
      "/demandas?aba=encerradas&categoria=2&q=rua",
    );
    expect(screen.getByRole("link", { name: /Não encerradas/ }).getAttribute("href")).toBe(
      "/demandas?categoria=2&q=rua",
    );
  });
});

describe("FiltrosFila", () => {
  it("offers only the situacoes of the current tab, preselecting the current one", () => {
    render(
      <FiltrosFila
        parametros={{ aba: "encerradas", situacao: "REJEITADA", pagina: 1 }}
        categorias={CATEGORIAS}
        suportaBairro
      />,
    );

    const situacao = screen.getByLabelText("Situação") as HTMLSelectElement;
    expect(Array.from(situacao.options).map((o) => o.textContent)).toEqual([
      "Todas as situações",
      "Resolvida",
      "Rejeitada",
    ]);
    expect(situacao.value).toBe("REJEITADA");
  });

  it("lists the categories of the repository and preselects the current one", () => {
    render(
      <FiltrosFila parametros={{ ...BASE, categoria: 2 }} categorias={CATEGORIAS} suportaBairro={false} />,
    );

    const categoria = screen.getByLabelText("Categoria") as HTMLSelectElement;
    expect(Array.from(categoria.options).map((o) => o.textContent)).toEqual(["Todas as categorias", "Buraco", "Esgoto"]);
    expect(categoria.value).toBe("2");
  });

  it("hides bairro when unsupported and shows it, filled, when supported", () => {
    const { rerender } = render(
      <FiltrosFila parametros={{ ...BASE, bairro: "Centro" }} categorias={[]} suportaBairro={false} />,
    );
    expect(screen.queryByLabelText("Bairro")).toBeNull();

    rerender(<FiltrosFila parametros={{ ...BASE, bairro: "Centro" }} categorias={[]} suportaBairro />);
    expect((screen.getByLabelText("Bairro") as HTMLInputElement).value).toBe("Centro");
  });

  it("is a GET form to /demandas that carries the tab and the search text", () => {
    render(
      <FiltrosFila parametros={{ aba: "encerradas", q: "rua", pagina: 3 }} categorias={[]} suportaBairro={false} />,
    );

    const form = screen.getByRole("form", { name: "Filtros" });
    expect(form.getAttribute("method")).toBe("get");
    expect(form.getAttribute("action")).toBe("/demandas");
    expect((form.querySelector("input[name=aba]") as HTMLInputElement).value).toBe("encerradas");
    expect((form.querySelector("input[name=q]") as HTMLInputElement).value).toBe("rua");
    expect(form.querySelector("input[name=pagina]")).toBeNull();
    expect(form.querySelector("input[name=literal]")).toBeNull();
  });
});

describe("Paginacao", () => {
  it("renders nothing when everything fits on one page", () => {
    const { container } = render(<Paginacao parametros={BASE} total={50} tamanho={50} />);

    expect(container.textContent).toBe("");
  });

  it("on the first page, 'Anterior' is not a link and 'Próxima' goes to page 2", () => {
    render(<Paginacao parametros={{ ...BASE, categoria: 1 }} total={120} tamanho={50} />);

    expect(screen.queryByRole("link", { name: "Anterior" })).toBeNull();
    expect(screen.getByText("Anterior").getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByRole("link", { name: "Próxima" }).getAttribute("href")).toBe(
      "/demandas?categoria=1&pagina=2",
    );
    expect(screen.getByText("Página 1 de 3")).toBeTruthy();
  });

  it("in the middle both links exist; page 1 leaves 'pagina' out of the URL", () => {
    render(<Paginacao parametros={{ ...BASE, pagina: 2 }} total={120} tamanho={50} />);

    expect(screen.getByRole("link", { name: "Anterior" }).getAttribute("href")).toBe("/demandas");
    expect(screen.getByRole("link", { name: "Próxima" }).getAttribute("href")).toBe("/demandas?pagina=3");
  });

  it("does not offer a page past the offset limit and says why", () => {
    render(<Paginacao parametros={{ ...BASE, pagina: 201 }} total={20_000} tamanho={50} />);

    expect(screen.getByText("Página 201 de 201")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Próxima" })).toBeNull();
    expect(screen.getByText(/A fila mostra até 10050 demandas/)).toBeTruthy();
  });

  it("shows no limit note when every page is reachable", () => {
    render(<Paginacao parametros={BASE} total={10_050} tamanho={50} />);

    expect(screen.getByText("Página 1 de 201")).toBeTruthy();
    expect(screen.queryByText(/A fila mostra até/)).toBeNull();
  });

  it("on the last page, 'Próxima' is not a link", () => {
    render(<Paginacao parametros={{ ...BASE, pagina: 3 }} total={120} tamanho={50} />);

    expect(screen.queryByRole("link", { name: "Próxima" })).toBeNull();
    expect(screen.getByText("Próxima").getAttribute("aria-disabled")).toBe("true");
  });
});

describe("ErroDaFila", () => {
  it("for an expired session offers a plain link to end it, not a retry", () => {
    render(<ErroDaFila mensagem="Sua sessão expirou. Entre novamente." reentrar />);

    const alerta = screen.getByRole("alert");
    expect(alerta.textContent).toContain("Sua sessão expirou. Entre novamente.");
    expect(within(alerta).queryByRole("button", { name: "Tentar novamente" })).toBeNull();
    const link = within(alerta).getByRole("link", { name: "Entrar novamente" });
    expect(link.getAttribute("href")).toBe("/sessao/expirada");
    // a plain anchor: a next/link would prefetch the route and log the user out
    expect(link.tagName).toBe("A");
  });

  it("shows the app-owned message and a retry button that reloads", async () => {
    const recarregar = vi.fn();
    vi.stubGlobal("location", { ...window.location, reload: recarregar });
    try {
      render(<ErroDaFila mensagem="Sem conexão com o servidor. Tente novamente." />);

      const alerta = screen.getByRole("alert");
      expect(alerta.textContent).toContain("Sem conexão com o servidor. Tente novamente.");
      await userEvent.setup().click(within(alerta).getByRole("button", { name: "Tentar novamente" }));

      expect(recarregar).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("CarregandoFila", () => {
  it("announces the loading state once and keeps the page heading", () => {
    render(<CarregandoFila />);

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Fila de demandas");
    expect(screen.getByRole("status").textContent).toBe("Carregando as demandas…");
  });
});

describe("BuscaDemanda", () => {
  it("does not promise an address search when the repository has no address", () => {
    render(<BuscaDemanda parametros={BASE} buscaPorEndereco={false} />);

    const campo = screen.getByRole("searchbox") as HTMLInputElement;
    expect(campo.getAttribute("aria-label")).toBe("Buscar por código, protocolo ou número da demanda");
    expect(campo.placeholder).toBe("Código, protocolo ou número");
  });

  it("keeps the address in the labels by default (demo)", () => {
    render(<BuscaDemanda parametros={BASE} />);

    expect((screen.getByRole("searchbox") as HTMLInputElement).placeholder).toBe(
      "Código, protocolo ou endereço",
    );
  });

  it("is a labelled search with the current text, and carries the filters as hidden fields", () => {
    render(
      <BuscaDemanda
        parametros={{ aba: "encerradas", situacao: "RESOLVIDA", categoria: 2, bairro: "Centro", q: "rua", pagina: 5 }}
      />,
    );

    const form = screen.getByRole("search", { name: "Buscar demanda" });
    expect((screen.getByRole("searchbox") as HTMLInputElement).value).toBe("rua");
    const escondidos = Array.from(form.querySelectorAll("input[type=hidden]")).map(
      (i) => `${(i as HTMLInputElement).name}=${(i as HTMLInputElement).value}`,
    );
    expect(escondidos).toEqual(["aba=encerradas", "situacao=RESOLVIDA", "categoria=2", "bairro=Centro"]);
  });

  it("submits the typed text to the Server Action", async () => {
    mocks.buscarDemanda.mockResolvedValue({ tipo: "inicial" });
    const user = userEvent.setup();
    render(<BuscaDemanda parametros={BASE} />);

    await user.type(screen.getByRole("searchbox"), "RPR-7K2M-Q9XT");
    await user.click(screen.getByRole("button", { name: "Buscar" }));

    expect(mocks.buscarDemanda).toHaveBeenCalledTimes(1);
    const dados = mocks.buscarDemanda.mock.calls[0]![1] as FormData;
    expect(dados.get("q")).toBe("RPR-7K2M-Q9XT");
  });

  it("shows the message of the action as an alert tied to the field, keeping the text", async () => {
    mocks.buscarDemanda.mockResolvedValue({
      tipo: "erro",
      mensagem: "Nenhuma demanda para este código.",
      q: "7K2MQ9XT",
    });
    const user = userEvent.setup();
    render(<BuscaDemanda parametros={BASE} />);

    await user.type(screen.getByRole("searchbox"), "7K2MQ9XT");
    await user.click(screen.getByRole("button", { name: "Buscar" }));

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toBe("Nenhuma demanda para este código.");
    const campo = screen.getByRole("searchbox") as HTMLInputElement;
    expect(campo.getAttribute("aria-invalid")).toBe("true");
    expect(campo.getAttribute("aria-describedby")).toBe(alerta.id);
    expect(campo.value).toBe("7K2MQ9XT");
  });

  it("starts over when the URL parameters change: no stale error, no stale text", async () => {
    mocks.buscarDemanda.mockResolvedValue({
      tipo: "erro",
      mensagem: "Nenhuma demanda para este código.",
      q: "7K2MQ9XT",
    });
    const user = userEvent.setup();
    const { rerender } = render(<BuscaDemanda parametros={BASE} />);

    await user.type(screen.getByRole("searchbox"), "7K2MQ9XT");
    await user.click(screen.getByRole("button", { name: "Buscar" }));
    await screen.findByRole("alert");

    rerender(<BuscaDemanda parametros={{ ...BASE, aba: "encerradas", q: "rua" }} />);

    expect(screen.queryByRole("alert")).toBeNull();
    const campo = screen.getByRole("searchbox") as HTMLInputElement;
    expect(campo.value).toBe("rua");
    expect(campo.getAttribute("aria-invalid")).toBeNull();
  });
});
