"use client";

import {
  useActionState,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";

import { MENSAGEM_RESULTADO_INCERTO } from "@/server/api/falhas";
import type { Categoria } from "@/server/painel/dominio";
import { Button } from "@/ui/Button";
import { cn } from "@/ui/cn";
import { CategoriaIcon } from "@/ui/CategoriaBadge";
import { Icon } from "@/ui/Icon";
import { Dialog } from "@/ui/Dialog";

import { corrigirCategoriaOcorrencia, separarOcorrencia } from "./actions";
import { CLASSES_RESUMO_DE_ERRO, useAnunciarOcorrencia } from "./AvisosOcorrencias";
import {
  ESTADO_OCORRENCIA_INICIAL,
  MSG_ENCERRADA,
  MSG_SEM_CATEGORIAS,
  MSG_UNICA,
  textoDeCategoria,
  type EstadoOcorrencia,
} from "./estado";

/**
 * Actions of ONE occurrence (spec AC-23, AC-24, AC-20): "Separar em nova demanda" (a
 * confirmation dialog) and "Corrigir categoria" (an inline panel). The Server Component hands
 * over only what they need (ids, the concurrency token `versao`, the category list); the token
 * goes back in a hidden field and the server compares it with the repository's.
 *
 * - Closed demanda: both buttons are `aria-disabled` (still focusable, so focus is not lost when
 *   a refresh closes the demanda) and point at the header's "Demanda encerrada." (`descritoPor`).
 *   "Separar" is also disabled for the only occurrence of a demanda (A12), with its own reason.
 *   If the demanda closes while the dialog or the panel is open it stays open and says so.
 * - Success: the notice lives around the list (`AvisosOcorrencias`), because the card leaves it.
 * - Failure stays where it is: a summary that takes focus (the one announcement; it is a focused
 *   group, not a live alert); a field error is also shown on the field. A conflict means the
 *   demanda changed and the page data was refreshed.
 * - Unknown outcome (WD7): the change may have been applied and the refreshed list may drop the
 *   card, so the dialog or panel closes and the message goes to `AvisosOcorrencias` as an alert,
 *   prefixed with the occurrence ("Ocorrência {id}: ", W7-10) so the user knows which change to
 *   check. It always goes there, whether or not the card survives. The action marks that answer
 *   with `incerto: true`; the screen never matches the message text.
 * - A second submit is blocked while sending (same-tick guard and `pending`), and the dialog
 *   does not close meanwhile.
 */

export type AcoesOcorrenciaProps = {
  demandaId: number;
  ocorrenciaId: number;
  versao: string;
  encerrada: boolean;
  /** The demanda has a single occurrence: it cannot be split (A12). */
  unica: boolean;
  categoriaAtualId: number;
  categorias: readonly Categoria[];
  /** Id of the element that explains why the buttons are disabled (the header's "Demanda encerrada."). */
  descritoPor?: string;
};

/**
 * Summary of a failure. It takes focus when it mounts: give it a new `key` for a new failure. The
 * group is named by its text (`aria-labelledby`: the message and, when present, the complement),
 * so focusing it announces the message and not a bare label.
 */
function ResumoDeErro({ mensagem, complemento }: { mensagem: string; complemento?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const idMensagem = useId();
  const idComplemento = useId();
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return (
    <div
      ref={ref}
      role="group"
      aria-labelledby={complemento === undefined ? idMensagem : `${idMensagem} ${idComplemento}`}
      tabIndex={-1}
      className={CLASSES_RESUMO_DE_ERRO}
    >
      <p id={idMensagem}>{mensagem}</p>
      {complemento === undefined ? null : (
        <p id={idComplemento} className="font-normal">
          {complemento}
        </p>
      )}
    </div>
  );
}

const MSG_COMPLEMENTO_CONFLITO = "Os dados foram atualizados. Revise e tente de novo.";

/** Keyed on the action's typed flag, never on the message text. */
function resultadoDesconhecido(estado: EstadoOcorrencia): boolean {
  return estado.tipo === "erro" && estado.incerto === true;
}

/** The notice may sit above other cards: it names the occurrence whose change to check (W7-10). */
function mensagemIncerta(ocorrenciaId: number): string {
  return `Ocorrência ${ocorrenciaId}: ${MENSAGEM_RESULTADO_INCERTO}`;
}

export function AcoesOcorrencia({
  demandaId,
  ocorrenciaId,
  versao,
  encerrada,
  unica,
  categoriaAtualId,
  categorias,
  descritoPor,
}: AcoesOcorrenciaProps) {
  const [dialogo, setDialogo] = useState(false);
  const [painel, setPainel] = useState(false);
  // True while an action runs: the dialog and the panel must not unmount (and lose the answer).
  // One flag per widget, so one finishing cannot clear the other's busy state.
  const dialogoOcupado = useRef(false);
  const painelOcupado = useRef(false);
  const anunciar = useAnunciarOcorrencia();
  const idBase = useId();
  const idGatilhoCategoria = `${idBase}-categoria`;
  const idUnica = `${idBase}-unica`;
  const idSemCategorias = `${idBase}-sem-categorias`;

  const semCategorias = categorias.length === 0;
  const separarBloqueado = encerrada || unica;
  const categoriaBloqueada = encerrada || semCategorias;

  const fecharDialogo = () => {
    if (!dialogoOcupado.current) setDialogo(false);
  };
  const fecharPainel = () => {
    if (painelOcupado.current) return;
    setPainel(false);
    // The panel (and its focus) is gone: the trigger gets it back.
    document.getElementById(idGatilhoCategoria)?.focus();
  };

  return (
    <div className="contents">
      {/* Quiet text buttons at the top right of the card, beside its header (the card is a grid: from
          `sm` up this group takes row 1, column 2). The reason a button is unavailable comes first. */}
      <div className="-mr-2 flex flex-wrap items-center justify-end gap-x-0.5 gap-y-0.5 max-sm:-ml-2 max-sm:justify-start sm:col-start-2 sm:row-start-1">
        {semCategorias && !encerrada ? (
          <p id={idSemCategorias} className="mr-2 text-[13.5px] text-ink-3">
            {MSG_SEM_CATEGORIAS}
          </p>
        ) : null}
        {unica && !encerrada ? (
          <p id={idUnica} className="mr-2 text-[13.5px] text-ink-3">
            Única ocorrência da demanda.
          </p>
        ) : null}
        <Button
          id={idGatilhoCategoria}
          variant="text"
          size="sm"
          softDisabled={categoriaBloqueada}
          aria-expanded={painel}
          aria-describedby={encerrada ? descritoPor : semCategorias ? idSemCategorias : undefined}
          onClick={() => {
            if (!painelOcupado.current) setPainel((aberto) => !aberto);
          }}
        >
          <Icon name="tag" size={16} />
          Corrigir categoria
        </Button>
        <Button
          variant="text"
          size="sm"
          softDisabled={separarBloqueado}
          aria-describedby={encerrada ? descritoPor : unica ? idUnica : undefined}
          onClick={() => setDialogo(true)}
        >
          <Icon name="split" size={16} />
          Separar em nova demanda
        </Button>
      </div>

      <Dialog open={dialogo} onClose={fecharDialogo} title="Separar em nova demanda">
        <FormularioSeparar
          demandaId={demandaId}
          ocorrenciaId={ocorrenciaId}
          versao={versao}
          encerrada={encerrada}
          unica={unica}
          onOcupado={(valor) => {
            dialogoOcupado.current = valor;
          }}
          onSucesso={(mensagem, demandaNovaId) => {
            anunciar({ mensagem, demandaNovaId });
            setDialogo(false);
          }}
          onIncerto={() => {
            anunciar({ mensagem: mensagemIncerta(ocorrenciaId), alerta: true });
            // Not `fecharDialogo`: the widget is still marked busy here.
            setDialogo(false);
          }}
          onCancelar={fecharDialogo}
        />
      </Dialog>

      {painel ? (
        <PainelCategoria
          demandaId={demandaId}
          ocorrenciaId={ocorrenciaId}
          versao={versao}
          encerrada={encerrada}
          unica={unica}
          categoriaAtualId={categoriaAtualId}
          categorias={categorias}
          onOcupado={(valor) => {
            painelOcupado.current = valor;
          }}
          onSucesso={(mensagem) => {
            anunciar({ mensagem });
            setPainel(false);
          }}
          onIncerto={() => {
            anunciar({ mensagem: mensagemIncerta(ocorrenciaId), alerta: true });
            setPainel(false);
          }}
          onCancelar={fecharPainel}
        />
      ) : null}
    </div>
  );
}

function FormularioSeparar({
  demandaId,
  ocorrenciaId,
  versao,
  encerrada,
  unica,
  onOcupado,
  onSucesso,
  onIncerto,
  onCancelar,
}: Pick<AcoesOcorrenciaProps, "demandaId" | "ocorrenciaId" | "versao" | "encerrada" | "unica"> & {
  onOcupado: (ocupado: boolean) => void;
  onSucesso: (mensagem: string, demandaNovaId: number | undefined) => void;
  onIncerto: () => void;
  onCancelar: () => void;
}) {
  // Counts submissions: a repeated identical error is a new summary (and a new focus).
  const [tentativa, setTentativa] = useState(0);
  const emEnvio = useRef(false);

  const [estado, acao, pendente] = useActionState(
    async (anterior: EstadoOcorrencia, dados: FormData): Promise<EstadoOcorrencia> => {
      // Same-tick guard: `pendente` only changes on the next render.
      if (emEnvio.current) return anterior;
      emEnvio.current = true;
      setTentativa((n) => n + 1);
      onOcupado(true);
      try {
        const novo = await separarOcorrencia(anterior, dados);
        if (novo.tipo === "sucesso") onSucesso(novo.mensagem, novo.demandaNovaId);
        else if (resultadoDesconhecido(novo)) onIncerto();
        return novo;
      } finally {
        emEnvio.current = false;
        onOcupado(false);
      }
    },
    ESTADO_OCORRENCIA_INICIAL,
  );

  const erro =
    estado.tipo === "erro" && !pendente && !resultadoDesconhecido(estado) ? estado : undefined;
  // The demanda closed (or lost its other occurrences) while the dialog was open: say so.
  const bloqueio = encerrada ? MSG_ENCERRADA : unica ? MSG_UNICA : undefined;
  const mensagem = bloqueio ?? erro?.mensagem;

  return (
    <form action={acao} className="flex flex-col gap-4">
      <input type="hidden" name="demandaId" value={demandaId} />
      <input type="hidden" name="ocorrenciaId" value={ocorrenciaId} />
      <input type="hidden" name="versao" value={versao} />

      {mensagem === undefined ? null : (
        <ResumoDeErro
          key={`${tentativa}-${bloqueio ?? ""}`}
          mensagem={mensagem}
          complemento={
            bloqueio === undefined && erro?.causa === "conflito"
              ? MSG_COMPLEMENTO_CONFLITO
              : undefined
          }
        />
      )}

      <p className="text-[15.5px] leading-normal text-ink-2">
        Esta ocorrência sai da demanda {demandaId} e passa a ser uma nova demanda, aberta, na
        posição dela.
      </p>

      <div className="-mx-6 -mb-6 flex flex-wrap items-center justify-end gap-2.5 border-t border-line px-6 py-4">
        <Button variant="secondary" onClick={onCancelar}>
          Cancelar
        </Button>
        <Button
          type="submit"
          variant="primary"
          // Not `disabled`: the button may hold focus when the demanda closes.
          softDisabled={bloqueio !== undefined}
          pending={pendente}
        >
          Separar em nova demanda
        </Button>
      </div>
    </form>
  );
}

function PainelCategoria({
  demandaId,
  ocorrenciaId,
  versao,
  encerrada,
  unica,
  categoriaAtualId,
  categorias,
  onOcupado,
  onSucesso,
  onIncerto,
  onCancelar,
}: Pick<
  AcoesOcorrenciaProps,
  "demandaId" | "ocorrenciaId" | "versao" | "encerrada" | "unica" | "categoriaAtualId" | "categorias"
> & {
  onOcupado: (ocupado: boolean) => void;
  onSucesso: (mensagem: string) => void;
  onIncerto: () => void;
  onCancelar: () => void;
}) {
  const [escolhidaId, setEscolhidaId] = useState(categoriaAtualId);
  // The submission result whose field error the user already answered by choosing again.
  const [dispensado, setDispensado] = useState<EstadoOcorrencia | undefined>(undefined);
  const [tentativa, setTentativa] = useState(0);
  const emEnvio = useRef(false);
  const idErro = useId();
  const idTitulo = useId();
  const primeira = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Opening the panel moves focus into it (the chosen, i.e. current, category button).
    primeira.current?.querySelector<HTMLElement>('button[aria-pressed="true"]')?.focus();
  }, []);

  const [estado, acao, pendente] = useActionState(
    async (anterior: EstadoOcorrencia, dados: FormData): Promise<EstadoOcorrencia> => {
      if (emEnvio.current) return anterior;
      emEnvio.current = true;
      setTentativa((n) => n + 1);
      onOcupado(true);
      try {
        const novo = await corrigirCategoriaOcorrencia(anterior, dados);
        if (novo.tipo === "sucesso") onSucesso(novo.mensagem);
        else if (resultadoDesconhecido(novo)) onIncerto();
        return novo;
      } finally {
        emEnvio.current = false;
        onOcupado(false);
      }
    },
    ESTADO_OCORRENCIA_INICIAL,
  );

  const escolhida = categorias.find((categoria) => categoria.id === escolhidaId);
  const mudou = escolhida !== undefined && escolhida.id !== categoriaAtualId;

  // A field error is answered once the user chooses again: it is hidden, not left to mislead.
  const erro =
    estado.tipo === "erro" &&
    !pendente &&
    !resultadoDesconhecido(estado) &&
    !(estado.causa === "campo" && dispensado === estado)
      ? estado
      : undefined;
  const erroDoCampo = erro?.causa === "campo" ? erro.campos.categoriaId : undefined;
  const mensagem = encerrada ? MSG_ENCERRADA : erro?.mensagem;

  function escolher(id: number): void {
    setEscolhidaId(id);
    setDispensado(estado);
  }

  function aoTeclar(evento: KeyboardEvent<HTMLElement>): void {
    if (evento.key === "Escape") {
      evento.preventDefault();
      onCancelar();
    }
  }

  return (
    <section
      aria-labelledby={idTitulo}
      onKeyDown={aoTeclar}
      // Inside the card's 2 px brand ring (`data-corrigindo` turns it on): 18 px margins, 20 px in all.
      data-corrigindo=""
      className="-mx-[18px] -mb-[18px] flex flex-col rounded-b-12 border-t border-line bg-hover px-[18px] pt-[18px] pb-[18px] sm:col-span-2"
    >
      <form action={acao} className="flex flex-col gap-3.5">
        <input type="hidden" name="demandaId" value={demandaId} />
        <input type="hidden" name="ocorrenciaId" value={ocorrenciaId} />
        <input type="hidden" name="versao" value={versao} />
        <input type="hidden" name="categoriaId" value={escolhidaId} />

        <h4 id={idTitulo} className="text-[16px] font-extrabold text-ink">
          Corrigir categoria desta ocorrência
        </h4>

        {mensagem === undefined ? null : (
          <ResumoDeErro
            key={`${tentativa}-${encerrada}`}
            mensagem={mensagem}
            complemento={
              !encerrada && erro?.causa === "conflito" ? MSG_COMPLEMENTO_CONFLITO : undefined
            }
          />
        )}

        <div
          ref={primeira}
          role="group"
          aria-label="Categorias"
          aria-describedby={erroDoCampo === undefined ? undefined : idErro}
          className="flex flex-wrap gap-2"
        >
          {categorias.map((categoria) => {
            const pressionada = categoria.id === escolhidaId;
            return (
              <button
                key={categoria.id}
                type="button"
                aria-pressed={pressionada}
                onClick={() => escolher(categoria.id)}
                className={cn(
                  "flex h-[38px] cursor-pointer items-center gap-2 rounded-pill pr-3.5 pl-1.5 text-[14.5px] font-semibold whitespace-nowrap",
                  // Selection is the filled chip and `aria-pressed`, not color alone.
                  pressionada
                    ? "bg-ink text-white"
                    : "bg-white text-ink shadow-[inset_0_0_0_1px_var(--color-line-2)] hover:bg-hover hover:shadow-[inset_0_0_0_1px_var(--color-ctl)]",
                )}
              >
                <CategoriaIcon codigo={categoria.codigo} size={26} />
                {categoria.nome}
                {categoria.id === categoriaAtualId ? (
                  <span className={cn("text-[13px] font-semibold", pressionada ? "text-line-2" : "text-ink-3")}>
                    <span className="sr-only"> (</span>atual<span className="sr-only">)</span>
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
        {erroDoCampo === undefined ? null : (
          <p id={idErro} className="text-[14px] font-semibold text-erro">
            {erroDoCampo}
          </p>
        )}

        {mudou ? (
          <p className="flex items-start gap-2 text-[14.5px] leading-[1.45] text-ink-2">
            <Icon name="info" size={16} className="mt-0.5 shrink-0" />
            <span>{textoDeCategoria(escolhida.nome, unica)}</span>
          </p>
        ) : null}

        <div className="flex justify-end gap-2">
          <Button variant="secondary" size="sm" onClick={onCancelar}>
            Cancelar
          </Button>
          <Button
            size="sm"
            type="submit"
            variant="primary"
            disabled={!mudou && !encerrada}
            // Not `disabled` once closed: the button may hold focus.
            softDisabled={encerrada}
            pending={pendente}
          >
            Salvar categoria
          </Button>
        </div>
      </form>
    </section>
  );
}
