"use client";

import Link from "next/link";
import { useActionState, useEffect, useId, useRef, useState, type FormEvent } from "react";

import { Aviso } from "@/ui/Aviso";
import { Button } from "@/ui/Button";
import { CategoriaIcon } from "@/ui/CategoriaBadge";
import { Icon } from "@/ui/Icon";
import { Dialog } from "@/ui/Dialog";
import { TextField } from "@/ui/Field";
import { RadioCard } from "@/ui/RadioCard";
import { rotuloSituacao } from "@/ui/StatusPill";
import { ErrorState } from "@/ui/States";
import { avisarSucesso } from "@/ui/Notificacoes";

import type { StatusDemanda } from "@/server/painel/dominio";

import { CLASSES_RESUMO_DE_ERRO } from "../ocorrencia/AvisosOcorrencias";
import { buscarCandidatasUniao, unirDemandas } from "./actions";
import {
  ESTADO_UNIAO_INICIAL,
  MAX_BUSCA,
  MSG_BUSCA_FALHOU,
  MSG_ENCERRADA,
  type CandidataVista,
  type EstadoUniao,
} from "./estado";
import { irParaEntrar } from "./navegar";
import { bloqueioDeUniao, mensagemDeBloqueio, podeInverter, type DemandaDaRegra } from "./regra";

/**
 * "Unir demandas" (spec AC-22, AC-20). A button in the header of the demanda that opens a
 * dialog. The Server Component hands over only what the dialog needs (id, `relatos`, status,
 * protocol, the concurrency token `versao`); the token goes back in a hidden field and the
 * server compares it with the repository's (WD6 AC-6).
 *
 * - Closed demanda: the button is `aria-disabled` (still focusable) and points at the header's
 *   "Demanda encerrada." (`descritoPor`). If the demanda becomes closed while the dialog is
 *   open (refreshed props), the dialog stays open, says "Demanda encerrada." in the summary
 *   (which takes focus) and the merge button turns `aria-disabled`; the user closes it.
 * - The dialog loads the candidates through a Server Action when it opens (loading, empty, error
 *   and list states) and searches again, on the server, by address or number.
 * - A candidate the panel guard blocks (`regra.ts`, WD6 AC-7: a product rule, not a security
 *   boundary) is marked in its card. Choosing it shows why (and a link to the reverse direction
 *   when that one is allowed) instead of the preview; its radio and the merge button
 *   (`aria-disabled`) are described by that message. Only a plain primary click on the link
 *   closes the dialog (a modified one opens the demanda elsewhere).
 * - Choosing an allowed one shows "Resultado: demanda N com M relatos", the effects of the union
 *   and the required box that says it cannot be undone.
 * - "Unir demandas" is disabled until an allowed candidate is chosen and the box checked, and
 *   blocks a second submit while sending. The chosen candidate's `versao` goes along as
 *   `versaoOrigem`. Success closes the dialog and says it in a green toast (the toaster owns the
 *   live region). Failure stays in the dialog: a summary takes focus (the one announcement; it is a
 *   focused group, not an alert). A choice error is a line of that summary, whatever the list
 *   shows (loading, empty, failed), and marks and describes the choice. A box error is on the
 *   box; while there is no box it is a line of the summary, and it is hidden while the chosen
 *   candidate is blocked. React resets the form after the action, so EVERY failure also drops
 *   the choice, the box and the preview: the screen never shows a union that the form no longer
 *   holds. An answer that says the screen is stale (`atualizar`) also reloads the candidates. A
 *   choice error is cleared by choosing again; a box error by checking the box.
 */

export type UnirDemandasProps = {
  demandaId: number;
  /** Reports of the current demanda, used only for the "Resultado" preview. */
  relatos: number;
  /** Status and protocol of the current demanda, for the panel guard (`regra.ts`). */
  status: StatusDemanda;
  /** Used only by the guard; never rendered or logged here. */
  numeroProtocolo?: string;
  versao: string;
  encerrada: boolean;
  /** Id of the element that explains why the button is disabled (the header's "Demanda encerrada."). */
  descritoPor?: string;
  /** Whether the repository searches by address (the label must not promise it otherwise). */
  buscaPorEndereco?: boolean;
  /** `codigo` of the demanda's categoria: only the tile of each candidate row (same category). */
  categoriaCodigo?: string;
};

export function UnirDemandas({
  demandaId,
  relatos,
  status,
  numeroProtocolo,
  versao,
  encerrada,
  descritoPor,
  buscaPorEndereco = true,
  categoriaCodigo,
}: UnirDemandasProps) {
  const [aberto, setAberto] = useState(false);
  // True while the action runs: the dialog must not unmount (and lose the answer) meanwhile.
  const ocupado = useRef(false);

  const fechar = () => {
    if (!ocupado.current) setAberto(false);
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        variant="secondary"
        softDisabled={encerrada}
        aria-describedby={encerrada ? descritoPor : undefined}
        onClick={() => setAberto(true)}
      >
        <Icon name="merge" size={16} />
        Unir com outra demanda
      </Button>

      <Dialog
        open={aberto}
        onClose={fechar}
        title="Unir com outra demanda"
        largura={680}
      >
        <ConteudoUniao
          demandaId={demandaId}
          relatos={relatos}
          status={status}
          numeroProtocolo={numeroProtocolo}
          versao={versao}
          encerrada={encerrada}
          buscaPorEndereco={buscaPorEndereco}
          categoriaCodigo={categoriaCodigo}
          onOcupado={(valor) => {
            ocupado.current = valor;
          }}
          onSucesso={(mensagem) => {
            // A toast, not a line under the button (owner decision 2026-12-04: it broke the header).
            avisarSucesso(mensagem, { id: "acao-demanda" });
            setAberto(false);
          }}
          onCancelar={fechar}
        />
      </Dialog>
    </div>
  );
}

type Carga =
  | { tipo: "carregando" }
  | { tipo: "pronto"; candidatas: readonly CandidataVista[] }
  | { tipo: "erro"; mensagem: string };

/**
 * One search. A thrown error (network) becomes the error state; it is not swallowed silently.
 * A refused session is a typed answer, not an error: the caller navigates to the login screen.
 */
async function buscar(demandaId: number, busca: string): Promise<Carga | "sessaoExpirada"> {
  try {
    const resposta = await buscarCandidatasUniao(demandaId, busca);
    if (resposta.tipo === "sessaoExpirada") return "sessaoExpirada";
    return resposta.tipo === "ok"
      ? { tipo: "pronto", candidatas: resposta.candidatas }
      : { tipo: "erro", mensagem: resposta.mensagem };
  } catch {
    return { tipo: "erro", mensagem: MSG_BUSCA_FALHOU };
  }
}

function ConteudoUniao({
  demandaId,
  relatos,
  status,
  numeroProtocolo,
  versao,
  encerrada,
  buscaPorEndereco,
  categoriaCodigo,
  onOcupado,
  onSucesso,
  onCancelar,
}: Pick<
  UnirDemandasProps,
  "demandaId" | "relatos" | "status" | "numeroProtocolo" | "versao" | "encerrada"
> & {
  buscaPorEndereco: boolean;
  categoriaCodigo?: string;
  onOcupado: (ocupado: boolean) => void;
  onSucesso: (mensagem: string) => void;
  onCancelar: () => void;
}) {
  const [carga, setCarga] = useState<Carga>({ tipo: "carregando" });
  const [texto, setTexto] = useState("");
  // The text of the last search that was sent (what the list on screen answers to). The ref
  // serves async callbacks, the state serves rendering.
  const consulta = useRef("");
  const [consultaVista, setConsultaVista] = useState("");
  // Only the latest search may write the list; an older answer arriving late is dropped.
  const requisicao = useRef(0);
  const [escolhidaId, setEscolhidaId] = useState<number | undefined>(undefined);
  const [confirmado, setConfirmado] = useState(false);
  // The submission result whose field error the user already answered (chose again or checked).
  const [dispensado, setDispensado] = useState<EstadoUniao | undefined>(undefined);
  // Counts submissions: a repeated identical error is a new summary (and a new focus).
  const [tentativa, setTentativa] = useState(0);
  const emEnvio = useRef(false);
  const resumo = useRef<HTMLDivElement>(null);

  function aplicar(nova: Carga | "sessaoExpirada", minha: number): void {
    if (minha !== requisicao.current) return;
    if (nova === "sessaoExpirada") irParaEntrar();
    else setCarga(nova);
  }

  function pesquisar(busca: string): void {
    const minha = ++requisicao.current;
    consulta.current = busca;
    setConsultaVista(busca);
    // A new list may show the choice differently: it has to be confirmed again.
    setConfirmado(false);
    setCarga({ tipo: "carregando" });
    void buscar(demandaId, busca).then((nova) => aplicar(nova, minha));
  }

  useEffect(() => {
    const minha = ++requisicao.current;
    void buscar(demandaId, "").then((nova) => {
      if (minha !== requisicao.current) return;
      if (nova === "sessaoExpirada") irParaEntrar();
      else setCarga(nova);
    });
    return () => {
      // Invalidates a search still in flight when the dialog closes.
      requisicao.current += 1;
    };
  }, [demandaId]);

  const [estado, acao, pendente] = useActionState(
    async (anterior: EstadoUniao, dados: FormData): Promise<EstadoUniao> => {
      // Same-tick guard: `pendente` only changes on the next render.
      if (emEnvio.current) return anterior;
      emEnvio.current = true;
      setTentativa((n) => n + 1);
      onOcupado(true);
      try {
        const novo = await unirDemandas(anterior, dados);
        if (novo.tipo === "sucesso") onSucesso(novo.mensagem);
        else if (novo.tipo === "erro") {
          // React resets the form after the action: the state follows it, so no preview (or
          // checked box) is left for a choice the form no longer holds.
          setEscolhidaId(undefined);
          setConfirmado(false);
          // A stale choice or a changed demanda: the list on screen may be wrong too.
          if (novo.atualizar) pesquisar(consulta.current);
        }
        return novo;
      } finally {
        emEnvio.current = false;
        onOcupado(false);
      }
    },
    ESTADO_UNIAO_INICIAL,
  );

  const candidatas = carga.tipo === "pronto" ? carga.candidatas : [];
  // A refreshed list may no longer hold the choice: it is dropped, not sent.
  const escolhida = candidatas.find((candidata) => candidata.id === escolhidaId);

  const atual: DemandaDaRegra = { id: demandaId, status, numeroProtocolo };
  const bloqueio = escolhida === undefined ? undefined : bloqueioDeUniao(atual, escolhida);
  // The candidate that can be merged: the only one with a preview and a confirmation box.
  const permitida = bloqueio === undefined ? escolhida : undefined;
  const pronta = permitida !== undefined && confirmado;

  // A field error is answered (chose again, or checked the box): hidden, not left to mislead.
  // So is an error about the box alone while the choice is blocked: there is no box to check.
  const erro =
    estado.tipo === "erro" &&
    !pendente &&
    !(
      estado.causa === "campo" &&
      (dispensado === estado || (bloqueio !== undefined && estado.campos.origemId === undefined))
    )
      ? estado
      : undefined;
  const erroDaEscolha = erro?.causa === "campo" ? erro.campos.origemId : undefined;
  const erroDaConfirmacao =
    erro?.causa === "campo" && bloqueio === undefined ? erro.campos.confirmacao : undefined;
  const confirmacaoNoResumo = permitida === undefined ? erroDaConfirmacao : undefined;
  // The demanda closed while the dialog was open: say so, whatever else happened.
  const mensagemDoResumo = encerrada ? MSG_ENCERRADA : erro?.mensagem;
  const complementoDoResumo = !encerrada && erro?.causa === "conflito";
  const idResumo = useId();
  const idBloqueio = useId();
  const idErroConfirmacao = useId();
  const idComplemento = `${idResumo}-complemento`;
  const idErroEscolha = `${idResumo}-origem`;
  const idConfirmacaoNoResumo = `${idResumo}-confirmacao`;
  const nomeDoResumo = [
    idResumo,
    complementoDoResumo ? idComplemento : undefined,
    erroDaEscolha === undefined ? undefined : idErroEscolha,
    confirmacaoNoResumo === undefined ? undefined : idConfirmacaoNoResumo,
  ]
    .filter(Boolean)
    .join(" ");

  // One announcement: the summary is a focused group, not also a live region. Focus goes to
  // the summary (not to the radio): a stale choice reloads the list, which would unmount the
  // radio and drop focus to the page.
  useEffect(() => {
    if (estado.tipo === "erro" || encerrada) resumo.current?.focus();
  }, [estado, encerrada]);

  function escolher(id: number): void {
    setEscolhidaId(id);
    setConfirmado(false);
    // A box error stays until the box (shown by this choice) is checked.
    if (estado.tipo !== "erro" || estado.campos.confirmacao === undefined) setDispensado(estado);
  }

  function confirmar(marcado: boolean): void {
    setConfirmado(marcado);
    if (marcado) setDispensado(estado);
  }

  function aoBuscar(evento: FormEvent<HTMLFormElement>): void {
    evento.preventDefault();
    if (emEnvio.current) return;
    pesquisar(texto.trim());
  }

  return (
    <div className="flex flex-col gap-4">
      <form role="search" onSubmit={aoBuscar} className="flex items-end gap-3">
        <TextField
          label={
            buscaPorEndereco ? "Buscar por endereço ou número" : "Buscar por protocolo ou número"
          }
          name="busca"
          value={texto}
          onChange={(evento) => setTexto(evento.target.value)}
          maxLength={MAX_BUSCA}
          autoComplete="off"
          fieldClassName="flex-1"
        />
        <Button type="submit" variant="secondary">
          Buscar
        </Button>
      </form>

      <form action={acao} className="flex flex-col gap-4">
        <input type="hidden" name="demandaId" value={demandaId} />
        <input type="hidden" name="versao" value={versao} />
        {/* The search of the list on screen: the server checks the choice was offered by it. */}
        <input type="hidden" name="busca" value={consultaVista} />
        {/* The chosen candidate's token, as the list on screen has it. */}
        {escolhida ? <input type="hidden" name="versaoOrigem" value={escolhida.versao} /> : null}

        {mensagemDoResumo !== undefined ? (
          <div
            key={`${tentativa}-${encerrada}`}
            ref={resumo}
            role="group"
            // Named by its text (not a bare label), so focusing the group announces the message.
            aria-labelledby={nomeDoResumo}
            tabIndex={-1}
            className={CLASSES_RESUMO_DE_ERRO}
          >
            <p id={idResumo}>{mensagemDoResumo}</p>
            {complementoDoResumo ? (
              <p id={idComplemento} className="font-normal">
                Os dados foram atualizados. Revise e tente de novo.
              </p>
            ) : null}
            {erroDaEscolha === undefined ? null : (
              <p id={idErroEscolha} className="font-normal">
                {erroDaEscolha}
              </p>
            )}
            {confirmacaoNoResumo === undefined ? null : (
              <p id={idConfirmacaoNoResumo} className="font-normal">
                {confirmacaoNoResumo}
              </p>
            )}
          </div>
        ) : null}

        <Candidatas
          carga={carga}
          atual={atual}
          filtrada={consultaVista !== ""}
          escolhidaId={escolhida?.id}
          idErro={erroDaEscolha === undefined ? undefined : idErroEscolha}
          idBloqueio={bloqueio === undefined ? undefined : idBloqueio}
          categoriaCodigo={categoriaCodigo}
          onEscolher={escolher}
          onTentarDeNovo={() => pesquisar(consultaVista)}
        />

        {escolhida !== undefined && bloqueio !== undefined ? (
          <Bloqueio
            id={idBloqueio}
            mensagem={mensagemDeBloqueio(bloqueio, escolhida.id, podeInverter(atual, escolhida))}
            inversaId={podeInverter(atual, escolhida) ? escolhida.id : undefined}
            onSeguir={onCancelar}
          />
        ) : null}

        {permitida ? (
          <div className="flex flex-col gap-2 rounded-12 bg-canvas px-4 py-3.5 text-[15px] leading-normal text-ink-2">
            <p className="flex items-center gap-2 text-[15px] font-bold text-ink">
              <Icon name="merge" size={18} className="text-brand-ink" />
              Resultado: demanda {demandaId} com {relatos + permitida.relatos} relatos
            </p>
            <p>
              A demanda {permitida.id} sai da fila e do mapa, e as ocorrências dela passam para a
              demanda {demandaId}.
            </p>
            <p>
              Quem acompanha a demanda {permitida.id} passa a ver a situação e o protocolo da
              demanda {demandaId}.
            </p>
            <p>O histórico da demanda {permitida.id} não é copiado.</p>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[15.5px] font-semibold text-ink">
              <input
                type="checkbox"
                name="confirmacao"
                value="sim"
                required
                checked={confirmado}
                onChange={(evento) => confirmar(evento.target.checked)}
                aria-invalid={erroDaConfirmacao === undefined ? undefined : true}
                aria-describedby={erroDaConfirmacao === undefined ? undefined : idErroConfirmacao}
                className="size-[22px] shrink-0 accent-brand"
              />
              Entendo que esta união não pode ser desfeita.
            </label>
          </div>
        ) : null}

        {/* Under the box; while there is none, the summary holds the text. */}
        {permitida === undefined || erroDaConfirmacao === undefined ? null : (
          <p id={idErroConfirmacao} className="text-[14px] font-semibold text-erro">
            {erroDaConfirmacao}
          </p>
        )}

        <div className="-mx-6 -mb-6 flex flex-wrap items-center justify-end gap-2.5 border-t border-line px-6 py-4">
          <Button variant="secondary" onClick={onCancelar}>
            Cancelar
          </Button>
          <Button
            type="submit"
            variant="primary"
            disabled={!pronta && bloqueio === undefined && !encerrada && !pendente}
            // Not `disabled` once closed: the button may hold focus, which must not fall to the
            // page. A blocked choice keeps it focusable too, so its reason can be read.
            softDisabled={encerrada || bloqueio !== undefined}
            aria-describedby={bloqueio === undefined ? undefined : idBloqueio}
            pending={pendente}
          >
            <Icon name="merge" size={16} />
            Unir demandas
          </Button>
        </div>
      </form>
    </div>
  );
}

/** The address when the repository has one, else the protocol, else the number. */
function tituloDaCandidata({ id, endereco, numeroProtocolo }: CandidataVista): string {
  if (endereco !== undefined) return endereco;
  return numeroProtocolo === undefined ? `Demanda ${id}` : `Protocolo ${numeroProtocolo}`;
}

/**
 * Why the chosen candidate cannot be absorbed. A focusable group named by its text, not a live
 * region; it does not take focus, which stays on the radios. `id` names the message.
 */
function Bloqueio({
  id,
  mensagem,
  inversaId,
  onSeguir,
}: {
  id: string;
  mensagem: string;
  /** Demanda to open for the reverse direction; absent when that one is blocked too. */
  inversaId: number | undefined;
  onSeguir: () => void;
}) {
  return (
    <Aviso
      role="group"
      aria-labelledby={id}
      tabIndex={0}
      // The refusal is a reason, not a failure: lock icon on a neutral note (the board's "why" row).
      icone="lock"
    >
      <p id={id} className="font-semibold">
        {mensagem}
      </p>
      {inversaId === undefined ? null : (
        // The dialog is closed on the way out: the left page keeps its state when it is hidden.
        <Link
          href={`/demandas/${inversaId}`}
          // A modified or non-primary click opens the demanda elsewhere: this page is not left.
          onClick={({ button, ctrlKey, metaKey, shiftKey, altKey }) => {
            if (button === 0 && !ctrlKey && !metaKey && !shiftKey && !altKey) onSeguir();
          }}
          className="mt-2 inline-block font-bold text-brand-ink underline underline-offset-[3px] hover:text-brand-hover"
        >
          Abrir demanda {inversaId}
        </Link>
      )}
    </Aviso>
  );
}

function Candidatas({
  carga,
  atual,
  filtrada,
  escolhidaId,
  idErro,
  idBloqueio,
  categoriaCodigo,
  onEscolher,
  onTentarDeNovo,
}: {
  carga: Carga;
  atual: DemandaDaRegra;
  filtrada: boolean;
  escolhidaId: number | undefined;
  /** Id of the summary line that explains a refusal on the choice. */
  idErro: string | undefined;
  /** Id of the message that says why the chosen candidate is blocked. */
  idBloqueio: string | undefined;
  categoriaCodigo: string | undefined;
  onEscolher: (id: number) => void;
  onTentarDeNovo: () => void;
}) {
  if (carga.tipo === "carregando") {
    return (
      <p role="status" className="text-[15px] text-ink-2">
        Carregando demandas…
      </p>
    );
  }
  if (carga.tipo === "erro") {
    return (
      <ErrorState
        title="Não foi possível carregar as demandas."
        description={carga.mensagem}
        onRetry={onTentarDeNovo}
      />
    );
  }
  if (carga.candidatas.length === 0) {
    return (
      <p className="text-[15px] text-ink-2">
        {filtrada
          ? "Nenhuma demanda da mesma categoria encontrada para esta busca."
          : "Nenhuma demanda da mesma categoria por perto."}
      </p>
    );
  }
  return (
    <fieldset className="-m-1 flex max-h-72 flex-col gap-2 overflow-y-auto p-1">
      <legend className="mb-2 text-[14.5px] font-bold">Demanda a unir</legend>
      {carga.candidatas.map((candidata, indice) => (
        <RadioCard
          key={candidata.id}
          name="origemId"
          value={candidata.id}
          title={tituloDaCandidata(candidata)}
          glyph={categoriaCodigo === undefined ? undefined : <CategoriaIcon codigo={categoriaCodigo} size={34} />}
          description={`Demanda ${candidata.id}, a ${Math.round(candidata.distanciaMetros)} m daqui · ${
            candidata.relatos
          } ${candidata.relatos === 1 ? "relato" : "relatos"} · ${rotuloSituacao(candidata.status)}${
            bloqueioDeUniao(atual, candidata) === undefined ? "" : " · não pode ser absorvida"
          }`}
          checked={escolhidaId === candidata.id}
          onChange={() => onEscolher(candidata.id)}
          required
          aria-invalid={idErro === undefined ? undefined : true}
          aria-describedby={
            [
              indice === 0 ? idErro : undefined,
              escolhidaId === candidata.id ? idBloqueio : undefined,
            ]
              .filter(Boolean)
              .join(" ") || undefined
          }
        />
      ))}
    </fieldset>
  );
}
