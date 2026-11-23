"use client";

import { useFormStatus } from "react-dom";

import { sair } from "@/features/entrar/actions";
import { Button } from "@/ui/Button";
import { Icon } from "@/ui/Icon";

function BotaoSair() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant="secondary" pending={pending} className="w-full">
      <Icon name="logout" />
      Sair
    </Button>
  );
}

/** "Sair" (AC-9): a form posting the `sair` Server Action, never a GET link. */
export function SairButton() {
  return (
    <form action={sair}>
      <BotaoSair />
    </form>
  );
}
