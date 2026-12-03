import type { Gestor, Papel } from "@/server/painel/dominio";

const ROTULO_DO_PAPEL: Readonly<Record<Papel, string>> = {
  SERVIDOR_PUBLICO: "Servidor público",
  ADMINISTRADOR: "Administrador",
  USUARIO: "Usuário",
};

/** Up to two initials of a name ("Ana Souza" → "AS"); a lone word gives one. */
export function iniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/u).filter((parte) => parte !== "");
  const primeira = partes[0]?.[0] ?? "";
  const ultima = partes.length > 1 ? (partes[partes.length - 1]?.[0] ?? "") : "";
  return `${primeira}${ultima}`.toLocaleUpperCase("pt-BR");
}

/** Name, role and initials of the signed-in manager (no token, no e-mail). */
export function GestorBadge({ gestor }: { gestor: Pick<Gestor, "nome" | "papel"> }) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2.5">
      <span
        aria-hidden="true"
        className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#DCE7F7] text-[13px] font-extrabold text-[#1C4FA6]"
      >
        {iniciais(gestor.nome)}
      </span>
      <div className="min-w-0">
        <p className="truncate text-[14px] font-bold text-ink">{gestor.nome}</p>
        <p className="text-[12.5px] text-ink-3">{ROTULO_DO_PAPEL[gestor.papel]}</p>
      </div>
    </div>
  );
}
