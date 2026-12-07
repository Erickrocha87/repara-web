"use client";

import { useRef, useState, type KeyboardEvent, type RefObject } from "react";

import {
  criarFila,
  filaDeMiniaturas,
  useCarregamentoDeFoto,
  type FilaDeCarregamento,
} from "@/features/demanda/carregamento-foto";
import { cn } from "@/ui/cn";
import { Dialog } from "@/ui/Dialog";
import { Icon } from "@/ui/Icon";

/**
 * Photo comparison of the review (spec AC-11, `RevisaoFotos.dc.html`): a full-screen dark dialog
 * with two panes, the new occurrence and the candidate demanda. Each pane has its own stage image,
 * previous/next buttons, thumbnails and a live "foto i de N". It receives only the image ids the
 * review detail already carries; there is no new read, URL or cache. Every picture comes from the
 * photo proxy (`/api/fotos/{id}`): the stage picture is the one asked for (not paced, one at a time
 * per pane, like the enlarged photo of the demanda) and the thumbnails go through the shared paced
 * queue (`filaDeMiniaturas`). A failed picture shows "Foto indisponível" with a retry, as today.
 *
 * Keyboard: Left and Right arrows change the photo of the pane that holds the focus; Esc and the
 * close button close it (the `Dialog` brings the focus back to the thumbnail that opened it).
 */

type Foto = { id: string };

export type LadoDaComparacao = "nova" | "candidata";

const rotaDaFoto = (id: string): string => `/api/fotos/${encodeURIComponent(id)}`;

/** "Foto 1 da nova ocorrência", "Foto anterior da candidata": the side as it ends a name. */
const NOMES: Readonly<Record<LadoDaComparacao, string>> = {
  nova: "da nova ocorrência",
  candidata: "da candidata",
};

function Estagio({
  foto,
  numero,
  lado,
  palco,
  fila,
}: {
  foto: Foto;
  numero: number;
  lado: LadoDaComparacao;
  /** The stage box and the pane's own one-slot queue: one stage picture at a time per pane. */
  palco: RefObject<HTMLDivElement | null>;
  fila: FilaDeCarregamento;
}) {
  const { src, indisponivel, aoCarregar, aoFalhar, tentarDeNovo } = useCarregamentoDeFoto(
    rotaDaFoto(foto.id),
    { elemento: palco, fila },
  );
  if (indisponivel) {
    return (
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="text-[15px] text-tela-texto">Foto indisponível.</p>
        <button
          type="button"
          onClick={tentarDeNovo}
          className="min-h-[38px] cursor-pointer rounded-10 bg-white/16 px-3.5 text-[14.5px] font-bold text-white hover:bg-white/28 focus-visible:outline-white!"
        >
          Tentar de novo
        </button>
      </div>
    );
  }
  if (src === undefined) {
    return (
      <p className="absolute inset-0 flex items-center justify-center text-[15px] text-tela-texto">
        Carregando foto…
      </p>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- spec "Fotos de cidadãos": same-origin proxy, next/image forbidden
    <img
      key={src}
      src={src}
      alt={`Foto ${numero} ${NOMES[lado]}`}
      referrerPolicy="no-referrer"
      onLoad={aoCarregar}
      onError={aoFalhar}
      className="absolute inset-0 size-full object-contain"
    />
  );
}

function Miniatura({
  foto,
  numero,
  lado,
  atual,
  aoEscolher,
}: {
  foto: Foto;
  numero: number;
  lado: LadoDaComparacao;
  atual: boolean;
  aoEscolher: () => void;
}) {
  const item = useRef<HTMLLIElement>(null);
  const { src, indisponivel, aoCarregar, aoFalhar } = useCarregamentoDeFoto(rotaDaFoto(foto.id), {
    elemento: item,
    fila: filaDeMiniaturas,
  });
  const nome = `Foto ${numero} ${NOMES[lado]}`;
  return (
    <li ref={item}>
      <button
        type="button"
        aria-label={indisponivel ? `${nome}: Foto indisponível` : nome}
        aria-current={atual ? "true" : undefined}
        onClick={aoEscolher}
        className={cn(
          "relative flex h-[50px] w-[68px] cursor-pointer items-center justify-center overflow-hidden rounded-[8px] bg-tela-miniatura text-tela-texto transition-opacity focus-visible:outline-white! motion-reduce:transition-none",
          atual ? "opacity-100 outline-3 outline-offset-2 outline-white" : "opacity-55 hover:opacity-85",
        )}
      >
        {indisponivel ? (
          <Icon name="alert" size={18} />
        ) : src === undefined ? null : (
          // eslint-disable-next-line @next/next/no-img-element -- spec "Fotos de cidadãos": same-origin proxy, next/image forbidden
          <img
            key={src}
            src={src}
            alt=""
            decoding="async"
            referrerPolicy="no-referrer"
            onLoad={aoCarregar}
            onError={aoFalhar}
            className="absolute inset-0 size-full object-cover"
          />
        )}
      </button>
    </li>
  );
}

function BotaoDeSetas({
  rotulo,
  icone,
  lado,
  desativado,
  aoClicar,
}: {
  rotulo: string;
  icone: "back" | "chev";
  lado: "esquerda" | "direita";
  desativado: boolean;
  aoClicar: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={rotulo}
      // Not `disabled`: focus must not be lost when the end of the list is reached.
      aria-disabled={desativado || undefined}
      onClick={() => {
        if (!desativado) aoClicar();
      }}
      className={cn(
        "absolute top-1/2 z-10 flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/16 text-white transition-colors focus-visible:outline-white! motion-reduce:transition-none",
        lado === "esquerda" ? "left-3.5" : "right-3.5",
        desativado ? "cursor-not-allowed opacity-35" : "cursor-pointer hover:bg-white/28",
      )}
    >
      <Icon name={icone} />
    </button>
  );
}

function Lado({
  lado,
  titulo,
  nome,
  fotos,
  indice,
  aoMudar,
}: {
  lado: LadoDaComparacao;
  titulo: string;
  /** Accessible name of the pane. */
  nome: string;
  fotos: readonly Foto[];
  indice: number;
  aoMudar: (indice: number) => void;
}) {
  const total = fotos.length;
  const posicao = Math.min(Math.max(indice, 0), Math.max(total - 1, 0));
  const foto = fotos[posicao];
  const nomes = NOMES[lado];
  const palco = useRef<HTMLDivElement>(null);
  // One slot per pane, no burst pace: the thumbnails keep the shared paced queue.
  const [filaDoPalco] = useState(() => criarFila(1));

  function aoTeclar(evento: KeyboardEvent<HTMLElement>): void {
    if (evento.altKey || evento.ctrlKey || evento.metaKey || evento.shiftKey) return;
    if (evento.key !== "ArrowLeft" && evento.key !== "ArrowRight") return;
    evento.preventDefault();
    const destino = posicao + (evento.key === "ArrowLeft" ? -1 : 1);
    if (destino >= 0 && destino < total) aoMudar(destino);
  }

  return (
    <section
      aria-label={nome}
      onKeyDown={aoTeclar}
      className="flex min-w-0 flex-1 basis-[480px] flex-col gap-3.5 bg-tela px-6 py-5"
    >
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-[16px] font-bold">{titulo}</h3>
        <span aria-live="polite" className="text-[14px] text-tela-texto tabular-nums">
          {total === 0 ? "Sem fotos" : `foto ${posicao + 1} de ${total}`}
        </span>
      </div>
      <div ref={palco} className="relative min-h-[420px] flex-1 overflow-hidden rounded-10 bg-tela-palco">
        {foto === undefined ? null : (
          <Estagio key={foto.id} foto={foto} numero={posicao + 1} lado={lado} palco={palco} fila={filaDoPalco} />
        )}
        {total === 0 ? null : (
          <>
            <BotaoDeSetas
              rotulo={`Foto anterior ${nomes}`}
              icone="back"
              lado="esquerda"
              desativado={posicao <= 0}
              aoClicar={() => aoMudar(posicao - 1)}
            />
            <BotaoDeSetas
              rotulo={`Próxima foto ${nomes}`}
              icone="chev"
              lado="direita"
              desativado={posicao >= total - 1}
              aoClicar={() => aoMudar(posicao + 1)}
            />
          </>
        )}
      </div>
      <ul className="flex flex-wrap gap-2.5">
        {fotos.map((item, k) => (
          <Miniatura
            key={item.id}
            foto={item}
            numero={k + 1}
            lado={lado}
            atual={k === posicao}
            aoEscolher={() => aoMudar(k)}
          />
        ))}
      </ul>
    </section>
  );
}

export type AberturaDaComparacao = {
  /** Photo shown first on each side (0-based). */
  indices: Record<LadoDaComparacao, number>;
  demandaId: number;
  nova: readonly Foto[];
  candidata: readonly Foto[];
};

/** Mounted only while open: the starting photos come from `abertura`, then each pane keeps its own. */
function Conteudo({ abertura }: { abertura: AberturaDaComparacao }) {
  const [indices, setIndices] = useState(abertura.indices);
  return (
    <div className="flex flex-1 flex-wrap gap-0.5 bg-tela-linha">
      <Lado
        lado="nova"
        titulo="Nova ocorrência"
        nome="Nova ocorrência"
        fotos={abertura.nova}
        indice={indices.nova}
        aoMudar={(i) => setIndices((atual) => ({ ...atual, nova: i }))}
      />
      <Lado
        lado="candidata"
        titulo={`Demanda candidata ${abertura.demandaId}`}
        nome={`Demanda candidata ${abertura.demandaId}`}
        fotos={abertura.candidata}
        indice={indices.candidata}
        aoMudar={(i) => setIndices((atual) => ({ ...atual, candidata: i }))}
      />
    </div>
  );
}

export function CompararFotos({
  abertura,
  aoFechar,
}: {
  /** `undefined` keeps it closed. */
  abertura: AberturaDaComparacao | undefined;
  aoFechar: () => void;
}) {
  return (
    <Dialog
      open={abertura !== undefined}
      onClose={aoFechar}
      variante="tela"
      title="Comparar fotos"
      subtitulo={abertura === undefined ? undefined : `Nova ocorrência e demanda ${abertura.demandaId}`}
      rotuloFechar="Fechar comparação"
    >
      {abertura === undefined ? null : <Conteudo abertura={abertura} />}
    </Dialog>
  );
}
