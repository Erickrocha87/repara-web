"use client";

import { useRef, useState } from "react";

import type { Servidor } from "@/server/painel/dominio";
import { avisarSucesso } from "@/ui/Notificacoes";
import { EmptyState } from "@/ui/States";

import { DialogoAcao, type AlvoDaAcao } from "./DialogoAcao";
import { DialogoLink } from "./DialogoLink";
import type { LinkParaCopiar } from "./estado";
import { FormularioAutorizacao } from "./FormularioAutorizacao";
import { TabelaServidores } from "./TabelaServidores";

/**
 * "Convite enviado para o e-mail da pessoa. O link vale 1 dia…" becomes the toast's title (the
 * first sentence) and its description (the rest).
 */
export function partesDoAviso(mensagem: string): { titulo: string; descricao?: string } {
  const fim = mensagem.indexOf(". ");
  if (fim < 0) return { titulo: mensagem };
  return { titulo: mensagem.slice(0, fim + 1), descricao: mensagem.slice(fim + 2) };
}

/**
 * Interactive part of `/admin/servidores`: the invitation form, the list, the single confirmation
 * dialog of the row actions and the dialog of a link to copy (when the e-mail did not go out). It
 * receives plain data only (never a token or a repository); the mutations are Server Actions that
 * re-check the session and the role.
 *
 * A success is a toast (the toaster owns the live region that announces it). A row action
 * refreshes the list and its button may be gone (a deactivated row loses "Desativar"), so focus
 * goes back to the list, which is focusable for that.
 */
export function AreaServidores({ servidores }: { servidores: readonly Servidor[] }) {
  const [alvo, setAlvo] = useState<AlvoDaAcao | undefined>(undefined);
  const [link, setLink] = useState<LinkParaCopiar | undefined>(undefined);
  const lista = useRef<HTMLDivElement>(null);

  const anunciar = (mensagem: string, novoLink?: LinkParaCopiar) => {
    const { titulo, descricao } = partesDoAviso(mensagem);
    avisarSucesso(titulo, { id: "servidores", duracao: 6000, ...(descricao === undefined ? {} : { descricao }) });
    // The link dialog takes focus; closing it returns to the page.
    setLink(novoLink);
  };

  return (
    <div className="flex flex-col gap-6">
      <FormularioAutorizacao onSucesso={anunciar} />

      <div ref={lista} tabIndex={-1} aria-label="Lista de servidores" className="outline-none">
        {servidores.length === 0 ? (
          <EmptyState title="Nenhum servidor convidado." />
        ) : (
          <TabelaServidores servidores={servidores} onAcao={(servidor, acao) => setAlvo({ servidor, acao })} />
        )}
      </div>

      <DialogoAcao
        alvo={alvo}
        onFechar={() => setAlvo(undefined)}
        onSucesso={(mensagem, novoLink) => {
          setAlvo(undefined);
          anunciar(mensagem, novoLink);
          // The dialog gives focus back to the row's button; when the refreshed row no longer has
          // it, focus would fall to the page: the list takes it instead.
          if (novoLink === undefined) {
            window.setTimeout(() => {
              const ativo = document.activeElement;
              if (ativo === null || ativo === document.body || !ativo.isConnected) lista.current?.focus();
            }, 300);
          }
        }}
      />

      <DialogoLink link={link} onFechar={() => setLink(undefined)} />
    </div>
  );
}
