"use client";

import { copiarTexto } from "@/ui/copiar";
import { Icon } from "@/ui/Icon";
import { avisarFalha, avisarSucesso } from "@/ui/Notificacoes";

/** Decimals shown: 5 is about 1 m, already finer than the privacy grid. */
const CASAS = 5;

/** "-29.74612, -50.01234": the order map apps and search boxes accept when pasted. */
export function textoDasCoordenadas(latitude: number, longitude: number): string {
  return `${latitude.toFixed(CASAS)}, ${longitude.toFixed(CASAS)}`;
}

/**
 * Latitude and longitude of the demanda's point under the mini-map, with a button that copies
 * them (owner decision 2026-12-04). The point is the backend's privacy-grid node (about 55 m), so
 * the label says "aproximadas".
 */
export function CoordenadasDaDemanda({ latitude, longitude }: { latitude: number; longitude: number }) {
  const texto = textoDasCoordenadas(latitude, longitude);

  async function copiar() {
    if (await copiarTexto(texto)) {
      avisarSucesso("Coordenadas copiadas", { descricao: texto, id: "copia" });
    } else {
      avisarFalha("Não foi possível copiar", { descricao: `As coordenadas são ${texto}.`, id: "copia" });
    }
  }

  return (
    <div className="flex items-center justify-between gap-3 border-t border-line py-2 pr-2 pl-4 text-[14.5px]">
      <div className="flex min-w-0 flex-col">
        <span className="text-[13px] text-ink-3">Coordenadas aproximadas</span>
        <span className="font-semibold text-ink tabular-nums">{texto}</span>
      </div>
      <button
        type="button"
        onClick={() => void copiar()}
        aria-label="Copiar as coordenadas"
        title="Copiar coordenadas"
        className="flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-10 text-ink-2 hover:bg-soft hover:text-ink"
      >
        <Icon name="copy" size={16} />
      </button>
    </div>
  );
}
