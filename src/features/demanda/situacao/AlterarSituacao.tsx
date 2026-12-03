"use client";

import { useActionState, useEffect, useRef, useState } from "react";

import { STATUS_ENCERRADOS, type StatusDemanda } from "@/server/painel/dominio";
import { Button } from "@/ui/Button";
import { Dialog } from "@/ui/Dialog";
import { TextField } from "@/ui/Field";
import { RadioCard } from "@/ui/RadioCard";
import { rotuloSituacao, StatusPill } from "@/ui/StatusPill";

import { alterarSituacao } from "./actions";
import {
  ESTADO_SITUACAO_INICIAL,
  MSG_MOTIVO_INVALIDO,
  MSG_PROTOCOLO_INVALIDO,
  MSG_SEM_OPCOES,
  type CampoSituacao,
  type EstadoSituacao,
} from "./estado";
import { motivoValido, protocoloValido, reabre } from "./validacao";

/**
 * "Alterar situação" (spec AC-21, AC-20, WD3). A button in the header of the demanda that
 * opens a dialog. The Server Component hands over only what the form needs (id, status,
 * protocol, concurrency token `versao`, `transicoesPermitidas`); the token is sent back as a
 * hidden field and the server compares it with the repository's, so a forged value gains
 * nothing.
 *
 * - No allowed transition: the button is disabled and described by the "no change available"
 *   sentence (for a closed demanda also by `descritoPor`, the header's "Demanda
 *   encerrada."). A closed demanda with transitions can be reopened.
 * - The dialog offers only the allowed transitions, none preselected. A defined protocol is
 *   read-only text. Without one, "Protocolo oficial" is offered for any choice and required
 *   for "Em andamento". Leaving a closed status for an open one requires "Motivo da
 *   reabertura". "Salvar situação" is disabled while the form is invalid and blocks a second
 *   submit while sending.
 * - Success closes the dialog; the page data is refreshed by the action; this component
 *   keeps a live region (`role="status"`, mounted from the start so the text is announced)
 *   with "Situação alterada para X.". Focus goes back to the button (the `Dialog` does it).
 * - Failure stays in the dialog: field errors on the field (focus moves to it), others in
 *   a summary that takes focus. A 409 says the demanda changed; the refreshed props reset
 *   the choice if it is no longer allowed.
 *
 * "Unir" (T12) sits beside this button in the header slot (`acoes` of `CabecalhoDemanda`).
 * A disabled button is `aria-disabled` rather than `disabled`, so focus is kept when the
 * refreshed data disables it.
 */

export type AlterarSituacaoProps = {
  demandaId: number;
  /** Current status, shown in the dialog. */
  status: StatusDemanda;
  numeroProtocolo?: string;
  versao: string;
  transicoes: readonly StatusDemanda[];
  encerrada: boolean;
  /** Id of the header's "Demanda encerrada.", which also describes a disabled button of a closed demanda. */
  descritoPor?: string;
  /** Opens the dialog on the first render (link from the map). */
  abrirAoCarregar?: boolean;
};

export function AlterarSituacao({
  demandaId,
  status,
  numeroProtocolo,
  versao,
  transicoes,
  encerrada,
  descritoPor,
  abrirAoCarregar = false,
}: AlterarSituacaoProps) {
  // The map's "Alterar situação" link lands here with the dialog open (`?acao=situacao`).
  const [aberto, setAberto] = useState(abrirAoCarregar && transicoes.length > 0);
  const [aviso, setAviso] = useState("");
  // True while the action runs: the dialog must not unmount (and lose the answer) meanwhile.
  const ocupado = useRef(false);

  const desabilitado = transicoes.length === 0;
  const idSemOpcoes = "alterar-situacao-sem-opcoes";
  const descricao = [encerrada ? descritoPor : undefined, idSemOpcoes]
    .filter((id) => id !== undefined)
    .join(" ");
  const fechar = () => {
    if (!ocupado.current) setAberto(false);
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        variant="primary"
        // Not `disabled`: refreshed props may leave no transition while this button holds
        // focus; a `disabled` button would drop focus to the body.
        softDisabled={desabilitado}
        aria-describedby={desabilitado ? descricao : undefined}
        onClick={() => {
          setAviso("");
          setAberto(true);
        }}
      >
        Alterar situação
      </Button>
      {desabilitado ? (
        <p id={idSemOpcoes} className="text-[13.5px] text-ink-3">
          {MSG_SEM_OPCOES}
        </p>
      ) : null}
      <p role="status" className={aviso === "" ? "sr-only" : "text-[13.5px] font-bold text-brand"}>
        {aviso}
      </p>

      <Dialog
        open={aberto && !desabilitado}
        onClose={fechar}
        title="Alterar situação"
      >
        <FormularioSituacao
          demandaId={demandaId}
          status={status}
          numeroProtocolo={numeroProtocolo}
          versao={versao}
          transicoes={transicoes}
          onOcupado={(valor) => {
            ocupado.current = valor;
          }}
          onSucesso={(mensagem) => {
            setAviso(mensagem);
            setAberto(false);
          }}
          onCancelar={fechar}
        />
      </Dialog>
    </div>
  );
}

/** What each target means (design copy). */
const DESCRICAO_DA_OPCAO: Readonly<Record<StatusDemanda, string>> = {
  ABERTA: "Volta para a fila como aberta.",
  EM_ANDAMENTO: "O órgão responsável recebeu e vai atuar.",
  RESOLVIDA: "O problema foi corrigido. Encerra a demanda e some do mapa público.",
  REJEITADA: "Não procede ou não cabe à prefeitura. Encerra a demanda.",
};

function FormularioSituacao({
  demandaId,
  status,
  numeroProtocolo,
  versao,
  transicoes,
  onOcupado,
  onSucesso,
  onCancelar,
}: Pick<
  AlterarSituacaoProps,
  "demandaId" | "status" | "numeroProtocolo" | "versao" | "transicoes"
> & {
  onOcupado: (ocupado: boolean) => void;
  onSucesso: (mensagem: string) => void;
  onCancelar: () => void;
}) {
  const [escolhida, setEscolhida] = useState<StatusDemanda | undefined>(undefined);
  // Typed text survives refreshed data (after a 409, say): clearing an optional protocol would
  // let a second "Salvar situação" change the status without it. If the demanda gained a
  // protocol meanwhile, the field gives way to the read-only text and nothing typed is sent.
  const [protocolo, setProtocolo] = useState("");
  const [motivo, setMotivo] = useState("");
  // Counts submissions: a repeated identical error is a new live-region content.
  const [tentativa, setTentativa] = useState(0);
  const emEnvio = useRef(false);
  const formulario = useRef<HTMLFormElement>(null);
  const resumo = useRef<HTMLDivElement>(null);

  const [estado, acao, pendente] = useActionState(
    async (anterior: EstadoSituacao, dados: FormData): Promise<EstadoSituacao> => {
      // Same-tick guard: `pendente` only changes on the next render.
      if (emEnvio.current) return anterior;
      emEnvio.current = true;
      setTentativa((n) => n + 1);
      onOcupado(true);
      try {
        const novo = await alterarSituacao(anterior, dados);
        if (novo.tipo === "sucesso") onSucesso(novo.mensagem);
        return novo;
      } finally {
        emEnvio.current = false;
        onOcupado(false);
      }
    },
    ESTADO_SITUACAO_INICIAL,
  );

  // A refreshed list (after a 409) may no longer allow the choice: it is dropped, not sent.
  const atual = escolhida !== undefined && transicoes.includes(escolhida) ? escolhida : undefined;
  // The action decides again on its own fresh read; this only shapes the form.
  const ofereceProtocolo = atual !== undefined && numeroProtocolo === undefined;
  const exigeProtocolo = atual === "EM_ANDAMENTO";
  const pedeMotivo = atual !== undefined && reabre(STATUS_ENCERRADOS.includes(status), atual);
  const protocoloPreenchido = protocolo.trim() !== "";
  const motivoPreenchido = motivo.trim() !== "";
  const protocoloOk = protocoloPreenchido ? protocoloValido(protocolo) : !exigeProtocolo;
  const valido =
    atual !== undefined &&
    (!ofereceProtocolo || protocoloOk) &&
    (!pedeMotivo || motivoValido(motivo));

  const erro = estado.tipo === "erro" && !pendente ? estado : undefined;
  const erroDoCampo = erro?.causa === "campo" ? erro.campos : undefined;
  // A filled but unacceptable value says why "Salvar situação" is disabled.
  const erroDoProtocolo =
    erroDoCampo?.numeroProtocolo ??
    (protocoloPreenchido && !protocoloValido(protocolo) ? MSG_PROTOCOLO_INVALIDO : undefined);
  const erroDoMotivo =
    erroDoCampo?.motivo ??
    (motivoPreenchido && !motivoValido(motivo) ? MSG_MOTIVO_INVALIDO : undefined);

  useEffect(() => {
    if (estado.tipo !== "erro") return;
    if (estado.causa === "campo") {
      const ordem: readonly CampoSituacao[] = ["status", "numeroProtocolo", "motivo"];
      const nome = ordem.find((candidato) => estado.campos[candidato] !== undefined);
      const campo = formulario.current?.querySelector<HTMLElement>(`[name="${nome}"]`);
      if (campo) {
        campo.focus();
        return;
      }
    }
    resumo.current?.focus();
  }, [estado]);

  return (
    <form ref={formulario} action={acao} className="flex flex-col gap-4">
      <input type="hidden" name="demandaId" value={demandaId} />
      <input type="hidden" name="versao" value={versao} />

      {erro ? (
        <div
          key={tentativa}
          ref={resumo}
          role="alert"
          tabIndex={-1}
          className="rounded-10 border border-warn bg-white p-3 text-[14px] font-semibold text-warn"
        >
          <p>{erro.mensagem}</p>
          {erro.causa === "conflito" ? (
            <p className="font-normal">Os dados foram atualizados. Revise e tente de novo.</p>
          ) : null}
        </div>
      ) : null}

      <p className="-mt-3 flex items-center gap-2 text-[14px] text-ink-3">
        Demanda {demandaId}. Hoje está <StatusPill status={status} />
      </p>

      <fieldset className="flex flex-col gap-2.5">
        <legend className="mb-2 text-[14px] font-bold">Nova situação</legend>
        {transicoes.map((opcao) => (
          <RadioCard
            key={opcao}
            name="status"
            value={opcao}
            title={rotuloSituacao(opcao)}
            description={DESCRICAO_DA_OPCAO[opcao]}
            checked={atual === opcao}
            onChange={() => setEscolhida(opcao)}
            required
            aria-invalid={erroDoCampo?.status === undefined ? undefined : true}
            aria-describedby={erroDoCampo?.status === undefined ? undefined : "erro-status"}
          />
        ))}
        {erroDoCampo?.status === undefined ? null : (
          <p id="erro-status" className="text-[13.5px] font-semibold text-warn">
            {erroDoCampo.status}
          </p>
        )}
      </fieldset>

      {numeroProtocolo === undefined ? null : (
        <p className="text-[14.5px] break-words text-ink-2">
          Protocolo oficial: <span className="font-bold text-ink">{numeroProtocolo}</span>
        </p>
      )}

      {/* No `maxLength` on these fields: it counts UTF-16 units and would silently cut a
          pasted value; the rules count code points of the normalized text. */}
      {ofereceProtocolo ? (
        <TextField
          label="Protocolo oficial"
          name="numeroProtocolo"
          value={protocolo}
          onChange={(evento) => setProtocolo(evento.target.value)}
          required={exigeProtocolo}
          autoComplete="off"
          hint={`${exigeProtocolo ? "Obrigatório para Em andamento" : "Opcional"}. De 1 a 50 caracteres. Não pode ser alterado depois de salvo.`}
          error={erroDoProtocolo}
        />
      ) : null}

      {pedeMotivo ? (
        <TextField
          label="Motivo da reabertura"
          name="motivo"
          value={motivo}
          onChange={(evento) => setMotivo(evento.target.value)}
          required
          autoComplete="off"
          hint="Obrigatório para reabrir. De 1 a 500 caracteres, em uma só linha."
          error={erroDoMotivo}
        />
      ) : null}

      <div className="-mx-6 -mb-6 flex items-center gap-2.5 border-t border-line px-6 py-4">
        <p className="flex-1 text-[13.5px] text-ink-3">
          Quem acompanha esta demanda passa a ver a nova situação.
        </p>
        <Button variant="secondary" onClick={onCancelar}>
          Cancelar
        </Button>
        <Button type="submit" variant="primary" disabled={!valido} pending={pendente}>
          Salvar situação
        </Button>
      </div>
    </form>
  );
}
