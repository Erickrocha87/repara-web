import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";

import { Button } from "./Button";
import { CategoriaBadge, CategoriaIcon } from "./CategoriaBadge";
import { Panel } from "./Panel";
import { LoadingRegion, Skeleton } from "./Skeleton";
import { StatusPill, rotuloSituacao } from "./StatusPill";
import { EmptyState, ErrorState } from "./States";
import { Table, Td, Th } from "./Table";
import { ToastRegion } from "./Toast";

describe("StatusPill", () => {
  it.each([
    ["ABERTA", "Aberta"],
    ["EM_ANDAMENTO", "Em andamento"],
    ["RESOLVIDA", "Resolvida"],
    ["REJEITADA", "Rejeitada"],
  ])("shows the text for %s", (status, label) => {
    render(<StatusPill status={status} />);

    expect(screen.getByText(label)).toBeTruthy();
    expect(rotuloSituacao(status)).toBe(label);
  });

  it("shows an unknown status as its own text", () => {
    render(<StatusPill status="ARQUIVADA" />);

    expect(screen.getByText("ARQUIVADA")).toBeTruthy();
    expect(rotuloSituacao("ARQUIVADA")).toBe("ARQUIVADA");
  });
});

describe("lookups are safe for prototype names", () => {
  it("StatusPill treats constructor as an unknown status", () => {
    render(<StatusPill status="constructor" />);

    expect(screen.getByText("constructor")).toBeTruthy();
    expect(rotuloSituacao("constructor")).toBe("constructor");
    expect(rotuloSituacao("__proto__")).toBe("__proto__");
  });

  it("CategoriaIcon treats constructor as an unknown codigo", () => {
    const { container } = render(<CategoriaIcon codigo="constructor" />);

    expect(container.firstElementChild?.className).toContain("text-ink-2");
  });
});

describe("CategoriaBadge", () => {
  it("shows the categoria name next to a decorative icon", () => {
    const { container } = render(<CategoriaBadge codigo="BURACO" nome="Buraco" />);

    expect(screen.getByText("Buraco")).toBeTruthy();
    expect(container.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("uses the neutral style for an unknown codigo", () => {
    const { container } = render(<CategoriaIcon codigo="NOVA" />);

    expect(container.firstElementChild?.className).toContain("text-ink-2");
  });

  it("is decorative without titulo and named with titulo", () => {
    const { rerender } = render(<CategoriaIcon codigo="BURACO" />);
    expect(screen.queryByRole("img")).toBeNull();

    rerender(<CategoriaIcon codigo="BURACO" titulo="Buraco" />);
    expect(screen.getByRole("img", { name: "Buraco" })).toBeTruthy();
  });

  it("uses the categoria color for a known codigo", () => {
    const { container } = render(<CategoriaIcon codigo="ESGOTO" />);

    expect(container.firstElementChild?.className).toContain("text-categoria-esgoto-fg");
  });
});

describe("Button", () => {
  it("defaults to type button", () => {
    render(<Button>Salvar</Button>);

    expect(screen.getByRole("button", { name: "Salvar" }).getAttribute("type")).toBe("button");
  });

  it("stays focusable and busy while pending, ignores clicks and shows a status text", async () => {
    const onClick = vi.fn();
    render(
      <Button pending onClick={onClick}>
        Salvar
      </Button>,
    );
    const button = screen.getByRole("button", { name: /Salvar/ }) as HTMLButtonElement;

    await userEvent.click(button);

    expect(button.disabled).toBe(false);
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(button.getAttribute("aria-busy")).toBe("true");
    expect(button.textContent).toContain("Enviando…");
    expect(onClick).not.toHaveBeenCalled();
    button.focus();
    expect(document.activeElement).toBe(button);
  });

  it("softDisabled keeps focus, is aria-disabled and ignores clicks", async () => {
    const onClick = vi.fn();
    render(
      <Button softDisabled onClick={onClick}>
        Salvar
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Salvar" }) as HTMLButtonElement;

    await userEvent.click(button);

    expect(button.disabled).toBe(false);
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(button.getAttribute("aria-busy")).toBeNull();
    expect(onClick).not.toHaveBeenCalled();
    button.focus();
    expect(document.activeElement).toBe(button);
  });

  it("calls onClick when enabled", async () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Ok</Button>);

    await userEvent.click(screen.getByRole("button", { name: "Ok" }));

    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe("Panel", () => {
  it("names the region by its heading", () => {
    render(<Panel title="Histórico de situação">conteúdo</Panel>);

    expect(screen.getByRole("region", { name: "Histórico de situação" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: "Histórico de situação" })).toBeTruthy();
  });
});

describe("Skeleton and LoadingRegion", () => {
  it("announces loading once and hides the blocks", () => {
    render(
      <LoadingRegion>
        <Skeleton />
        <Skeleton />
      </LoadingRegion>,
    );

    expect(screen.getByRole("status").textContent).toBe("Carregando…");
  });
});

describe("EmptyState and ErrorState", () => {
  it("renders the empty state with its action", () => {
    render(
      <EmptyState
        title="Nenhuma demanda com estes filtros."
        action={<button type="button">Limpar filtros</button>}
      />,
    );

    expect(screen.getByText("Nenhuma demanda com estes filtros.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Limpar filtros" })).toBeTruthy();
  });

  it("renders the error as an alert and retries on click", async () => {
    const onRetry = vi.fn();
    render(<ErrorState onRetry={onRetry} />);

    expect(screen.getByRole("alert").textContent).toContain("Não foi possível carregar.");
    await userEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));

    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("shows no retry button without a handler", () => {
    render(<ErrorState />);

    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("ToastRegion", () => {
  it("is a polite live region that lists messages", () => {
    render(<ToastRegion messages={[{ id: "1", text: "Situação alterada para Resolvida." }]} />);

    const region = screen.getByRole("status");

    expect(region.getAttribute("aria-live")).toBe("polite");
    expect(region.textContent).toBe("Situação alterada para Resolvida.");
  });

  it("stays mounted and empty with no messages", () => {
    render(<ToastRegion messages={[]} />);

    expect(screen.getByRole("status").textContent).toBe("");
  });
});

describe("Table", () => {
  it("exposes column and row headers with scope", () => {
    render(
      <Table caption="Fila de demandas">
        <thead>
          <tr>
            <Th scope="col">Problema</Th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <Th scope="row">1</Th>
            <Td>Buraco</Td>
          </tr>
        </tbody>
      </Table>,
    );

    expect(screen.getByRole("table", { name: "Fila de demandas" })).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "Problema" }).getAttribute("scope")).toBe(
      "col",
    );
    expect(screen.getByRole("rowheader", { name: "1" }).getAttribute("scope")).toBe("row");
  });
});
