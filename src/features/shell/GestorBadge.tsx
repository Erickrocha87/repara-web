import type { Gestor, Papel } from "@/server/painel/dominio";
import { Icon } from "@/ui/Icon";

const ROTULO_DO_PAPEL: Readonly<Record<Papel, string>> = {
  SERVIDOR_PUBLICO: "Servidor público",
  ADMINISTRADOR: "Administrador",
  USUARIO: "Usuário",
};

/** Name and role of the signed-in manager (no token, no e-mail). */
export function GestorBadge({ gestor }: { gestor: Pick<Gestor, "nome" | "papel"> }) {
  return (
    <div className="flex items-center gap-3">
      <span
        aria-hidden="true"
        className="flex size-9 shrink-0 items-center justify-center rounded-pill bg-brand-tint text-brand-ink"
      >
        <Icon name="user" />
      </span>
      <div className="min-w-0">
        <p className="truncate text-[14.5px] font-bold text-ink">{gestor.nome}</p>
        <p className="text-[13.5px] text-ink-3">{ROTULO_DO_PAPEL[gestor.papel]}</p>
      </div>
    </div>
  );
}
