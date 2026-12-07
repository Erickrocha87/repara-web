"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { executarComSessao } from "@/server/session/dal";

import {
  erroDeFoto,
  erroDeNome,
  mensagemDaFalhaDoPerfil,
  MSG_FOTO_REMOVIDA,
  MSG_FOTO_SALVA,
  MSG_NOME_SALVO,
  normalizarNome,
  type EstadoPerfil,
} from "./estado";

/**
 * Server Actions of "Meu perfil". Each one checks the session first (`executarComSessao`): without
 * one nothing is sent. The backend takes the row from the token, so a forged form cannot touch
 * another person's profile. The page and the whole panel layout are revalidated, so the new name
 * and photo show in the top bar at once. A 401 goes to `/entrar?expirou=1`. Nothing is logged.
 */

function revalidar(): void {
  revalidatePath("/", "layout");
}

function proximo(anterior: EstadoPerfil): number {
  return anterior.tipo === "inicial" ? 1 : anterior.numero + 1;
}

export async function salvarNome(anterior: EstadoPerfil, formData: FormData): Promise<EstadoPerfil> {
  const numero = proximo(anterior);
  const bruto = formData.get("nome");
  const nome = typeof bruto === "string" ? normalizarNome(bruto) : "";
  const erro = erroDeNome(nome);
  if (erro !== undefined) return { tipo: "erro", mensagem: erro, campo: "nome", numero };

  const resposta = await executarComSessao(({ perfil }) => perfil().atualizarNome(nome));
  if (resposta.ok) {
    revalidar();
    return { tipo: "sucesso", mensagem: MSG_NOME_SALVO, numero };
  }
  if (resposta.falha.tipo === "naoAutenticado") redirect("/entrar?expirou=1");
  return { tipo: "erro", mensagem: mensagemDaFalhaDoPerfil(resposta.falha, "nome"), campo: "nome", numero };
}

export async function enviarFoto(anterior: EstadoPerfil, formData: FormData): Promise<EstadoPerfil> {
  const numero = proximo(anterior);
  const arquivo = formData.get("foto");
  if (!(arquivo instanceof Blob)) {
    return { tipo: "erro", mensagem: erroDeFoto({ size: 0, type: "" }) ?? "", campo: "foto", numero };
  }
  const erro = erroDeFoto(arquivo);
  if (erro !== undefined) return { tipo: "erro", mensagem: erro, campo: "foto", numero };

  const resposta = await executarComSessao(({ perfil }) => perfil().trocarFoto(arquivo));
  if (resposta.ok) {
    revalidar();
    return { tipo: "sucesso", mensagem: MSG_FOTO_SALVA, numero };
  }
  if (resposta.falha.tipo === "naoAutenticado") redirect("/entrar?expirou=1");
  return { tipo: "erro", mensagem: mensagemDaFalhaDoPerfil(resposta.falha, "foto"), campo: "foto", numero };
}

export async function removerFoto(anterior: EstadoPerfil): Promise<EstadoPerfil> {
  const numero = proximo(anterior);
  const resposta = await executarComSessao(({ perfil }) => perfil().removerFoto());
  if (resposta.ok) {
    revalidar();
    return { tipo: "sucesso", mensagem: MSG_FOTO_REMOVIDA, numero };
  }
  if (resposta.falha.tipo === "naoAutenticado") redirect("/entrar?expirou=1");
  return { tipo: "erro", mensagem: mensagemDaFalhaDoPerfil(resposta.falha, "foto"), campo: "foto", numero };
}
