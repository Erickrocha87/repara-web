import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { Select, TextField } from "./Field";
import { RadioCard } from "./RadioCard";
import { Tabs } from "./Tabs";

describe("TextField", () => {
  it("ties label, hint and error to the input", () => {
    render(<TextField label="Protocolo oficial" hint="Até 50 caracteres" error="Obrigatório" />);

    const input = screen.getByLabelText("Protocolo oficial");

    expect(input.getAttribute("aria-invalid")).toBe("true");
    const described = (input.getAttribute("aria-describedby") ?? "").split(" ");
    const texts = described.map((id) => document.getElementById(id)?.textContent);
    expect(texts).toEqual(["Até 50 caracteres", "Obrigatório"]);
  });

  it("has no aria-invalid or description when valid and without hint", () => {
    render(<TextField label="E-mail" />);

    const input = screen.getByLabelText("E-mail");

    expect(input.getAttribute("aria-invalid")).toBeNull();
    expect(input.getAttribute("aria-describedby")).toBeNull();
  });

  it("does not let rest props override aria wiring, and merges describedby", () => {
    render(<TextField label="Campo" error="Erro" aria-invalid={false} aria-describedby="externo" />);

    const input = screen.getByLabelText("Campo");

    expect(input.getAttribute("aria-invalid")).toBe("true");
    const ids = (input.getAttribute("aria-describedby") ?? "").split(" ");
    expect(ids).toContain("externo");
    expect(ids.map((id) => document.getElementById(id)?.textContent)).toContain("Erro");
  });

  it("keeps the caller's aria-invalid when the field has no error of its own", () => {
    render(<TextField label="Campo" aria-invalid />);

    expect(screen.getByLabelText("Campo").getAttribute("aria-invalid")).toBe("true");
  });

  it("announces the error as an alert", () => {
    render(<TextField label="Campo" error="Obrigatório" />);

    expect(screen.getByRole("alert").textContent).toBe("Obrigatório");
  });

  it("forwards input props and typing", async () => {
    const onChange = vi.fn();
    render(<TextField label="Busca" type="search" onChange={onChange} />);

    await userEvent.type(screen.getByLabelText("Busca"), "ab");

    expect(onChange).toHaveBeenCalledTimes(2);
  });
});

describe("Select", () => {
  it("is labelled and changes value", async () => {
    render(
      <Select
        label="Categoria"
        defaultValue=""
        options={[
          { value: "", label: "Todas" },
          { value: "1", label: "Buraco" },
        ]}
      />,
    );
    const select = screen.getByRole("combobox", { name: "Categoria" }) as HTMLSelectElement;

    await userEvent.selectOptions(select, "Buraco");

    expect(select.value).toBe("1");
  });

  it("hides the native arrow and draws the panel's chevron, hidden from screen readers (regression)", () => {
    render(<Select label="Papel" options={[{ value: "A", label: "Administrador" }]} />);
    const select = screen.getByRole("combobox", { name: "Papel" });

    expect(select.className).toContain("appearance-none");
    expect(select.className).toContain("pr-11");
    const seta = select.parentElement?.querySelector("svg");
    expect(seta?.getAttribute("aria-hidden")).toBe("true");
    expect(seta?.getAttribute("class")).toContain("pointer-events-none");
  });
});

describe("RadioCard", () => {
  function Group({ onPick }: { onPick: (value: string) => void }) {
    const [value, setValue] = useState("");
    return (
      <div role="radiogroup" aria-label="Nova situação">
        {["RESOLVIDA", "REJEITADA"].map((item) => (
          <RadioCard
            key={item}
            name="situacao"
            value={item}
            title={item === "RESOLVIDA" ? "Resolvida" : "Rejeitada"}
            checked={value === item}
            onChange={() => {
              setValue(item);
              onPick(item);
            }}
          />
        ))}
      </div>
    );
  }

  it("starts with nothing selected and selects by click", async () => {
    const onPick = vi.fn();
    render(<Group onPick={onPick} />);
    const resolvida = screen.getByRole("radio", { name: "Resolvida" }) as HTMLInputElement;

    expect(resolvida.checked).toBe(false);
    await userEvent.click(resolvida);

    expect(resolvida.checked).toBe(true);
    expect(onPick).toHaveBeenCalledWith("RESOLVIDA");
  });

  it("keeps the options in one native radio group (browser arrow-key navigation)", () => {
    render(<Group onPick={() => {}} />);

    const names = screen
      .getAllByRole("radio")
      .map((radio) => (radio as HTMLInputElement).name);

    expect(names).toEqual(["situacao", "situacao"]);
  });

  it("moves focus and selection to the next radio with ArrowDown", async () => {
    const onPick = vi.fn();
    render(<Group onPick={onPick} />);
    const [first, second] = screen.getAllByRole("radio") as HTMLInputElement[];

    await userEvent.tab();
    expect(document.activeElement).toBe(first);
    await userEvent.keyboard("{ArrowDown}");

    expect(document.activeElement).toBe(second);
    expect(second.checked).toBe(true);
    expect(onPick).toHaveBeenLastCalledWith("REJEITADA");
  });
});

describe("Tabs", () => {
  function Harness() {
    const [value, setValue] = useState("abertas");
    return (
      <Tabs
        label="Situação"
        value={value}
        onChange={setValue}
        items={[
          { id: "abertas", label: "Não encerradas", count: 12 },
          { id: "encerradas", label: "Encerradas", count: 3 },
        ]}
      >
        <p>painel {value}</p>
      </Tabs>
    );
  }

  it("marks the selected tab and shows its count", () => {
    render(<Harness />);

    const tab = screen.getByRole("tab", { name: /Não encerradas/ });

    expect(tab.getAttribute("aria-selected")).toBe("true");
    expect(tab.textContent).toContain("12");
    expect(screen.getByRole("tab", { name: /Encerradas/ }).getAttribute("tabindex")).toBe("-1");
  });

  it("changes tab on click", async () => {
    render(<Harness />);

    await userEvent.click(screen.getByRole("tab", { name: /Encerradas/ }));

    expect(screen.getByRole("tabpanel").textContent).toBe("painel encerradas");
  });

  it("moves focus with ArrowRight, wrapping, without selecting (manual activation)", async () => {
    render(<Harness />);
    const first = screen.getByRole("tab", { name: /Não encerradas/ });
    const second = screen.getByRole("tab", { name: /Encerradas/ });

    first.focus();
    await userEvent.keyboard("{ArrowRight}");

    expect(document.activeElement).toBe(second);
    expect(second.getAttribute("aria-selected")).toBe("false");
    expect(first.getAttribute("aria-selected")).toBe("true");

    await userEvent.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(first);
  });

  it("moves focus backwards with ArrowLeft, wrapping to the last tab", async () => {
    render(<Harness />);

    screen.getByRole("tab", { name: /Não encerradas/ }).focus();
    await userEvent.keyboard("{ArrowLeft}");

    expect(document.activeElement).toBe(screen.getByRole("tab", { name: /Encerradas/ }));
  });

  it("jumps with End and Home", async () => {
    render(<Harness />);
    const first = screen.getByRole("tab", { name: /Não encerradas/ });

    first.focus();
    await userEvent.keyboard("{End}");
    expect(document.activeElement).toBe(screen.getByRole("tab", { name: /Encerradas/ }));

    await userEvent.keyboard("{Home}");
    expect(document.activeElement).toBe(first);
  });

  it("selects the focused tab with Enter and with Space", async () => {
    render(<Harness />);

    screen.getByRole("tab", { name: /Não encerradas/ }).focus();
    await userEvent.keyboard("{ArrowRight}{Enter}");
    expect(screen.getByRole("tabpanel").textContent).toBe("painel encerradas");

    await userEvent.keyboard("{ArrowLeft} ");
    expect(screen.getByRole("tabpanel").textContent).toBe("painel abertas");
  });

  it("moves the roving tab stop with focus and returns it to the selected tab on blur", async () => {
    render(<Harness />);
    const first = screen.getByRole("tab", { name: /Não encerradas/ });
    const second = screen.getByRole("tab", { name: /Encerradas/ });

    first.focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(second.getAttribute("tabindex")).toBe("0");
    expect(first.getAttribute("tabindex")).toBe("-1");

    await userEvent.tab();
    expect(first.getAttribute("tabindex")).toBe("0");
    expect(second.getAttribute("tabindex")).toBe("-1");
  });

  it("links tabs and panel with aria-controls and aria-labelledby", () => {
    render(<Harness />);
    const tab = screen.getByRole("tab", { name: /Não encerradas/ });
    const panel = screen.getByRole("tabpanel");

    expect(tab.getAttribute("aria-controls")).toBe(panel.id);
    expect(panel.getAttribute("aria-labelledby")).toBe(tab.id);
  });

  it("makes the first tab the tab stop when value matches no item", () => {
    render(
      <Tabs
        label="Situação"
        value="inexistente"
        onChange={() => {}}
        items={[
          { id: "a", label: "A" },
          { id: "b", label: "B" },
        ]}
      />,
    );

    expect(screen.getByRole("tab", { name: "A" }).getAttribute("tabindex")).toBe("0");
    expect(screen.getByRole("tab", { name: "B" }).getAttribute("tabindex")).toBe("-1");
  });

  it("renders with no items without throwing", () => {
    render(<Tabs label="Vazio" value="x" onChange={() => {}} items={[]} />);

    expect(screen.queryAllByRole("tab")).toHaveLength(0);
    expect(screen.getByRole("tabpanel").getAttribute("aria-labelledby")).toBeNull();
  });
});
