import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";

import { Aviso } from "./Aviso";
import { Button } from "./Button";
import { Dialog } from "./Dialog";
import { TextField } from "./Field";
import { MarcaRepara } from "./MarcaRepara";
import { RadioCard } from "./RadioCard";
import { Skeleton } from "./Skeleton";
import { StatusPill, glifoSituacao } from "./StatusPill";
import { ErrorState } from "./States";

function formaDoGlifo(container: HTMLElement): string {
  const svg = container.querySelector("svg");
  return `${svg?.getAttribute("viewBox")}|${svg?.innerHTML}`;
}

describe("StatusPill glyphs", () => {
  it.each([
    ["ABERTA", "s-open"],
    ["EM_ANDAMENTO", "s-half"],
    ["RESOLVIDA", "check"],
    ["REJEITADA", "s-rej"],
  ])("maps %s to the %s glyph", (status, glifo) => {
    expect(glifoSituacao(status)).toBe(glifo);
  });

  it("draws a different shape for each status, not only another color", () => {
    const formas = ["ABERTA", "EM_ANDAMENTO", "RESOLVIDA", "REJEITADA"].map((status) => {
      const { container, unmount } = render(<StatusPill status={status} />);
      const forma = formaDoGlifo(container);
      unmount();
      return forma;
    });

    expect(new Set(formas).size).toBe(4);
  });

  it("hides the glyph from assistive tech and keeps the text", () => {
    const { container } = render(<StatusPill status="ABERTA" />);

    expect(container.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    expect(screen.getByText("Aberta")).toBeTruthy();
  });

  it("shows an unknown status with its text and no glyph", () => {
    const { container } = render(<StatusPill status="ARQUIVADA" />);

    expect(container.querySelector("svg")).toBeNull();
    expect(screen.getByText("ARQUIVADA")).toBeTruthy();
    expect(glifoSituacao("ARQUIVADA")).toBeUndefined();
  });
});

describe("Button states", () => {
  it("has the three design heights", () => {
    render(
      <>
        <Button size="sm">Pequeno</Button>
        <Button>Medio</Button>
        <Button size="lg">Grande</Button>
      </>,
    );

    expect(screen.getByRole("button", { name: "Pequeno" }).className).toContain("min-h-[38px]");
    expect(screen.getByRole("button", { name: "Medio" }).className).toContain("min-h-11");
    expect(screen.getByRole("button", { name: "Grande" }).className).toContain("min-h-[52px]");
  });

  it("looks disabled with the soft fill when disabled", () => {
    render(<Button variant="primary" disabled>Salvar</Button>);

    const botao = screen.getByRole("button", { name: "Salvar" });
    expect((botao as HTMLButtonElement).disabled).toBe(true);
    expect(botao.className).toContain("disabled:bg-soft");
  });

  it("pending stays focusable, announces busy and ignores clicks", async () => {
    const aoClicar = vi.fn();
    render(<Button pending onClick={aoClicar}>Enviar</Button>);

    const botao = screen.getByRole("button", { name: /Enviar/ });
    expect(botao.getAttribute("aria-busy")).toBe("true");
    expect(botao.getAttribute("aria-disabled")).toBe("true");
    await userEvent.click(botao);
    expect(aoClicar).not.toHaveBeenCalled();
  });

  it("softDisabled drops the variant color and ignores clicks", async () => {
    const aoClicar = vi.fn();
    render(<Button variant="primary" softDisabled onClick={aoClicar}>Unir</Button>);

    const botao = screen.getByRole("button", { name: "Unir" });
    expect(botao.className).toContain("bg-soft");
    expect(botao.className).not.toContain("bg-brand");
    await userEvent.click(botao);
    expect(aoClicar).not.toHaveBeenCalled();
  });
});

describe("Field ring", () => {
  it("uses the ctl ring and the neutral focus ring by default, with no second outline", () => {
    render(<TextField label="Nome" />);

    const campo = screen.getByLabelText("Nome");
    expect(campo.className).toContain("var(--color-ctl)");
    expect(campo.className).toContain("focus:shadow-[inset_0_0_0_2px_var(--color-foco)]");
    expect(campo.className).toContain("focus-visible:outline-none");
    expect(campo.className).not.toContain("--color-brand");
    expect(campo.getAttribute("aria-invalid")).toBeNull();
  });

  it("shows the 2 px erro ring and the error text when invalid", () => {
    render(<TextField label="Nome" error="Informe o nome." />);

    const campo = screen.getByLabelText("Nome");
    expect(campo.getAttribute("aria-invalid")).toBe("true");
    expect(campo.className).toContain("inset_0_0_0_2px_var(--color-erro)");
    expect(campo.className).not.toContain("var(--color-ctl)");
    expect(screen.getByRole("alert").textContent).toBe("Informe o nome.");
  });
});

describe("RadioCard", () => {
  it("keeps a native radio and shows an optional leading glyph", () => {
    render(<RadioCard name="s" value="a" title="Aberta" glyph={<svg data-testid="glifo" />} />);

    expect(screen.getByRole("radio", { name: /Aberta/ })).toBeTruthy();
    expect(screen.getByTestId("glifo").parentElement?.getAttribute("aria-hidden")).toBe("true");
  });
});

describe("Dialog", () => {
  it("renders the footer in its own bordered area", () => {
    render(
      <Dialog open onClose={() => {}} title="Titulo" footer={<button type="button">Confirmar</button>}>
        corpo
      </Dialog>,
    );

    const rodape = screen.getByRole("button", { name: "Confirmar" }).parentElement;
    expect(rodape?.className).toContain("border-t");
    expect(screen.getByRole("button", { name: "Fechar" }).className).toContain("size-10");
  });

  it("sets its width from `largura` through one variable and one width class", () => {
    render(
      <Dialog open onClose={() => {}} title="Titulo" largura={680}>
        corpo
      </Dialog>,
    );

    const dialogo = screen.getByRole("dialog", { name: "Titulo" });
    expect(dialogo.style.getPropertyValue("--largura-dialogo")).toBe("680px");
    expect(dialogo.className.match(/(^|\s)w-/g)).toHaveLength(1);
  });

  it("has a full-screen variant with its own header, subtitle and close button name", () => {
    render(
      <Dialog open onClose={() => {}} variante="tela" title="Comparar" subtitulo="Apoio" rotuloFechar="Fechar comparação">
        corpo
      </Dialog>,
    );

    expect(screen.getByRole("dialog", { name: "Comparar" }).className).toContain("h-dvh");
    expect(screen.getByText("Apoio")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Fechar comparação" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Fechar" })).toBeNull();
  });
});

describe("ErrorState", () => {
  it("shows the alert icon, the title and a primary retry with the redo icon", async () => {
    const aoTentar = vi.fn();
    const { container } = render(<ErrorState title="Falhou." onRetry={aoTentar} />);

    expect(screen.getByRole("alert").textContent).toContain("Falhou.");
    expect(container.querySelectorAll("svg")).toHaveLength(2);
    const botao = screen.getByRole("button", { name: "Tentar novamente" });
    expect(botao.className).toContain("bg-brand");
    await userEvent.click(botao);
    expect(aoTentar).toHaveBeenCalledOnce();
  });
});

describe("Aviso", () => {
  it("adds no role or live region of its own", () => {
    const { container } = render(<Aviso variante="info">Texto</Aviso>);

    expect(container.querySelector("[role]")).toBeNull();
    expect(container.querySelector("[aria-live]")).toBeNull();
    expect(screen.getByText("Texto")).toBeTruthy();
  });

  it("lets the caller own the role and styles the variants with tokens", () => {
    render(
      <Aviso variante="erro" role="alert">
        Falhou
      </Aviso>,
    );

    const aviso = screen.getByRole("alert");
    expect(aviso.className).toContain("bg-erro-bg");
    expect(aviso.className).toContain("text-erro-ink");
  });
});

describe("MarcaRepara", () => {
  it("is decorative and has a standard and an inverted variant", () => {
    const { container: padrao } = render(<MarcaRepara size={38} />);
    const { container: invertida } = render(<MarcaRepara invertida />);

    expect(padrao.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    expect(padrao.querySelector("svg")?.getAttribute("width")).toBe("38");
    expect(padrao.querySelector("svg")?.getAttribute("data-variante")).toBe("padrao");
    expect(invertida.querySelector("svg")?.getAttribute("data-variante")).toBe("invertida");
    expect(invertida.querySelector("rect")?.getAttribute("fill")).toBe("var(--color-white)");
    expect(padrao.querySelector("rect")?.getAttribute("fill")).toBe("var(--color-brand)");
  });
});

describe("Skeleton", () => {
  it("keeps the pulse and turns it off for reduced motion", () => {
    const { container } = render(<Skeleton />);

    const classe = container.firstElementChild?.className ?? "";
    expect(classe).toContain("animate-pulse");
    expect(classe).toContain("motion-reduce:animate-none");
  });
});
