import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Servidor } from "@/server/painel/dominio";

import { AreaServidores, partesDoAviso } from "./AreaServidores";
import {
  MSG_DESATIVADO,
  MSG_NAO_PODE_DESATIVAR,
  type EstadoDesativacao,
} from "./estado";

const mocks = vi.hoisted(() => ({ autorizarServidor: vi.fn(), desativarServidor: vi.fn(), avisarSucesso: vi.fn() }));

vi.mock("@/ui/Notificacoes", () => ({ avisarSucesso: mocks.avisarSucesso }));

// `desativarServidor` stands for the one row-action action (`agirSobreServidor`).
vi.mock("./actions", () => ({
  convidarServidor: mocks.autorizarServidor,
  agirSobreServidor: mocks.desativarServidor,
}));

const NOME_DO_GESTOR = "Gestora Fictícia";

function servidor(id: number, extra: Partial<Servidor> = {}): Servidor {
  return {
    id,
    nome: `Pessoa ${id}`,
    email: `pessoa${id}@exemplo.test`,
    papel: "SERVIDOR_PUBLICO",
    ativo: true,
    vinculado: true,
    eu: false,
    criadoEm: "2026-11-01T10:00:00Z",
    ultimoLoginEm: "2026-11-20T15:30:00Z",
    ...extra,
  };
}

const EU = servidor(1, { nome: NOME_DO_GESTOR, papel: "ADMINISTRADOR", eu: true });
const OUTRA_ADMIN = servidor(2, { papel: "ADMINISTRADOR" });
const COMUM = servidor(3);
const AGUARDANDO = servidor(4, {
  vinculado: false,
  ultimoLoginEm: undefined,
  convite: { expiraEm: "2026-12-05T12:00:00Z", valido: true },
});
const DESATIVADA = servidor(5, { ativo: false });

const SUCESSO: EstadoDesativacao = { tipo: "sucesso", mensagem: MSG_DESATIVADO };

beforeEach(() => {
  mocks.autorizarServidor.mockReset().mockResolvedValue({ tipo: "inicial" });
  mocks.avisarSucesso.mockReset();
  mocks.desativarServidor.mockReset().mockResolvedValue(SUCESSO);
});

function montar(lista: readonly Servidor[] = [EU, OUTRA_ADMIN, COMUM, AGUARDANDO, DESATIVADA]) {
  const user = userEvent.setup();
  const resultado = render(<AreaServidores servidores={lista} />);
  return { user, ...resultado };
}

const linha = (nome: string) => screen.getByRole("rowheader", { name: nome }).closest("tr") as HTMLElement;
const botaoDesativar = (nome: string) => screen.getByRole("button", { name: `Desativar: ${nome}` });

describe("AreaServidores: lista", () => {
  it("mostra uma tabela nomeada com cabecalhos de coluna e uma linha por servidor", () => {
    montar();

    const tabela = screen.getByRole("table", { name: "Servidores com acesso ou convidados" });
    const cabecalhos = within(tabela).getAllByRole("columnheader").map((c) => c.textContent);
    expect(cabecalhos).toEqual(["Nome", "E-mail", "Papel", "Situação", "Último acesso", "Ações"]);
    expect(within(tabela).getAllByRole("rowheader")).toHaveLength(5);
  });

  it("mostra papel, situacao e ultimo acesso de cada linha", () => {
    montar();

    expect(linha("Pessoa 2").textContent).toContain("Administrador");
    expect(linha("Pessoa 3").textContent).toContain("Servidor público");
    expect(linha("Pessoa 3").textContent).toContain("Ativo");
    expect(linha("Pessoa 3").textContent).toContain("20/11/2026 12:30");
    expect(linha("Pessoa 4").textContent).toContain("Convite pendente");
    expect(
      within(linha("Pessoa 4")).getByRole("button", { name: "Vale até 05/12/2026 09:00" }),
    ).toBeTruthy();
    expect(linha("Pessoa 4").textContent).toContain("Ainda não entrou");
    expect(linha("Pessoa 5").textContent).toContain("Desativado");
  });

  it("nomes e e-mails sao texto, nunca HTML", () => {
    montar([servidor(7, { nome: "<img src=x onerror=alert(1)>", email: "a@b.co" }), EU]);

    expect(document.querySelector("img")).toBeNull();
    expect(screen.getByRole("rowheader", { name: "<img src=x onerror=alert(1)>" })).toBeTruthy();
  });

  it("lista vazia mostra o estado vazio, mas o formulario continua", () => {
    montar([]);

    expect(screen.getByText("Nenhum servidor convidado.")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.getByRole("form", { name: "Convidar servidor" })).toBeTruthy();
  });
});

describe("AreaServidores: bloqueios do botao Desativar", () => {
  it("a propria conta nao tem Desativar: so a celula de acoes diz 'Sua conta', sem marca no nome", () => {
    montar();

    const propria = screen.getByRole("rowheader", { name: NOME_DO_GESTOR }).closest("tr") as HTMLElement;
    expect(propria.textContent).not.toContain("Você");
    expect(within(propria).queryByRole("button")).toBeNull();
    expect(propria.textContent).toContain("Sua conta");
  });

  it("o ultimo administrador ativo nao tem Desativar, com motivo proprio", () => {
    // No row is marked `eu`: only the last-administrator rule applies.
    render(<AreaServidores servidores={[servidor(8, { papel: "ADMINISTRADOR" }), COMUM]} />);

    expect(within(linha("Pessoa 8")).queryByRole("button", { name: /^Desativar/ })).toBeNull();
    expect(linha("Pessoa 8").textContent).toContain("Único administrador ativo");
    expect(botaoDesativar("Pessoa 3").getAttribute("aria-disabled")).toBeNull();
  });

  it("os demais ficam liberados; a linha desativada nao tem botao", () => {
    montar();

    expect(botaoDesativar("Pessoa 2").getAttribute("aria-disabled")).toBeNull();
    expect(botaoDesativar("Pessoa 3").getAttribute("aria-disabled")).toBeNull();
    expect(within(linha("Pessoa 5")).queryByRole("button", { name: /^Desativar/ })).toBeNull();
  });

  it("nome repetido: so a linha marcada eu fica sem Desativar", () => {
    montar([EU, servidor(9, { nome: NOME_DO_GESTOR }), OUTRA_ADMIN]);

    const botoes = screen.getAllByRole("button", { name: `Desativar: ${NOME_DO_GESTOR}` });
    expect(botoes).toHaveLength(1);
    expect(botoes[0]?.closest("tr")?.textContent).not.toContain("Sua conta");
  });

  it("sem nenhuma linha eu, nem o nome igual ao do gestor bloqueia (o backend decide com 409)", () => {
    montar([servidor(1, { nome: NOME_DO_GESTOR, papel: "ADMINISTRADOR" }), OUTRA_ADMIN]);

    expect(botaoDesativar(NOME_DO_GESTOR).getAttribute("aria-disabled")).toBeNull();
  });
});

describe("AreaServidores: confirmacao e desativacao", () => {
  it("pede confirmacao nomeando a pessoa; cancelar nao chama a acao e devolve o foco", async () => {
    const { user } = montar();
    const gatilho = botaoDesativar("Pessoa 3");

    await user.click(gatilho);

    const dialogo = screen.getByRole("dialog", { name: "Desativar servidor" });
    expect(within(dialogo).getByText("Pessoa 3")).toBeTruthy();
    expect(dialogo.textContent).toContain("sessões abertas são encerradas");
    expect(mocks.desativarServidor).not.toHaveBeenCalled();

    await user.click(within(dialogo).getByRole("button", { name: "Voltar" }));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(mocks.desativarServidor).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(gatilho);
  });

  it("Esc tambem cancela sem chamar a acao", async () => {
    const { user } = montar();
    await user.click(botaoDesativar("Pessoa 3"));

    await user.keyboard("{Escape}");

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(mocks.desativarServidor).not.toHaveBeenCalled();
  });

  it("confirmar envia so o id, fecha o dialogo, avisa por toast e devolve o foco a lista", async () => {
    const { user } = montar();
    await user.click(botaoDesativar("Pessoa 3"));

    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Desativar" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const dados = mocks.desativarServidor.mock.calls[0]?.[1] as FormData;
    expect(dados.get("id")).toBe("3");
    expect(dados.get("acao")).toBe("desativar");
    expect(Array.from(dados.keys())).toEqual(["id", "acao"]);
    const { titulo, descricao } = partesDoAviso(MSG_DESATIVADO);
    expect(mocks.avisarSucesso).toHaveBeenCalledWith(titulo, expect.objectContaining({ descricao }));
    // Focus is never lost to the page: back on the row's button, or on the list when it is gone.
    await waitFor(() => expect(document.activeElement).not.toBe(document.body));
  });

  it("bloqueia o segundo clique em Desativar enquanto a acao corre e nao fecha o dialogo", async () => {
    let terminar: (estado: EstadoDesativacao) => void = () => undefined;
    mocks.desativarServidor.mockReturnValue(new Promise((resolve) => (terminar = resolve)));
    const { user } = montar();
    await user.click(botaoDesativar("Pessoa 3"));
    const dialogo = screen.getByRole("dialog");
    const confirmar = within(dialogo).getByRole("button", { name: /Desativar/ });

    await user.click(confirmar);
    await user.click(confirmar);
    await user.keyboard("{Escape}");

    expect(mocks.desativarServidor).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("dialog")).toBeTruthy();
    terminar(SUCESSO);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("falha (409): o dialogo continua aberto com o erro em role=alert, que recebe o foco", async () => {
    mocks.desativarServidor.mockResolvedValue({
      tipo: "erro",
      causa: "conflito",
      mensagem: MSG_NAO_PODE_DESATIVAR,
    } satisfies EstadoDesativacao);
    const { user } = montar();
    await user.click(botaoDesativar("Pessoa 3"));

    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Desativar" }));

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toBe(MSG_NAO_PODE_DESATIVAR);
    await waitFor(() => expect(document.activeElement).toBe(alerta));
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(mocks.avisarSucesso).not.toHaveBeenCalled();
  });

  it("abrir o dialogo de outra pessoa depois de um erro comeca limpo", async () => {
    mocks.desativarServidor.mockResolvedValueOnce({
      tipo: "erro",
      causa: "geral",
      mensagem: "Falhou.",
    } satisfies EstadoDesativacao);
    const { user } = montar();
    await user.click(botaoDesativar("Pessoa 3"));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Desativar" }));
    await screen.findByRole("alert");
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Voltar" }));

    await user.click(botaoDesativar("Pessoa 2"));

    expect(screen.queryByRole("alert")).toBeNull();
    expect(within(screen.getByRole("dialog")).getByText("Pessoa 2")).toBeTruthy();
  });
});

describe("AreaServidores: aviso do convite", () => {
  it("o sucesso do formulario vira toast: primeira frase no titulo, o resto na descricao", async () => {
    mocks.autorizarServidor.mockResolvedValue({
      tipo: "sucesso",
      mensagem: "Convite enviado para o e-mail da pessoa. O link vale 1 dia e só pode ser usado uma vez.",
    });
    const { user } = montar();
    await user.type(screen.getByLabelText("E-mail"), "nova@exemplo.test");

    await user.click(screen.getByRole("button", { name: "Enviar convite" }));

    await waitFor(() =>
      expect(mocks.avisarSucesso).toHaveBeenCalledWith(
        "Convite enviado para o e-mail da pessoa.",
        expect.objectContaining({ descricao: "O link vale 1 dia e só pode ser usado uma vez." }),
      ),
    );
    // Nothing stays on the page.
    expect(screen.queryByRole("group")).toBeNull();
  });

  it("partesDoAviso separa so na primeira frase", () => {
    expect(partesDoAviso("Uma frase só.")).toEqual({ titulo: "Uma frase só." });
    expect(partesDoAviso("Primeira. Segunda. Terceira.")).toEqual({
      titulo: "Primeira.",
      descricao: "Segunda. Terceira.",
    });
  });
});

describe("AreaServidores: convites", () => {
  it("cada situacao tem as suas acoes", () => {
    montar();

    const nomes = (nome: string) =>
      within(linha(nome))
        .queryAllByRole("button")
        .map((b) => b.textContent);
    const acoes = (nome: string) => nomes(nome).filter((texto) => texto !== "");
    expect(acoes("Pessoa 4")).toEqual(["Reenviar convite", "Cancelar convite"]);
    expect(nomes("Pessoa 3")).toEqual(["Nova senha", "Desativar"]);
    expect(nomes("Pessoa 5")).toEqual(["Convidar de novo"]);
    expect(nomes(NOME_DO_GESTOR)).toEqual([]);
  });

  it("convite vencido ou sem link: situacao propria, reenviar e cancelar", () => {
    montar([
      EU,
      servidor(6, { vinculado: false, convite: { expiraEm: "2026-11-01T00:00:00Z", valido: false } }),
      servidor(7, { vinculado: false, convite: { valido: false } }),
    ]);

    expect(linha("Pessoa 6").textContent).toContain("Convite expirado");
    expect(
      within(linha("Pessoa 6")).getByRole("button", { name: "Venceu em 31/10/2026 21:00. Reenvie o convite." }),
    ).toBeTruthy();
    expect(linha("Pessoa 7").textContent).toContain("Sem convite válido");
    // Expired or without a link: still cancellable, never "Desativar" (not an active account).
    expect(within(linha("Pessoa 6")).getByRole("button", { name: "Cancelar convite: Pessoa 6" })).toBeTruthy();
    expect(within(linha("Pessoa 6")).queryByRole("button", { name: /^Desativar/ })).toBeNull();
    expect(within(linha("Pessoa 7")).getByRole("button", { name: "Reenviar convite: Pessoa 7" })).toBeTruthy();
  });

  it("nova senha pede confirmacao explicando que a senha e as sessoes acabam", async () => {
    const { user } = montar();
    await user.click(screen.getByRole("button", { name: "Nova senha: Pessoa 3" }));

    const dialogo = screen.getByRole("dialog", { name: "Gerar link de nova senha" });
    expect(dialogo.textContent).toContain("A senha atual para de funcionar agora");
    await user.click(within(dialogo).getByRole("button", { name: "Gerar link" }));

    const dados = mocks.desativarServidor.mock.calls[0]?.[1] as FormData;
    expect(dados.get("acao")).toBe("redefinir");
    expect(dados.get("id")).toBe("3");
  });

  it("quando o e-mail nao sai, o link aparece uma vez num dialogo com Copiar, completado com a origem", async () => {
    mocks.desativarServidor.mockResolvedValue({
      tipo: "sucesso",
      mensagem: "Convite criado.",
      link: { link: `/convite#${"z".repeat(43)}`, expiraEm: "2026-12-05T12:00:00Z", tipo: "convite", nome: "Pessoa 4" },
    } satisfies EstadoDesativacao);
    const { user } = montar();
    await user.click(screen.getByRole("button", { name: "Reenviar convite: Pessoa 4" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Reenviar convite" }));

    const dialogo = await screen.findByRole("dialog", { name: "Link do convite" });
    const campo = within(dialogo).getByLabelText("Link") as HTMLInputElement;
    expect(campo.value).toBe(`${window.location.origin}/convite#${"z".repeat(43)}`);
    expect(campo.readOnly).toBe(true);
    expect(dialogo.textContent).toContain("Pessoa 4");
    expect(dialogo.textContent).toContain("05/12/2026 09:00");

    await user.click(within(dialogo).getByRole("button", { name: "Concluir" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    // Shown once: nothing on the page keeps the link.
    expect(document.body.innerHTML).not.toContain("z".repeat(43));
  });
});
