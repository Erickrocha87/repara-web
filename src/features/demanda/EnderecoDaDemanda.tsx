"use client";

import { useEffect, useState } from "react";

import { enderecoAproximado, type EnderecoAproximado } from "@/features/mapa/geocodificacao";
import type { FonteDeTiles } from "@/features/mapa/tipos";

/**
 * The side card's address while the backend has no address for the demanda yet (it looks each
 * one up once, in the background, backend V16; or an older backend): the street and region near the
 * demanda's point, asked from the browser (owner decision 2026-12-04).
 * Approximate (the card's label says so): the point is snapped to the privacy grid (about 55 m) and
 * carries no house number. The street, then the region on its own line, as `LinhasDeEndereco`.
 * "Endereço indisponível" when nothing is near or the lookup failed.
 */
export function EnderecoDaDemanda({
  latitude,
  longitude,
  tiles,
}: {
  latitude: number;
  longitude: number;
  tiles: FonteDeTiles;
}) {
  const chave = `${latitude},${longitude}`;
  const [resultado, setResultado] = useState<{ chave: string; endereco: EnderecoAproximado | null | undefined }>();

  useEffect(() => {
    let ativo = true;
    void enderecoAproximado(latitude, longitude, tiles).then((endereco) => {
      if (ativo) setResultado({ chave: `${latitude},${longitude}`, endereco });
    });
    return () => {
      ativo = false;
    };
  }, [latitude, longitude, tiles]);

  if (resultado?.chave !== chave) {
    return (
      <span className="inline-flex items-center gap-2">
        <span aria-hidden="true" className="inline-block h-4 w-48 animate-pulse rounded-[6px] bg-soft motion-reduce:animate-none" />
        <span className="sr-only">Buscando o endereço aproximado</span>
      </span>
    );
  }
  const { endereco } = resultado;
  if (endereco === null || endereco === undefined) return <>Endereço indisponível</>;
  return <LinhasDeEndereco via={endereco.via} regiao={endereco.regiao} />;
}

/** Street in the current text style, the region (when there is one) below it, quieter. */
export function LinhasDeEndereco({ via, regiao }: { via: string; regiao?: string }) {
  return (
    <>
      <span className="block">{via}</span>
      {regiao ? <span className="block text-[14px] font-normal text-ink-2">{regiao}</span> : null}
    </>
  );
}
