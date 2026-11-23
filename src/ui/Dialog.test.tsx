import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { Dialog } from "./Dialog";

function Harness({ onClose = () => {} }: { onClose?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Alterar situação
      </button>
      <Dialog
        open={open}
        title="Alterar situação"
        onClose={() => {
          onClose();
          setOpen(false);
        }}
        footer={<button type="button">Salvar situação</button>}
      >
        <input aria-label="Protocolo oficial" />
      </Dialog>
    </>
  );
}

describe("Dialog", () => {
  it("renders nothing while closed", () => {
    render(<Harness />);

    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens as a dialog labelled by its title and focuses inside", async () => {
    render(<Harness />);

    await userEvent.click(screen.getByRole("button", { name: "Alterar situação" }));

    const dialog = screen.getByRole("dialog", { name: "Alterar situação" });
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it("closes on Esc and returns focus to the trigger", async () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    const trigger = screen.getByRole("button", { name: "Alterar situação" });
    await userEvent.click(trigger);

    await userEvent.keyboard("{Escape}");

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("closes with the close button", async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: "Alterar situação" }));

    await userEvent.click(screen.getByRole("button", { name: "Fechar" }));

    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("keeps Tab inside the dialog, wrapping at both ends", async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: "Alterar situação" }));
    const close = screen.getByRole("button", { name: "Fechar" });
    const save = screen.getByRole("button", { name: "Salvar situação" });

    save.focus();
    await userEvent.tab();
    expect(document.activeElement).toBe(close);

    await userEvent.tab({ shift: true });
    expect(document.activeElement).toBe(save);
  });

  it("closes on the native cancel event (Esc path of a real browser)", async () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    await userEvent.click(screen.getByRole("button", { name: "Alterar situação" }));

    fireEvent(screen.getByRole("dialog"), new Event("cancel", { cancelable: true }));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("closes when the press starts and ends on the backdrop", async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: "Alterar situação" }));
    const dialog = screen.getByRole("dialog");

    fireEvent.mouseDown(dialog);
    fireEvent.click(dialog);

    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("does not close when the press started inside and ended on the backdrop", async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: "Alterar situação" }));
    const dialog = screen.getByRole("dialog");

    fireEvent.mouseDown(screen.getByLabelText("Protocolo oficial"));
    fireEvent.click(dialog);

    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("does not close on a click inside the content", async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: "Alterar situação" }));

    await userEvent.click(screen.getByLabelText("Protocolo oficial"));

    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("skips disabled and hidden controls in the Tab trap", async () => {
    render(
      <Dialog
        open
        title="T"
        onClose={() => {}}
        footer={
          <>
            <button type="button">Último</button>
            <button type="button" disabled>
              Inativo
            </button>
            <input type="hidden" />
          </>
        }
      >
        <p>texto</p>
      </Dialog>,
    );

    screen.getByRole("button", { name: "Último" }).focus();
    await userEvent.tab();

    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Fechar" }));
  });

  it("tolerates a trigger removed while the dialog was open", async () => {
    function Removing() {
      const [open, setOpen] = useState(false);
      const [showTrigger, setShowTrigger] = useState(true);
      return (
        <>
          {showTrigger ? (
            <button type="button" onClick={() => setOpen(true)}>
              Abrir
            </button>
          ) : null}
          <Dialog
            open={open}
            title="T"
            onClose={() => {
              setShowTrigger(false);
              setOpen(false);
            }}
          >
            x
          </Dialog>
        </>
      );
    }
    render(<Removing />);
    await userEvent.click(screen.getByRole("button", { name: "Abrir" }));

    await userEvent.click(screen.getByRole("button", { name: "Fechar" }));

    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
