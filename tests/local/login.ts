import { randomUUID } from "node:crypto";

import type { Resultado } from "@/server/api/falhas";
import type { PedidoEntradaSenha, SessaoGestor } from "@/server/painel/dominio";

import { ambiente } from "./ambiente";
import { esquecerSessao, painelDoTeste, registrarSessao, type SessaoAberta } from "./contexto";
import { exigirOk, registrarSentinela, resultadoDe } from "./sigilo";

/**
 * Staff login through the panel's own adapters, by e-mail and password only: the panel has no
 * Google sign-in any more (access by invitation, ADR-021). The seeded administrator's password
 * comes from `WD8_SENHA_GESTOR` (set once in the BE-0 database with `tools/convite` or
 * `tools/senha` of the backend); the run's servant gets a throwaway password when its invitation
 * is accepted (`garantirServidorAtivo`). No password, token or e-mail is printed; all are sentinels.
 */

export type Identidade = { email: string; nome: string };

/** Seeded administrator of the BE-0 database (BE-0 README). */
export const ADMIN: Identidade = {
  email: "admin@be0.example.test",
  nome: "Admin BE0",
};

/** The run's servant (spec AC-6). */
export function servidorDaRodada(): Identidade {
  const { rodada } = ambiente();
  return {
    email: `wd8-${rodada}@be0.example.test`,
    nome: `Servidor WD8 ${rodada}`,
  };
}

/** An e-mail that is not on the allowlist. */
export function foraDaLista(): Identidade {
  const { rodada } = ambiente();
  return {
    email: `wd8-fora-${rodada}@be0.example.test`,
    nome: `Fora WD8 ${rodada}`,
  };
}

const JANELA_MS = 60_000;
// Backend: password login 10/min per IP (docs/API_CONTRACT.md, "Authentication").
const MAX_LOGINS = 8;
const marcasLogin: number[] = [];
/** Passwords known to this run, by e-mail (never printed). */
const senhas = new Map<string, string>();

async function aguardarVaga(marcas: number[], maximo: number): Promise<void> {
  for (;;) {
    const agora = Date.now();
    while (marcas.length > 0 && agora - marcas[0] >= JANELA_MS) marcas.shift();
    if (marcas.length < maximo) {
      marcas.push(agora);
      return;
    }
    const espera = JANELA_MS - (agora - marcas[0]) + 250;
    console.log(`[wd8] limite de login por IP: aguardando ${Math.ceil(espera / 1000)} s`);
    await new Promise((resolver) => setTimeout(resolver, espera));
  }
}

/** Keeps the password a test just created for `email` (an accepted invitation). */
export function lembrarSenha(email: string, senha: string): void {
  registrarSentinela(senha);
  senhas.set(email, senha);
}

/** The password of `identidade`: the administrator's from the environment, others from this run. */
function senhaDe(identidade: Identidade): string {
  if (identidade.email === ADMIN.email) {
    const senha = process.env.WD8_SENHA_GESTOR;
    if (senha === undefined || senha === "") {
      throw new Error("defina WD8_SENHA_GESTOR (senha do administrador semeado; o painel não tem mais Google)");
    }
    registrarSentinela(senha);
    return senha;
  }
  // Unknown e-mails (outside the list) get a random password: the login must refuse them.
  const senha = senhas.get(identidade.email) ?? `fora-${randomUUID()}`;
  registrarSentinela(senha);
  return senha;
}

/** Password sign-in with the run's client IP, paced under the per-IP login limit. */
export async function enviarEntrada(pedido: PedidoEntradaSenha): Promise<Resultado<SessaoGestor>> {
  await aguardarVaga(marcasLogin, MAX_LOGINS);
  const resultado = await painelDoTeste().autenticacao.entrarComSenha(pedido, ambiente().ipCliente);
  if (resultado.ok) registrarSentinela(resultado.valor.token, resultado.valor.gestor.nome);
  return resultado;
}

export type TentativaEntrada = {
  resultado: Resultado<SessaoGestor>;
  /** The request sent. Sensitive: never print. */
  pedido: PedidoEntradaSenha;
};

/** Signs `identidade` in with its password. Does not register the session. */
export async function entrarComo(identidade: Identidade): Promise<TentativaEntrada> {
  registrarSentinela(identidade.email, identidade.nome);
  const pedido: PedidoEntradaSenha = { email: identidade.email, senha: senhaDe(identidade) };
  return { resultado: await enviarEntrada(pedido), pedido };
}

/** Signs in and registers the session for `encerrarSessoes` (AC-13). */
export async function abrirSessao(identidade: Identidade, rotulo: string): Promise<SessaoAberta> {
  const { resultado } = await entrarComo(identidade);
  const sessao = exigirOk(resultado, `entrar (${rotulo})`);
  const aberta: SessaoAberta = {
    rotulo,
    token: sessao.token,
    papel: sessao.gestor.papel,
    nome: sessao.gestor.nome,
  };
  registrarSessao(aberta);
  console.log(`[wd8] sessão ${rotulo} aberta (papel ${aberta.papel})`);
  return aberta;
}

/**
 * Makes sure the run's servant row is active: `sessao-admin` deactivates it at its end (AC-6).
 * A deactivated, pending or absent row is invited (V18) and the invitation accepted at once
 * with a throwaway password (the link comes back because the local backend sends no e-mail);
 * The password is kept in memory for the servant's sign-in. Uses its own admin session, closed at once. Prints outcomes only, never the e-mail.
 */
async function garantirServidorAtivo(): Promise<void> {
  const admin = await abrirSessao(ADMIN, "admin-servidor");
  try {
    const administracao = painelDoTeste().administracaoPara(admin.token);
    const servidor = servidorDaRodada();
    const itens = exigirOk(await administracao.listar(), "listar (servidor da rodada)");
    const linha = itens.find((item) => item.email === servidor.email);
    if (linha !== undefined && linha.ativo && linha.vinculado) {
      console.log("[wd8] servidor da rodada já ativo");
      return;
    }
    // V18: only an accepted invitation lets the row in. Locally no e-mail goes out, so the link
    // comes back; it is accepted here with a throwaway password, and Google works afterwards.
    const convidado = exigirOk(
      await administracao.convidar({ email: servidor.email, papel: "SERVIDOR_PUBLICO" }),
      "convidar (servidor da rodada)",
    );
    console.log(
      `[wd8] servidor da rodada convidado: linha existia ${linha !== undefined}, nova ${convidado.novo}, e-mail enviado ${convidado.emailEnviado}`,
    );
    if (convidado.link === undefined) {
      throw new Error("convidar (servidor da rodada): sem link para aceitar (desligue o e-mail no backend local)");
    }
    const token = convidado.link.slice(convidado.link.indexOf("#") + 1);
    const senha = `rodada-${randomUUID()}`;
    registrarSentinela(token, senha);
    senhas.set(servidor.email, senha);
    const aceito = exigirOk(
      await painelDoTeste().autenticacao.aceitarConvite({ token, senha }),
      "aceitar convite (servidor da rodada)",
    );
    const fechada = await painelDoTeste().autenticacao.encerrar(aceito.token);
    console.log(`[wd8] convite aceito; sessão do aceite encerrada: ${resultadoDe(fechada)}`);
  } finally {
    const resultado = await painelDoTeste().autenticacao.encerrar(admin.token);
    esquecerSessao(admin.rotulo);
    console.log(`[wd8] encerrar sessão ${admin.rotulo}: ${resultadoDe(resultado)}`);
  }
}

let servidorAtivo: Promise<void> | undefined;

/**
 * Signs the run's servant in (sessions V1/V2 of the spec), after making sure its row is active
 * (once per run). Registered for `encerrarSessoes` like any other session.
 */
export async function abrirSessaoDoServidor(rotulo: string): Promise<SessaoAberta> {
  servidorAtivo ??= garantirServidorAtivo();
  await servidorAtivo;
  return abrirSessao(servidorDaRodada(), rotulo);
}
