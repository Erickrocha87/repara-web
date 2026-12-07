"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { FotoGrade } from "@/features/demanda/FotoGrade";

import { CompararFotos, type AberturaDaComparacao, type LadoDaComparacao } from "./CompararFotos";

/**
 * Glue between the review's photo thumbnails and the comparison dialog. `ProvedorDeFotos` wraps the
 * review screen: it holds the new occurrence's image ids (plain data from the detail) and the
 * dialog. The selected candidate is the only candidate card mounted, so its photo list registers
 * itself here (a ref: only read when the dialog opens). Outside a provider (a card rendered on its
 * own) the thumbnails keep the demanda's own enlarged-photo dialog.
 */

type Foto = { id: string };

type Contexto = {
  /** A candidate is registered: only then can the comparison open. */
  haCandidata: boolean;
  abrir: (lado: LadoDaComparacao, indice: number) => void;
  registrarCandidata: (candidata: { demandaId: number; fotos: readonly Foto[] }) => () => void;
};

const ContextoDeFotos = createContext<Contexto | undefined>(undefined);

export function ProvedorDeFotos({
  nova,
  comCandidata = true,
  children,
}: {
  nova: readonly Foto[];
  /** Whether the review shows a candidate; without one the thumbnails keep the enlarged-photo dialog. */
  comCandidata?: boolean;
  children: ReactNode;
}) {
  const [abertura, setAbertura] = useState<AberturaDaComparacao | undefined>(undefined);
  const candidata = useRef<{ demandaId: number; fotos: readonly Foto[] } | undefined>(undefined);

  const abrir = useCallback(
    (lado: LadoDaComparacao, indice: number) => {
      const atual = candidata.current;
      if (atual === undefined) return;
      setAbertura({
        indices: { nova: lado === "nova" ? indice : 0, candidata: lado === "candidata" ? indice : 0 },
        demandaId: atual.demandaId,
        nova,
        candidata: atual.fotos,
      });
    },
    [nova],
  );
  const registrarCandidata = useCallback((dados: { demandaId: number; fotos: readonly Foto[] }) => {
    candidata.current = dados;
    return () => {
      if (candidata.current === dados) candidata.current = undefined;
    };
  }, []);
  const valor = useMemo(
    () => ({ haCandidata: comCandidata, abrir, registrarCandidata }),
    [comCandidata, abrir, registrarCandidata],
  );

  return (
    <ContextoDeFotos.Provider value={valor}>
      {children}
      <CompararFotos abertura={abertura} aoFechar={() => setAbertura(undefined)} />
    </ContextoDeFotos.Provider>
  );
}

/**
 * Registers a selected candidate that shows no thumbnails (the others register through
 * `FotosDaRevisao`) with the comparison, so it opens with an empty candidate pane ("Sem fotos") when the candidate has no photos. Renders nothing.
 */
export function RegistroDaCandidata({
  demandaId,
  fotos,
}: {
  demandaId: number;
  fotos: readonly Foto[];
}) {
  const registrar = useContext(ContextoDeFotos)?.registrarCandidata;
  useEffect(() => {
    if (registrar === undefined) return;
    return registrar({ demandaId, fotos });
  }, [registrar, demandaId, fotos]);
  return null;
}

/**
 * Thumbnails of one side of the review. `fotos` are the ones shown. Without a candidate the new
 * occurrence's thumbnails keep the demanda's own enlarged-photo dialog (nothing to compare with).
 */
export function FotosDaRevisao({
  lado,
  fotos,
  todas = fotos,
  data,
  demandaId,
}: {
  lado: LadoDaComparacao;
  fotos: readonly Foto[];
  /** Candidate side: the complete list the comparison opens with. */
  todas?: readonly Foto[];
  data: string;
  /** Candidate side: the demanda whose photos these are. */
  demandaId?: number;
}) {
  const contexto = useContext(ContextoDeFotos);
  const registrar = contexto?.registrarCandidata;
  useEffect(() => {
    if (lado !== "candidata" || registrar === undefined || demandaId === undefined) return;
    return registrar({ demandaId, fotos: todas });
  }, [lado, registrar, demandaId, todas]);

  if (contexto === undefined || (lado === "nova" && !contexto.haCandidata)) {
    return <FotoGrade fotos={fotos} data={data} variante="grade" />;
  }
  const nome = lado === "nova" ? "da nova ocorrência" : "da candidata";
  return (
    <FotoGrade
      fotos={fotos}
      data={data}
      variante="grade"
      comparar={{
        aoAbrir: (indice) => contexto.abrir(lado, indice),
        rotulo: (numero) => `Comparar fotos: foto ${numero} ${nome}`,
      }}
    />
  );
}

/** "Mais fotos" of the candidate: a button inside the review, plain text outside it. */
export function MaisFotos({ primeiraOculta }: { primeiraOculta: number }) {
  const contexto = useContext(ContextoDeFotos);
  if (contexto === undefined) return <p className="text-[13.5px] text-ink-3">Mais fotos</p>;
  return (
    <button
      type="button"
      onClick={() => contexto.abrir("candidata", primeiraOculta)}
      className="inline-flex min-h-[38px] w-fit cursor-pointer items-center rounded-10 px-3 text-[14.5px] font-bold text-ink-2 hover:bg-soft hover:text-ink"
    >
      Mais fotos
    </button>
  );
}
