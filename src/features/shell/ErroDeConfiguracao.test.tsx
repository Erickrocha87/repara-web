import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PaginaErroDeConfiguracao } from "./ErroDeConfiguracao";

describe("PaginaErroDeConfiguracao", () => {
  it("mostra titulo, mensagem e os nomes das variaveis com o texto do app", () => {
    render(
      <PaginaErroDeConfiguracao
        erro={{
          tipo: "configInvalida",
          titulo: "Configuração inválida",
          mensagem: "Corrija as variáveis de ambiente listadas e reinicie o painel.",
          detalhes: [
            { variavel: "PAINEL_SESSION_SECRET", mensagem: "Defina o segredo de sessão." },
          ],
        }}
      />,
    );
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Configuração inválida");
    expect(screen.getByText("PAINEL_SESSION_SECRET")).toBeTruthy();
    expect(screen.getByText("Defina o segredo de sessão.")).toBeTruthy();
  });

  it("sem detalhes nao renderiza a lista", () => {
    render(
      <PaginaErroDeConfiguracao
        erro={{
          tipo: "configInvalida",
          titulo: "Configuração inválida",
          mensagem: "Corrija as variáveis de ambiente listadas e reinicie o painel.",
          detalhes: [],
        }}
      />,
    );
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Configuração inválida");
    expect(
      screen.getByText("Corrija as variáveis de ambiente listadas e reinicie o painel."),
    ).toBeTruthy();
    expect(screen.queryByRole("list")).toBeNull();
  });
});
