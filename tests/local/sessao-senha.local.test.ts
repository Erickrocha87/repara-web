import { afterAll, describe, expect, it } from "vitest";

import { ambiente, estadoDoAmbiente } from "./ambiente";
import {
  encerrarSessoes,
  imprimirPedidos,
  painelDoTeste,
  registrarSessao,
  totalDePedidos,
} from "./contexto";
import { ADMIN } from "./login";
import { confirmar, exigirOk, registrarSentinela, resultadoDe } from "./sigilo";

/**
 * Login por e-mail e senha contra o backend local (spec `docs/specs/2026-12-02-login-email-senha.md`,
 * FS4; AC-1, AC-2, AC-5). Opt-in two ways: the WD8 variables (see `ambiente.ts`) and
 * `WD8_SENHA_GESTOR`, the password of the seeded administrator `admin@be0.example.test`, set in
 * the BE-0 database by the operator (`tools/senha/README.md`, `tools/be0/README.md` in the
 * backend). The password comes only from the environment: never versioned, never printed
 * (a sentinel for the secrecy check). The backend must run with `REPARA_GESTOR_LOGIN_SENHA=true`.
 *
 * The e-mail lockout case (5 failures, then 429) is a further opt-in, `WD8_LOCKOUT_SENHA=1`: each
 * failure also counts toward the per-IP lockout (20 per hour, shared with the Google login), so
 * it can block the Google login of the other files of this suite for up to an hour. Prints
 * statuses and booleans only.
 */

const estado = estadoDoAmbiente();
const senhaDoAdmin = process.env.WD8_SENHA_GESTOR;
const ativo = estado.ativo && senhaDoAdmin !== undefined && senhaDoAdmin !== "";
const comLockout = ativo && process.env.WD8_LOCKOUT_SENHA === "1";

if (estado.ativo && !ativo) {
  console.log("[wd8] sessao-senha ignorada: WD8_SENHA_GESTOR ausente");
}

describe.skipIf(!ativo)("login por e-mail e senha", () => {
  const inicio = ativo ? totalDePedidos() : 0;
  const senha = senhaDoAdmin ?? "";
  if (ativo) registrarSentinela(senha, ADMIN.email);

  afterAll(async () => {
    await encerrarSessoes();
    imprimirPedidos("sessao-senha", inicio);
  });

  it("e-mail e senha corretos abrem a sessao, que vale em gestorAtual (AC-1)", async () => {
    const { autenticacao } = painelDoTeste();
    const resultado = await autenticacao.entrarComSenha(
      { email: ADMIN.email, senha },
      ambiente().ipCliente,
    );
    expect(resultadoDe(resultado)).toBe("ok");
    const sessao = exigirOk(resultado, "entrarComSenha");
    registrarSentinela(sessao.token);
    registrarSessao({
      rotulo: "senha",
      token: sessao.token,
      papel: sessao.gestor.papel,
      nome: sessao.gestor.nome,
    });
    confirmar(Number.isFinite(Date.parse(sessao.expiraEm)), "expiraEm e um instante");

    const atual = exigirOk(await autenticacao.gestorAtual(sessao.token), "gestorAtual");
    expect(atual.papel).toBe(sessao.gestor.papel);
    confirmar(atual.nome === sessao.gestor.nome, "nome de gestorAtual igual ao da sessao");
  });

  it("senha errada e e-mail inexistente dao a mesma falha credenciaisInvalidas (AC-2)", async () => {
    const { autenticacao } = painelDoTeste();
    const ip = ambiente().ipCliente;
    registrarSentinela(`${senha}-errada`);

    const errada = await autenticacao.entrarComSenha({ email: ADMIN.email, senha: `${senha}-errada` }, ip);
    const inexistente = await autenticacao.entrarComSenha(
      { email: `wd8-senha-inexistente-${ambiente().rodada}@be0.example.test`, senha },
      ip,
    );

    expect(resultadoDe(errada)).toBe("credenciaisInvalidas");
    expect(resultadoDe(inexistente)).toBe("credenciaisInvalidas");
  });

  it.skipIf(!comLockout)("a 6a falha do mesmo e-mail em 15 min vira limiteExcedido (AC-5)", async () => {
    const { autenticacao } = painelDoTeste();
    const ip = ambiente().ipCliente;
    const email = `wd8-senha-lockout-${ambiente().rodada}@be0.example.test`;
    registrarSentinela(email);

    const saidas: string[] = [];
    for (let i = 0; i < 6; i += 1) {
      saidas.push(resultadoDe(await autenticacao.entrarComSenha({ email, senha: "senha-qualquer-12" }, ip)));
    }

    expect(saidas.slice(0, 5)).toEqual(Array(5).fill("credenciaisInvalidas"));
    expect(saidas[5]).toBe("limiteExcedido");
  });
});
