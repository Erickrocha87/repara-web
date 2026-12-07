"use client";

import { useFormStatus } from "react-dom";

import { sair } from "@/features/entrar/actions";
import { Button } from "@/ui/Button";
import { Icon } from "@/ui/Icon";

function BotaoSair({ compacto, discreto }: { compacto: boolean; discreto: boolean }) {
  const { pending } = useFormStatus();
  if (discreto) {
    // Quiet action beside a primary one (error screens).
    return (
      <Button type="submit" variant="ghost" size="lg" pending={pending}>
        Sair do painel
      </Button>
    );
  }
  if (compacto) {
    // Icon-only in the side bar (design): the accessible name stays "Sair".
    return (
      <Button
        type="submit"
        variant="ghost"
        pending={pending}
        aria-label="Sair"
        title="Sair"
        className="size-10 min-h-10! px-0!"
      >
        {pending ? null : <Icon name="logout" size={16} />}
      </Button>
    );
  }
  return (
    <Button type="submit" variant="secondary" pending={pending} className="w-full">
      <Icon name="logout" />
      Sair
    </Button>
  );
}

/** "Sair" (AC-9): a form posting the `sair` Server Action, never a GET link. */
export function SairButton({ compacto = false, discreto = false }: { compacto?: boolean; discreto?: boolean }) {
  return (
    <form action={sair} className={compacto ? "shrink-0" : undefined}>
      <BotaoSair compacto={compacto} discreto={discreto} />
    </form>
  );
}
