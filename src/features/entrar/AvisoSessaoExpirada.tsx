"use client";

import { useEffect } from "react";

import { avisarFalha } from "@/ui/Notificacoes";

/**
 * Red toast for `/entrar?expirou=1` (owner decision 2026-12-04, instead of the inline line).
 * `expirou` is then dropped from the address, so a reload or a copied link does not say it again;
 * the other parameters stay. Renders nothing. The fixed id keeps a second run (Strict Mode) from
 * stacking another toast.
 */
export function AvisoSessaoExpirada() {
  useEffect(() => {
    avisarFalha("Sua sessão expirou", { descricao: "Entre novamente.", id: "sessao-expirada", duracao: 6000 });
    const url = new URL(window.location.href);
    if (url.searchParams.has("expirou")) {
      url.searchParams.delete("expirou");
      window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
    }
  }, []);
  return null;
}
