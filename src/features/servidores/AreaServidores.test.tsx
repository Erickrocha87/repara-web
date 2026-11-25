import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Servidor } from "@/server/painel/dominio";

import { AreaServidores } from "./AreaServidores";
import {
  MSG_DESATIVADO,
  MSG_NAO_PODE_DESATIVAR,
  type EstadoDesativacao,
} from "./estado";

const mocks = vi.hoisted(() => ({ autorizarServidor: vi.fn(), desativarServidor: vi.fn() }));

vi.mock("./actions", () => ({
  autorizarServidor: mocks.autorizarServidor,
  desativarServidor: mocks.desativarServidor,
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
const AGUARDANDO = servidor(4, { vinculado: false, ultimoLoginEm: undefined });
const DESATIVADA = servidor(5, { ativo: false });

const SUCESSO: EstadoDesativacao = { tipo: "sucesso", mensagem: MSG_DESATIVADO };

beforeEach(() => {
  mocks.autorizarServidor.mockReset().mockResolvedValue({ tipo: "inicial" });
  mocks.desativarServidor.mockReset().mockResolvedValue(SUCESSO);
});

function montar(lista: readonly Servidor[] = [EU, OUTRA_ADMIN, COMUM, AGUARDANDO, DESATIVADA]) {
  const user = userEvent.setup();
  const resultado = render(<AreaServidores servidores={lista} />);
  return { user, ...resultado };
}

const linha = (nome: string) => screen.getByRole("rowheader", { name: nome }).closest("tr") as HTMLElement;
const botaoDesativar = (nome: string) => screen.getByRole("button", { name: `Desativar ${nome}` });

describe("AreaServidores: lista", () => {
  it("mostra uma tabela nomeada com cabecalhos de coluna e uma linha por servidor", () => {
    montar();

    const tabela = screen.getByRole("table", { name: "Servidores autorizados" });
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
    expect(linha("Pessoa 4").textContent).toContain("aguardando o primeiro acesso");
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

    expect(screen.getByText("Nenhum servidor autorizado.")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.getByRole("form", { name: "Autorizar servidor" })).toBeTruthy();
  });
});

describe("AreaServidores: bloqueios do botao Desativar", () => {
  it("a propria conta fica bloqueada, com o motivo ligado ao botao, e nao abre o dialogo", async () => {
    const { user } = montar();

    const botao = botaoDesativar(NOME_DO_GESTOR);
    expect(botao.getAttribute("aria-disabled")).toBe("true");
    expect(botao.hasAttribute("disabled")).toBe(false);
    const motivo = document.getElementById(botao.getAttribute("aria-describedby") ?? "");
    expect(motivo?.textContent).toBe("Esta é a sua conta.");

    await user.click(botao);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("o ultimo administrador ativo fica bloqueado com motivo proprio", async () => {
    const user = userEvent.setup();
    // No row is marked `eu`: only the last-administrator rule applies.
    render(<AreaServidores servidores={[servidor(8, { papel: "ADMINISTRADOR" }), COMUM]} />);

    const botao = botaoDesativar("Pessoa 8");
    expect(botao.getAttribute("aria-disabled")).toBe("true");
    expect(document.getElementById(botao.getAttribute("aria-describedby") ?? "")?.textContent).toBe(
      "Último administrador ativo.",
    );
    await user.click(botao);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(botaoDesativar("Pessoa 3").getAttribute("aria-disabled")).toBeNull();
  });

  it("os demais ficam liberados; a linha desativada nao tem botao", () => {
    montar();

    expect(botaoDesativar("Pessoa 2").getAttribute("aria-disabled")).toBeNull();
    expect(botaoDesativar("Pessoa 3").getAttribute("aria-disabled")).toBeNull();
    expect(within(linha("Pessoa 5")).queryByRole("button")).toBeNull();
  });

  it("nome repetido: so a linha marcada eu fica bloqueada como a propria conta", () => {
    montar([EU, servidor(9, { nome: NOME_DO_GESTOR }), OUTRA_ADMIN]);

    const botoes = screen.getAllByRole("button", { name: `Desativar ${NOME_DO_GESTOR}` });
    expect(botoes.map((b) => b.getAttribute("aria-disabled"))).toEqual(["true", null]);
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

    await user.click(within(dialogo).getByRole("button", { name: "Cancelar" }));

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

  it("confirmar envia so o id, fecha o dialogo e mostra o aviso com o foco", async () => {
    const { user } = montar();
    await user.click(botaoDesativar("Pessoa 3"));

    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Desativar" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const dados = mocks.desativarServidor.mock.calls[0]?.[1] as FormData;
    expect(dados.get("id")).toBe("3");
    expect(Array.from(dados.keys())).toEqual(["id"]);
    const aviso = screen.getByRole("group", { name: MSG_DESATIVADO });
    await waitFor(() => expect(document.activeElement).toBe(aviso));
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
    expect(screen.queryByRole("group", { name: MSG_DESATIVADO })).toBeNull();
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
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancelar" }));

    await user.click(botaoDesativar("Pessoa 2"));

    expect(screen.queryByRole("alert")).toBeNull();
    expect(within(screen.getByRole("dialog")).getByText("Pessoa 2")).toBeTruthy();
  });
});

describe("AreaServidores: aviso da autorizacao", () => {
  it("o sucesso do formulario aparece como grupo nomeado pela mensagem e recebe o foco", async () => {
    mocks.autorizarServidor.mockResolvedValue({ tipo: "sucesso", mensagem: "Servidor autorizado." });
    const { user } = montar();
    await user.type(screen.getByLabelText("E-mail da conta Google"), "nova@exemplo.test");

    await user.click(screen.getByRole("button", { name: "Autorizar" }));

    const aviso = await screen.findByRole("group", { name: "Servidor autorizado." });
    await waitFor(() => expect(document.activeElement).toBe(aviso));
    // One announcement: the focused group is not also a live region.
    expect(aviso.getAttribute("aria-live")).toBeNull();
    expect(aviso.getAttribute("role")).toBe("group");
  });

  it("um novo sucesso com o mesmo texto volta a tomar o foco", async () => {
    mocks.autorizarServidor.mockResolvedValue({ tipo: "sucesso", mensagem: "Servidor autorizado." });
    const { user } = montar();
    const email = screen.getByLabelText("E-mail da conta Google");
    await user.type(email, "a@exemplo.test");
    await user.click(screen.getByRole("button", { name: "Autorizar" }));
    const primeiro = await screen.findByRole("group", { name: "Servidor autorizado." });
    await waitFor(() => expect(document.activeElement).toBe(primeiro));

    await user.type(email, "b@exemplo.test");
    await user.click(screen.getByRole("button", { name: "Autorizar" }));

    await waitFor(() => {
      const segundo = screen.getByRole("group", { name: "Servidor autorizado." });
      expect(segundo).not.toBe(primeiro);
      expect(document.activeElement).toBe(segundo);
    });
  });
});
