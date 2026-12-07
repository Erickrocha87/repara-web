import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PerfilDoGestor } from "@/server/painel/dominio";

import { FormularioPerfil } from "./FormularioPerfil";

const mocks = vi.hoisted(() => ({
  salvarNome: vi.fn(),
  enviarFoto: vi.fn(),
  removerFoto: vi.fn(),
  avisarSucesso: vi.fn(),
}));

vi.mock("./actions", () => ({
  salvarNome: mocks.salvarNome,
  enviarFoto: mocks.enviarFoto,
  removerFoto: mocks.removerFoto,
}));
vi.mock("@/ui/Notificacoes", () => ({ avisarSucesso: mocks.avisarSucesso }));

const PERFIL: PerfilDoGestor = { nome: "maria.souza", email: "maria.souza@exemplo.test", papel: "SERVIDOR_PUBLICO" };

beforeEach(() => {
  mocks.salvarNome.mockReset().mockResolvedValue({ tipo: "sucesso", mensagem: "Nome atualizado.", numero: 1 });
  mocks.enviarFoto.mockReset().mockResolvedValue({ tipo: "sucesso", mensagem: "Foto atualizada.", numero: 1 });
  mocks.removerFoto.mockReset().mockResolvedValue({ tipo: "sucesso", mensagem: "Foto removida.", numero: 1 });
  mocks.avisarSucesso.mockReset();
});

describe("FormularioPerfil", () => {
  it("mostra iniciais sem foto, e-mail e papel so para leitura, e Salvar desligado ate mudar o nome", async () => {
    const user = userEvent.setup();
    render(<FormularioPerfil perfil={PERFIL} />);

    expect(document.body.textContent).toContain("maria.souza@exemplo.test");
    expect(document.body.textContent).toContain("Servidor público");
    expect(screen.getByRole("button", { name: "Enviar foto" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Remover foto" })).toBeNull();
    const salvar = screen.getByRole("button", { name: "Salvar nome" }) as HTMLButtonElement;
    expect(salvar.disabled).toBe(true);

    const campo = screen.getByLabelText("Nome completo");
    await user.clear(campo);
    await user.type(campo, "Maria Souza");
    expect(salvar.disabled).toBe(false);
    await user.click(salvar);

    await waitFor(() => expect(mocks.salvarNome).toHaveBeenCalledTimes(1));
    expect((mocks.salvarNome.mock.calls[0]?.[1] as FormData).get("nome")).toBe("Maria Souza");
    await waitFor(() => expect(mocks.avisarSucesso).toHaveBeenCalledWith("Nome atualizado.", { id: "perfil" }));
  });

  it("um nome invalido mostra o erro no campo e nao deixa salvar", async () => {
    const user = userEvent.setup();
    render(<FormularioPerfil perfil={PERFIL} />);
    const campo = screen.getByLabelText("Nome completo");
    await user.clear(campo);
    await user.type(campo, "<b>");

    expect(campo.getAttribute("aria-invalid")).toBe("true");
    expect((screen.getByRole("button", { name: "Salvar nome" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("com foto mostra a imagem do proprio painel e o Remover", () => {
    render(<FormularioPerfil perfil={{ ...PERFIL, fotoVersao: "2026-12-05T15:00:00Z" }} />);
    const img = document.querySelector("img");
    expect(img?.getAttribute("src")).toBe("/api/perfil/foto?v=2026-12-05T15%3A00%3A00Z");
    expect(screen.getByRole("button", { name: "Trocar foto" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Remover foto" })).toBeTruthy();
  });

  it("um arquivo de tipo errado e recusado sem envio", async () => {
    const user = userEvent.setup({ applyAccept: false });
    render(<FormularioPerfil perfil={PERFIL} />);
    const entrada = document.querySelector('input[type="file"]') as HTMLInputElement;

    await user.upload(entrada, new File(["x"], "a.gif", { type: "image/gif" }));

    expect(screen.getByRole("alert").textContent).toContain("JPG ou PNG de até 5 MB");
    expect(mocks.enviarFoto).not.toHaveBeenCalled();
  });
});
