/**
 * State and text of "Meu perfil" (backend V19). App-owned pt-BR only: never the server's text,
 * the photo or another person's data.
 */

import type { PainelFailure } from "@/server/api/falhas";
import { mensagemDaFalha } from "@/server/api/falhas";

export const NOME_MIN = 2;
export const NOME_MAX = 120;
/** 4 MB, not the backend's 5: Vercel Functions refuse request bodies above 4.5 MB. */
export const MAX_BYTES_FOTO = 4 * 1024 * 1024;
export const TIPOS_FOTO = ["image/jpeg", "image/png"] as const;

export type EstadoPerfil =
  | { tipo: "inicial" }
  | { tipo: "sucesso"; mensagem: string; numero: number }
  | { tipo: "erro"; mensagem: string; campo?: "nome" | "foto"; numero: number };

export const ESTADO_PERFIL_INICIAL: EstadoPerfil = { tipo: "inicial" };

export const MSG_NOME_SALVO = "Nome atualizado.";
export const MSG_FOTO_SALVA = "Foto atualizada.";
export const MSG_FOTO_REMOVIDA = "Foto removida.";
export const MSG_NOME_INVALIDO = "Use de 2 a 120 letras. Pode ter acentos, espaços, ponto, hífen e apóstrofo.";
export const MSG_FOTO_INVALIDA = "Escolha uma foto JPG ou PNG de até 4 MB.";

/** Same rule as the backend (`PerfilGestorService`): letters of any script, marks, digits, `. ' -`. */
const NOME_VALIDO = /^[\p{L}\p{M}\p{Nd} .'-]+$/u;

export function normalizarNome(nome: string): string {
  return nome.trim().replace(/\s+/g, " ");
}

/** Message for a typed name, or `undefined` when acceptable. */
export function erroDeNome(nome: string): string | undefined {
  const limpo = normalizarNome(nome);
  const tamanho = [...limpo].length;
  if (tamanho < NOME_MIN || tamanho > NOME_MAX || !NOME_VALIDO.test(limpo)) return MSG_NOME_INVALIDO;
  return undefined;
}

/** Message for a chosen file, or `undefined` when it may be sent (the backend checks the bytes). */
export function erroDeFoto(arquivo: { size: number; type: string }): string | undefined {
  if (arquivo.size === 0 || arquivo.size > MAX_BYTES_FOTO) return MSG_FOTO_INVALIDA;
  return (TIPOS_FOTO as readonly string[]).includes(arquivo.type) ? undefined : MSG_FOTO_INVALIDA;
}

/** A backend failure as text: the field rules are ours, the rest is the shared table. */
export function mensagemDaFalhaDoPerfil(falha: PainelFailure, campo: "nome" | "foto"): string {
  if (falha.tipo === "requisicaoInvalida") return campo === "nome" ? MSG_NOME_INVALIDO : MSG_FOTO_INVALIDA;
  if (falha.tipo === "desconhecida" && (falha.status === 413 || falha.status === 415)) return MSG_FOTO_INVALIDA;
  return mensagemDaFalha(falha);
}
