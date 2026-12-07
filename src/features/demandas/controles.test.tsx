import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AbasSituacao } from "./AbasSituacao";
import { BuscaDemanda } from "./BuscaDemanda";
import { CarregandoFila } from "./CarregandoFila";
import { ErroDaFila } from "./ErroDaFila";
import { FiltrosFila } from "./FiltrosFila";
import { Paginacao, paginasVisiveis } from "./Paginacao";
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
    expect(form.querySelector("input[name=tamanho]")).toBeNull();
  });

  it("keeps a chosen page size when the filters change", () => {
    render(<FiltrosFila parametros={{ ...BASE, tamanho: 25 }} categorias={[]} suportaBairro={false} />);

    const form = screen.getByRole("form", { name: "Filtros" });
    expect((form.querySelector("input[name=tamanho]") as HTMLInputElement).value).toBe("25");
  });
});

describe("Paginacao", () => {
  it("renders nothing when the whole queue fits in the smallest page size", () => {
    const { container } = render(<Paginacao parametros={BASE} total={10} tamanho={10} />);

    expect(container.textContent).toBe("");
  });

  it("keeps the size selector and the range when one page holds everything", () => {
    render(<Paginacao parametros={{ ...BASE, tamanho: 50 }} total={42} tamanho={50} />);

    expect((screen.getByLabelText("Exibir") as HTMLSelectElement).value).toBe("50");
    expect(screen.getByText("1–42").parentElement?.textContent).toBe("1–42 de 42");
    expect(screen.queryByRole("navigation", { name: "Paginação" })).toBeNull();
  });

  it("offers 10, 25, 50 and 100 per page, 10 by default", () => {
    render(<Paginacao parametros={BASE} total={55} tamanho={10} />);

    const seletor = screen.getByLabelText("Exibir") as HTMLSelectElement;
    expect([...seletor.options].map((opcao) => opcao.value)).toEqual(["10", "25", "50", "100"]);
    expect(seletor.value).toBe("10");
    expect(seletor.name).toBe("tamanho");
  });

  it("the size form keeps every filter but drops the page", () => {
    render(
      <Paginacao
        parametros={{ aba: "encerradas", situacao: "RESOLVIDA", categoria: 2, q: "rua", pagina: 3, tamanho: 25 }}
        total={200}
        tamanho={25}
      />,
    );

    const formulario = screen.getByRole("form", { name: "Itens por página" }) as HTMLFormElement;
    expect(formulario.getAttribute("method")).toBe("get");
    expect(formulario.getAttribute("action")).toBe("/demandas");
    expect(Object.fromEntries(new FormData(formulario))).toEqual({
      aba: "encerradas",
      situacao: "RESOLVIDA",
      categoria: "2",
      q: "rua",
      tamanho: "25",
    });
  });

  it("submits the size form when the size changes", async () => {
    const enviar = vi.spyOn(HTMLFormElement.prototype, "requestSubmit").mockImplementation(() => {});
    try {
      render(<Paginacao parametros={BASE} total={55} tamanho={10} />);

      await userEvent.setup().selectOptions(screen.getByLabelText("Exibir"), "25");

      expect(enviar).toHaveBeenCalledTimes(1);
    } finally {
      enviar.mockRestore();
    }
  });

  it("shows the range of the current page", () => {
    render(<Paginacao parametros={{ ...BASE, pagina: 6 }} total={55} tamanho={10} />);

    expect(screen.getByText("51–55").parentElement?.textContent).toBe("51–55 de 55");
  });

  it("on the first page, 'Anterior' is not a link and 'Próxima' goes to page 2", () => {
    render(<Paginacao parametros={{ ...BASE, categoria: 1 }} total={120} tamanho={50} />);

    expect(screen.queryByRole("link", { name: "Anterior" })).toBeNull();
    expect(screen.getByText("Anterior").getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByRole("link", { name: "Próxima" }).getAttribute("href")).toBe(
      "/demandas?categoria=1&pagina=2",
    );
  });

  it("in the middle both links exist; page 1 leaves 'pagina' out of the URL", () => {
    render(<Paginacao parametros={{ ...BASE, pagina: 2 }} total={120} tamanho={50} />);

    expect(screen.getByRole("link", { name: "Anterior" }).getAttribute("href")).toBe("/demandas");
    expect(screen.getByRole("link", { name: "Próxima" }).getAttribute("href")).toBe("/demandas?pagina=3");
  });

  it("links every page number and marks the current one", () => {
    render(<Paginacao parametros={{ ...BASE, pagina: 2, tamanho: 25 }} total={60} tamanho={25} />);

    const atual = screen.getByRole("link", { name: "Página 2" });
    expect(atual.getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "Página 1" }).getAttribute("aria-current")).toBeNull();
    // Regression: the current page carried both white and brand colors and rendered white on white.
    const classes = atual.className.split(" ");
    expect(classes).toEqual(expect.arrayContaining(["bg-brand", "text-white"]));
    expect(classes).not.toContain("bg-white");
    expect(classes).not.toContain("text-ink");
    expect(screen.getByRole("link", { name: "Página 3" }).getAttribute("href")).toBe(
      "/demandas?pagina=3&tamanho=25",
    );
  });

  it("collapses far pages into a gap", () => {
    render(<Paginacao parametros={{ ...BASE, pagina: 10 }} total={200} tamanho={10} />);

    const numeros = within(screen.getByRole("navigation", { name: "Paginação" }))
      .getAllByRole("link", { name: /^Página / })
      .map((link) => link.textContent);
    expect(numeros).toEqual(["1", "9", "10", "11", "20"]);
  });

  it("does not offer a page past the offset limit and says why", () => {
    render(<Paginacao parametros={{ ...BASE, pagina: 201 }} total={20_000} tamanho={50} />);

    expect(screen.getByRole("link", { name: "Página 201" }).getAttribute("aria-current")).toBe("page");
    expect(screen.queryByRole("link", { name: "Próxima" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Página 202" })).toBeNull();
    expect(screen.getByText(/A fila mostra até 10050 demandas/)).toBeTruthy();
  });

  it("shows no limit note when every page is reachable", () => {
    render(<Paginacao parametros={BASE} total={10_050} tamanho={50} />);

    expect(screen.getByRole("link", { name: "Página 201" })).toBeTruthy();
    expect(screen.queryByText(/A fila mostra até/)).toBeNull();
  });

  it("on the last page, 'Próxima' is not a link", () => {
    render(<Paginacao parametros={{ ...BASE, pagina: 3 }} total={120} tamanho={50} />);

    expect(screen.queryByRole("link", { name: "Próxima" })).toBeNull();
    expect(screen.getByText("Próxima").getAttribute("aria-disabled")).toBe("true");
  });
});

describe("paginasVisiveis", () => {
  it.each([
    [1, 5, [1, 2, 3, 4, 5]],
    [4, 7, [1, 2, 3, 4, 5, 6, 7]],
    [1, 20, [1, 2, 3, 4, 5, "…", 20]],
    [4, 20, [1, 2, 3, 4, 5, "…", 20]],
    [5, 20, [1, "…", 4, 5, 6, "…", 20]],
    [10, 20, [1, "…", 9, 10, 11, "…", 20]],
    [17, 20, [1, "…", 16, 17, 18, 19, 20]],
    [20, 20, [1, "…", 16, 17, 18, 19, 20]],
  ])("page %i of %i shows %j", (atual, total, esperado) => {
    expect(paginasVisiveis(atual, total)).toEqual(esperado);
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
    expect(campo.placeholder).toBe("Código ou protocolo");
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

  it("carries a chosen page size as a hidden field", () => {
    render(<BuscaDemanda parametros={{ ...BASE, tamanho: 50 }} />);

    const form = screen.getByRole("search", { name: "Buscar demanda" });
    expect((form.querySelector("input[name=tamanho]") as HTMLInputElement).value).toBe("50");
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
