"use client";

import { useActionState, useEffect, useId, useRef, useState, type FormEvent } from "react";

import { Button } from "@/ui/Button";
import { Dialog } from "@/ui/Dialog";
import { TextField } from "@/ui/Field";
import { RadioCard } from "@/ui/RadioCard";
import { rotuloSituacao } from "@/ui/StatusPill";
import { ErrorState } from "@/ui/States";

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

/**
 * "Unir demandas" (spec AC-22, AC-20). A button in the header of the demanda that opens a
 * dialog. The Server Component hands over only what the dialog needs (id, `relatos`, the
 * concurrency token `versao`); the token goes back in a hidden field and the server compares
 * it with the repository's.
 *
 * - Closed demanda: the button is `aria-disabled` (still focusable) and points at the header's
 *   "Demanda encerrada." (`descritoPor`). If the demanda becomes closed while the dialog is
 *   open (refreshed props), the dialog stays open, says "Demanda encerrada." in the summary
 *   (which takes focus) and the merge button turns `aria-disabled`; the user closes it.
 * - The dialog loads the candidates through a Server Action when it opens (loading, empty, error
 *   and list states) and searches again, on the server, by address or number. Choosing one shows
 *   "Resultado: demanda N com M relatos" and the text that the merge cannot be undone here.
 * - "Unir demandas" is disabled until a candidate is chosen and blocks a second submit while
 *   sending. Success closes the dialog and announces it in a live region mounted from the start.
 *   Failure stays in the dialog: a summary takes focus (the one announcement; it is a focused
 *   group, not an alert) and a field error is also shown on the choice. A conflict or a stale
 *   choice also reloads the candidates; picking another candidate clears the field error.
 */

export type UnirDemandasProps = {
  demandaId: number;
  /** Reports of the current demanda, used only for the "Resultado" preview. */
  relatos: number;
  versao: string;
  encerrada: boolean;
  /** Id of the element that explains why the button is disabled (the header's "Demanda encerrada."). */
  descritoPor?: string;
  /** Whether the repository searches by address (the label must not promise it otherwise). */
  buscaPorEndereco?: boolean;
};

export function UnirDemandas({
  demandaId,
  relatos,
  versao,
  encerrada,
  descritoPor,
  buscaPorEndereco = true,
}: UnirDemandasProps) {
  const [aberto, setAberto] = useState(false);
  const [aviso, setAviso] = useState("");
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
        onClick={() => {
          setAviso("");
          setAberto(true);
        }}
      >
        Unir
      </Button>
      <p role="status" className={aviso === "" ? "sr-only" : "text-[13.5px] font-bold text-brand"}>
        {aviso}
      </p>

      <Dialog open={aberto} onClose={fechar} title="Unir demandas">
        <ConteudoUniao
          demandaId={demandaId}
          relatos={relatos}
          versao={versao}
          encerrada={encerrada}
          buscaPorEndereco={buscaPorEndereco}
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
  versao,
  encerrada,
  buscaPorEndereco,
  onOcupado,
  onSucesso,
  onCancelar,
}: Pick<UnirDemandasProps, "demandaId" | "relatos" | "versao" | "encerrada"> & {
  buscaPorEndereco: boolean;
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
  // The submission result whose field error the user already answered by choosing again.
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
        // A stale choice or a changed demanda: the list on screen may be wrong too.
        else if (novo.tipo === "erro" && novo.causa !== "geral") pesquisar(consulta.current);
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

  // A field error is answered once the user chooses again: it is hidden, not left to mislead.
  const erro =
    estado.tipo === "erro" && !pendente && !(estado.causa === "campo" && dispensado === estado)
      ? estado
      : undefined;
  const erroDaEscolha = erro?.causa === "campo" ? erro.campos.origemId : undefined;
  // The demanda closed while the dialog was open: say so, whatever else happened.
  const mensagemDoResumo = encerrada ? MSG_ENCERRADA : erro?.mensagem;
  const complementoDoResumo = !encerrada && erro?.causa === "conflito";
  const idResumo = useId();

  // One announcement: the summary is a focused group, not also a live region. Focus goes to
  // the summary (not to the radio): a stale choice reloads the list, which would unmount the
  // radio and drop focus to the page.
  useEffect(() => {
    if (estado.tipo === "erro" || encerrada) resumo.current?.focus();
  }, [estado, encerrada]);

  function escolher(id: number): void {
    setEscolhidaId(id);
    setDispensado(estado);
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

        {mensagemDoResumo !== undefined ? (
          <div
            key={`${tentativa}-${encerrada}`}
            ref={resumo}
            role="group"
            // Named by its text (not a bare label), so focusing the group announces the message.
            aria-labelledby={
              complementoDoResumo ? `${idResumo} ${idResumo}-complemento` : idResumo
            }
            tabIndex={-1}
            className="rounded-10 border border-warn bg-white p-3 text-[14px] font-semibold text-warn"
          >
            <p id={idResumo}>{mensagemDoResumo}</p>
            {complementoDoResumo ? (
              <p id={`${idResumo}-complemento`} className="font-normal">
                Os dados foram atualizados. Revise e tente de novo.
              </p>
            ) : null}
          </div>
        ) : null}

        <Candidatas
          carga={carga}
          filtrada={consultaVista !== ""}
          escolhidaId={escolhida?.id}
          erro={erroDaEscolha}
          onEscolher={escolher}
          onTentarDeNovo={() => pesquisar(consultaVista)}
        />

        {escolhida ? (
          <div className="flex flex-col gap-2 rounded-12 bg-canvas p-4 text-[14px] text-ink-2">
            <p className="text-[15px] font-bold text-ink">
              Resultado: demanda {demandaId} com {relatos + escolhida.relatos} relatos
            </p>
            <p>
              A demanda {escolhida.id} sai da fila e do mapa, e as ocorrências dela passam para a
              demanda {demandaId}. O painel não tem como desfazer esta união.
            </p>
          </div>
        ) : null}

        <div className="flex justify-end gap-3 border-t border-line pt-4">
          <Button variant="secondary" onClick={onCancelar}>
            Cancelar
          </Button>
          <Button
            type="submit"
            variant="primary"
            disabled={escolhida === undefined && !encerrada}
            // Not `disabled` once closed: the button may hold focus, which must not fall to the page.
            softDisabled={encerrada}
            pending={pendente}
          >
            Unir demandas
          </Button>
        </div>
      </form>
    </div>
  );
}

function Candidatas({
  carga,
  filtrada,
  escolhidaId,
  erro,
  onEscolher,
  onTentarDeNovo,
}: {
  carga: Carga;
  filtrada: boolean;
  escolhidaId: number | undefined;
  erro: string | undefined;
  onEscolher: (id: number) => void;
  onTentarDeNovo: () => void;
}) {
  if (carga.tipo === "carregando") {
    return (
      <p role="status" className="text-[14.5px] text-ink-2">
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
      <p className="text-[14.5px] text-ink-2">
        {filtrada
          ? "Nenhuma demanda da mesma categoria encontrada para esta busca."
          : "Nenhuma demanda da mesma categoria por perto."}
      </p>
    );
  }
  return (
    <fieldset className="flex max-h-72 flex-col gap-2 overflow-y-auto">
      <legend className="mb-2 text-[14px] font-bold">Demanda a unir</legend>
      {carga.candidatas.map((candidata, indice) => (
        <RadioCard
          key={candidata.id}
          name="origemId"
          value={candidata.id}
          title={candidata.endereco ?? `Demanda ${candidata.id}`}
          description={`Demanda ${candidata.id}, a ${Math.round(candidata.distanciaMetros)} m daqui · ${
            candidata.relatos
          } ${candidata.relatos === 1 ? "relato" : "relatos"} · ${rotuloSituacao(candidata.status)}`}
          checked={escolhidaId === candidata.id}
          onChange={() => onEscolher(candidata.id)}
          required
          aria-invalid={erro === undefined ? undefined : true}
          aria-describedby={erro === undefined || indice !== 0 ? undefined : "erro-origem"}
        />
      ))}
      {erro === undefined ? null : (
        <p id="erro-origem" className="text-[13.5px] font-semibold text-warn">
          {erro}
        </p>
      )}
    </fieldset>
  );
}
