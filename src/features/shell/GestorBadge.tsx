import type { Papel } from "@/server/painel/dominio";

/** Role as the panel shows it (the account menu of the top bar). */
export const ROTULO_DO_PAPEL: Readonly<Record<Papel, string>> = {
  SERVIDOR_PUBLICO: "Servidor público",
  ADMINISTRADOR: "Administrador",
  USUARIO: "Usuário",
};

/** Up to two initials of a name ("Ana Souza" → "AS"); a lone word gives one; letters only. */
export function iniciais(nome: string): string {
  // Letters only: a name such as "Servidor (demonstração)" must not give "S(".
  const partes = nome
    .split(/[^\p{L}]+/u)
    .filter((parte) => parte !== "");
  const primeira = partes[0]?.[0] ?? "";
  const ultima = partes.length > 1 ? (partes[partes.length - 1]?.[0] ?? "") : "";
  return `${primeira}${ultima}`.toLocaleUpperCase("pt-BR");
}
