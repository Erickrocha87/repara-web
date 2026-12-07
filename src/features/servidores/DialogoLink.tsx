"use client";

import { useState } from "react";

import { formatarDataHora } from "@/lib/format/datas";
import { Button } from "@/ui/Button";
import { Dialog } from "@/ui/Dialog";
import { Icon } from "@/ui/Icon";
import { copiarTexto } from "@/ui/copiar";

import type { LinkParaCopiar } from "./estado";

/** A relative link (`/convite#…`, backend without a panel URL) completed with this panel's origin. */
export function linkCompleto(link: string, origem: string): string {
  return link.startsWith("/") ? `${origem}${link}` : link;
}

/**
 * The link to copy when the e-mail did not go out (spec P2: shown once, never again; lost, it is
 * generated anew). It is a credential: the text says to send it only to the person, and it lives
 * only in this dialog's props (never in the URL, storage or a log). Closing the dialog drops it.
 */
export function DialogoLink({
  link,
  onFechar,
}: {
  link: LinkParaCopiar | undefined;
  onFechar: () => void;
}) {
  const [copiado, setCopiado] = useState<"sim" | "falhou" | undefined>(undefined);
  const titulo = link?.tipo === "redefinicao" ? "Link de nova senha" : "Link do convite";
  const fechar = () => {
    setCopiado(undefined);
    onFechar();
  };
  if (link === undefined) return <Dialog open={false} onClose={fechar} title={titulo}>{null}</Dialog>;

  const completo = linkCompleto(link.link, typeof window === "undefined" ? "" : window.location.origin);
  const expira = formatarDataHora(link.expiraEm);

  return (
    <Dialog open onClose={fechar} title={titulo}>
      <div className="flex flex-col gap-4">
        <p className="text-[15.5px] leading-[1.45] text-ink-2">
          O e-mail não foi enviado. Copie o link e mande só para{" "}
          <strong className="text-ink">{link.nome}</strong>, por um canal privado. Ele vale
          {expira === undefined ? " 1 dia" : ` até ${expira}`} e só pode ser usado uma vez. Depois
          de fechar esta janela ele não aparece de novo.
        </p>

        <label className="flex flex-col gap-1.5 text-[14px] font-bold text-ink">
          Link
          <input
            readOnly
            value={completo}
            onFocus={(evento) => evento.currentTarget.select()}
            className="min-h-11 rounded-10 bg-soft px-3 font-mono text-[13.5px] text-ink shadow-[inset_0_0_0_1px_var(--color-line)]"
          />
        </label>

        <p role="status" className="min-h-5 text-[14px] font-semibold text-ink-2">
          {copiado === "sim" ? "Link copiado." : copiado === "falhou" ? "Não foi possível copiar. Selecione o link e copie." : ""}
        </p>

        <div className="flex justify-end gap-3 border-t border-line pt-4">
          <Button variant="secondary" onClick={fechar}>
            Concluir
          </Button>
          <Button
            variant="primary"
            onClick={() => {
              void copiarTexto(completo).then((feito) => setCopiado(feito ? "sim" : "falhou"));
            }}
          >
            <Icon name="copy" size={16} />
            Copiar link
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
