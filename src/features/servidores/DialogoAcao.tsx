"use client";

import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";

import type { Servidor } from "@/server/painel/dominio";
import { Button } from "@/ui/Button";
import { Dialog } from "@/ui/Dialog";
import { Icon } from "@/ui/Icon";

import { agirSobreServidor } from "./actions";
import {
  ESTADO_ACAO_INICIAL,
  type AcaoServidor,
  type EstadoAcaoServidor,
  type LinkParaCopiar,
} from "./estado";

/** The member and the action being confirmed. */
export type AlvoDaAcao = { servidor: Pick<Servidor, "id" | "nome">; acao: AcaoServidor };

type Texto = {
  titulo: string;
  botao: string;
  perigo: boolean;
  corpo: (nome: ReactNode) => ReactNode;
};

/** What each action says before it runs (spec AC-21: every change to an access is confirmed). */
export const TEXTO_DA_ACAO: Readonly<Record<AcaoServidor, Texto>> = {
  desativar: {
    titulo: "Desativar servidor",
    botao: "Desativar",
    perigo: true,
    corpo: (nome) => (
      <>
        Desativar {nome}? A pessoa perde o acesso ao painel, as sessões abertas são encerradas e os
        links de convite ou de nova senha deixam de funcionar.
      </>
    ),
  },
  reenviar: {
    titulo: "Reenviar convite",
    botao: "Reenviar convite",
    perigo: false,
    corpo: (nome) => (
      <>
        Gerar um novo convite para {nome}? O link anterior deixa de funcionar e o novo vale 1 dia.
      </>
    ),
  },
  cancelar: {
    titulo: "Cancelar convite",
    botao: "Cancelar convite",
    perigo: true,
    corpo: (nome) => (
      <>
        Cancelar o convite de {nome}? O link enviado deixa de funcionar e a pessoa não entra. Para
        chamá-la de novo depois, use Convidar de novo.
      </>
    ),
  },
  redefinir: {
    titulo: "Gerar link de nova senha",
    botao: "Gerar link",
    perigo: true,
    corpo: (nome) => (
      <>
        Gerar um link de nova senha para {nome}? A senha atual para de funcionar agora e as sessões
        abertas são encerradas. O link vale 1 dia e só pode ser usado uma vez.
      </>
    ),
  },
  reconvidar: {
    titulo: "Convidar de novo",
    botao: "Convidar",
    perigo: false,
    corpo: (nome) => (
      <>
        Convidar {nome} de novo, com o mesmo e-mail e papel? A pessoa só volta a entrar depois de
        aceitar o convite e criar uma senha.
      </>
    ),
  },
};

/**
 * Confirmation of a row action (deactivate, resend, cancel, new password, invite again). One
 * dialog for the whole list, opened for the chosen member and action; it names the member and says
 * what happens. Same behavior as the other panel dialogs: it cannot be closed while the action
 * runs, a second submit in the same tick is ignored, and a failure stays inside it
 * (`role="alert"`, which takes focus). Success closes it and tells the page (`onSucesso`), which
 * owns the focused notice and, when the e-mail did not go out, the link dialog.
 */
export function DialogoAcao({
  alvo,
  onFechar,
  onSucesso,
}: {
  alvo: AlvoDaAcao | undefined;
  onFechar: () => void;
  onSucesso: (mensagem: string, link: LinkParaCopiar | undefined) => void;
}) {
  // True while the action runs: the dialog must not unmount (and lose the answer) meanwhile.
  const ocupado = useRef(false);
  const fechar = () => {
    if (!ocupado.current) onFechar();
  };
  return (
    <Dialog
      open={alvo !== undefined}
      onClose={fechar}
      title={alvo === undefined ? "" : TEXTO_DA_ACAO[alvo.acao].titulo}
    >
      {alvo === undefined ? null : (
        <Formulario
          // A new target or action starts a clean form (no error of the previous one).
          key={`${alvo.servidor.id}-${alvo.acao}`}
          alvo={alvo}
          onOcupado={(valor) => {
            ocupado.current = valor;
          }}
          onSucesso={onSucesso}
          onCancelar={fechar}
        />
      )}
    </Dialog>
  );
}

function Formulario({
  alvo,
  onOcupado,
  onSucesso,
  onCancelar,
}: {
  alvo: AlvoDaAcao;
  onOcupado: (ocupado: boolean) => void;
  onSucesso: (mensagem: string, link: LinkParaCopiar | undefined) => void;
  onCancelar: () => void;
}) {
  const [tentativa, setTentativa] = useState(0);
  const emEnvio = useRef(false);
  const resumo = useRef<HTMLDivElement>(null);
  const texto = TEXTO_DA_ACAO[alvo.acao];

  const [estado, acao, pendente] = useActionState(
    async (anterior: EstadoAcaoServidor, dados: FormData): Promise<EstadoAcaoServidor> => {
      // Same-tick guard: `pendente` only changes on the next render.
      if (emEnvio.current) return anterior;
      emEnvio.current = true;
      setTentativa((n) => n + 1);
      onOcupado(true);
      try {
        const novo = await agirSobreServidor(anterior, dados);
        if (novo.tipo === "sucesso") onSucesso(novo.mensagem, novo.link);
        return novo;
      } finally {
        emEnvio.current = false;
        onOcupado(false);
      }
    },
    ESTADO_ACAO_INICIAL,
  );

  const erro = estado.tipo === "erro" && !pendente ? estado : undefined;
  useEffect(() => {
    if (estado.tipo === "erro") resumo.current?.focus();
  }, [estado]);

  return (
    <form action={acao} className="flex flex-col gap-4">
      <input type="hidden" name="id" value={alvo.servidor.id} />
      <input type="hidden" name="acao" value={alvo.acao} />

      {erro ? (
        <div
          key={tentativa}
          ref={resumo}
          role="alert"
          tabIndex={-1}
          className="flex items-start gap-3 rounded-14 bg-erro-bg px-4 py-3.5 text-[15px] leading-[1.45] font-semibold text-erro-ink"
        >
          <Icon name="alert" size={20} className="mt-px shrink-0" />
          <p>{erro.mensagem}</p>
        </div>
      ) : null}

      <p className="text-[15.5px] leading-[1.45] text-ink-2">
        {texto.corpo(<strong className="text-ink">{alvo.servidor.nome}</strong>)}
      </p>

      <div className="flex justify-end gap-3 border-t border-line pt-4">
        <Button variant="secondary" onClick={onCancelar}>
          Voltar
        </Button>
        <Button type="submit" variant={texto.perigo ? "danger" : "primary"} pending={pendente}>
          {texto.botao}
        </Button>
      </div>
    </form>
  );
}
