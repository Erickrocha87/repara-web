import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import type { Resultado } from "@/server/api/falhas";
import type { InicioLogin, PedidoEntrada, SessaoGestor } from "@/server/painel/dominio";

import { ambiente } from "./ambiente";
import { esquecerSessao, painelDoTeste, registrarSessao, type SessaoAberta } from "./contexto";
import { exigirOk, registrarSentinela, resultadoDe } from "./sigilo";

/**
 * Staff login through the panel's own adapters (spec "Design", `login.ts`): `iniciar` gives the
 * nonce, `java tools/be0/StubGoogle.java token` mints an RS256 ID token for the panel client
 * (aud `be0-painel.local`) into a file in `<BE0>`, which is read and deleted at once, then
 * `entrar`. No token, nonce, `vinculo`, sub or e-mail is printed; all are sentinels.
 */

export type Identidade = { sub: string; email: string; nome: string };

/** Seeded administrator of the BE-0 database (BE-0 README, "ID token for a driver"). */
export const ADMIN: Identidade = {
  sub: "be0-google-sub-admin",
  email: "admin@be0.example.test",
  nome: "Admin BE0",
};

/** The run's servant (spec AC-6). */
export function servidorDaRodada(): Identidade {
  const { rodada } = ambiente();
  return {
    sub: `wd8-sub-servidor-${rodada}`,
    email: `wd8-${rodada}@be0.example.test`,
    nome: `Servidor WD8 ${rodada}`,
  };
}

/** A Google account that is not on the allowlist. */
export function foraDaLista(): Identidade {
  const { rodada } = ambiente();
  return {
    sub: `wd8-sub-fora-${rodada}`,
    email: `wd8-fora-${rodada}@be0.example.test`,
    nome: `Fora WD8 ${rodada}`,
  };
}

const CLIENTE_PAINEL = "be0-painel.local";
const JANELA_MS = 60_000;
// Backend: nonce 20/min and login 10/min per IP (docs/API_CONTRACT.md, "Authentication").
const MAX_NONCES = 16;
const MAX_LOGINS = 8;
const marcasNonce: number[] = [];
const marcasLogin: number[] = [];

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

function executarJava(argumentos: readonly string[], cwd: string): Promise<number> {
  return new Promise((resolver) => {
    // No shell; the child's output is discarded (it prints only a file name and a length).
    execFile(
      "java",
      [...argumentos],
      { cwd, windowsHide: true, timeout: 120_000 },
      (erro) => {
        if (erro === null) {
          resolver(0);
          return;
        }
        // Never rethrow `erro`: its message carries the command line (sub, e-mail).
        resolver(typeof erro.code === "number" ? erro.code : -1);
      },
    );
  });
}

/** Mints an ID token for `identidade` bound to `nonce`; the token file is deleted at once. */
export async function mintarIdToken(identidade: Identidade, nonce: string): Promise<string> {
  const { be0Dir, backendDir } = ambiente();
  const sufixo = randomUUID();
  const arquivoNonce = path.join(be0Dir, `wd8-nonce-${sufixo}.txt`);
  const arquivoToken = path.join(be0Dir, `wd8-idtoken-${sufixo}.txt`);
  registrarSentinela(identidade.sub, identidade.email, identidade.nome);
  try {
    await writeFile(arquivoNonce, nonce, "ascii");
    const codigo = await executarJava(
      [
        "tools/be0/StubGoogle.java",
        "token",
        be0Dir,
        "--saida",
        arquivoToken,
        "--aud",
        CLIENTE_PAINEL,
        "--sub",
        identidade.sub,
        "--email",
        identidade.email,
        "--nome",
        identidade.nome,
        "--nonce-arquivo",
        arquivoNonce,
      ],
      backendDir,
    );
    if (codigo !== 0) throw new Error(`StubGoogle token falhou (saída ${codigo})`);
    const token = (await readFile(arquivoToken, "ascii")).trim();
    registrarSentinela(token);
    return token;
  } finally {
    await rm(arquivoToken, { force: true });
    await rm(arquivoNonce, { force: true });
  }
}

/** `iniciar` with the run's client IP, paced under the per-IP nonce limit. */
export async function iniciarLogin(): Promise<Resultado<InicioLogin>> {
  await aguardarVaga(marcasNonce, MAX_NONCES);
  const resultado = await painelDoTeste().autenticacao.iniciar(ambiente().ipCliente);
  if (resultado.ok) registrarSentinela(resultado.valor.nonce, resultado.valor.vinculo);
  return resultado;
}

/** `entrar` with the run's client IP, paced under the per-IP login limit. */
export async function enviarEntrada(pedido: PedidoEntrada): Promise<Resultado<SessaoGestor>> {
  await aguardarVaga(marcasLogin, MAX_LOGINS);
  const resultado = await painelDoTeste().autenticacao.entrar(pedido, ambiente().ipCliente);
  if (resultado.ok) registrarSentinela(resultado.valor.token, resultado.valor.gestor.nome);
  return resultado;
}

export type TentativaEntrada = {
  resultado: Resultado<SessaoGestor>;
  /** The request sent (to check that a reused one is refused). Sensitive: never print. */
  pedido: PedidoEntrada;
};

/** Full sign-in of `identidade`: nonce, stub ID token, `entrar`. Does not register the session. */
export async function entrarComo(identidade: Identidade): Promise<TentativaEntrada> {
  const inicio = exigirOk(await iniciarLogin(), "iniciar (POST /gestor/sessao/nonce)");
  const idToken = await mintarIdToken(identidade, inicio.nonce);
  const pedido: PedidoEntrada = { idToken, vinculo: inicio.vinculo };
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
 * A deactivated row is authorized again (the backend reactivates it with `200` and clears its
 * Google link, so the next login binds the sub again); an absent row (a file run alone) is
 * created. Uses its own admin session, closed at once. Prints outcomes only, never the e-mail.
 */
async function garantirServidorAtivo(): Promise<void> {
  const admin = await abrirSessao(ADMIN, "admin-servidor");
  try {
    const administracao = painelDoTeste().administracaoPara(admin.token);
    const servidor = servidorDaRodada();
    const itens = exigirOk(await administracao.listar(), "listar (servidor da rodada)");
    const linha = itens.find((item) => item.email === servidor.email);
    if (linha !== undefined && linha.ativo) {
      console.log("[wd8] servidor da rodada já ativo");
      return;
    }
    const autorizado = exigirOk(
      await administracao.autorizar({ email: servidor.email, papel: "SERVIDOR_PUBLICO" }),
      "autorizar (servidor da rodada)",
    );
    console.log(
      `[wd8] servidor da rodada autorizado: linha existia ${linha !== undefined}, reativado ${autorizado.reativado}`,
    );
    if (linha !== undefined && !autorizado.reativado) {
      throw new Error("autorizar (servidor da rodada): linha desativada não veio como reativada");
    }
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
