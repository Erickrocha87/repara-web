"use client";

import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";

import { cn } from "@/ui/cn";
import { Icon } from "@/ui/Icon";

import {
  buscarLugares,
  ESPERA_AO_DIGITAR_MS,
  MINIMO_DE_CARACTERES,
  type DestinoDaBusca,
  type LugarEncontrado,
} from "./geocodificacao";
import type { FonteDeTiles } from "./tipos";

const MSG_CURTO = "Digite ao menos 3 caracteres.";
const MSG_NADA = "Endereço não encontrado.";
const MSG_FALHOU = "A busca de endereços não respondeu. Tente de novo.";

/**
 * "Ir para endereço ou bairro" on the map, with suggestions as you type (owner decision
 * 2026-12-04), like the mobile app: from 3 characters, after a 450 ms pause, at most 5, near the map
 * centre. An ARIA combobox: arrows move through the suggestions, Enter picks the highlighted one
 * (or the first), Escape closes the list, then clears the field. Only the latest answer counts.
 */
export function BuscaDeEndereco({
  tiles,
  centro,
  aoEscolher,
}: {
  tiles: FonteDeTiles;
  /** Centre of the map now, to rank nearby places first. */
  centro: () => { lat: number; lng: number } | undefined;
  aoEscolher: (destino: DestinoDaBusca) => void;
}) {
  const id = useId();
  const idLista = `${id}-sugestoes`;
  const [texto, setTexto] = useState("");
  // Suggestions of the text in `consulta`; `undefined` while nothing was asked for it.
  const [resultado, setResultado] = useState<{ consulta: string; lugares: readonly LugarEncontrado[] } | undefined>();
  const [aberta, setAberta] = useState(false);
  const [ativa, setAtiva] = useState(-1);
  const [buscando, setBuscando] = useState(false);
  const [aviso, setAviso] = useState<string | undefined>(undefined);
  const geracao = useRef(0);
  // Text put in the field by picking a suggestion: it is not searched again.
  const escolhido = useRef<string | undefined>(undefined);

  const consulta = texto.trim();
  const lugares = resultado?.consulta === consulta ? resultado.lugares : [];
  const mostrarLista = aberta && lugares.length > 0;

  async function pedir(alvo: string): Promise<readonly LugarEncontrado[] | undefined> {
    const minha = ++geracao.current;
    setBuscando(true);
    const encontrados = await buscarLugares(alvo, tiles, centro());
    if (minha !== geracao.current) return undefined;
    setBuscando(false);
    if (encontrados === undefined) {
      setAviso(MSG_FALHOU);
      return undefined;
    }
    setResultado({ consulta: alvo, lugares: encontrados });
    setAtiva(-1);
    setAviso(encontrados.length === 0 ? MSG_NADA : undefined);
    return encontrados;
  }

  useEffect(() => {
    if (consulta.length < MINIMO_DE_CARACTERES || consulta === escolhido.current) {
      geracao.current += 1; // drops an answer still on its way
      return;
    }
    const espera = setTimeout(() => void pedir(consulta), ESPERA_AO_DIGITAR_MS);
    return () => clearTimeout(espera);
    // `pedir` reads the latest props; only the typed text starts a search.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [consulta]);

  function escolher(lugar: LugarEncontrado) {
    escolhido.current = lugar.nome;
    geracao.current += 1;
    setTexto(lugar.nome);
    setAberta(false);
    setAtiva(-1);
    setBuscando(false);
    setAviso(undefined);
    aoEscolher(lugar.destino);
  }

  async function aoEnviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (consulta.length < MINIMO_DE_CARACTERES) {
      setAviso(MSG_CURTO);
      return;
    }
    const prontos = resultado?.consulta === consulta ? resultado.lugares : undefined;
    const escolha = prontos?.[ativa >= 0 ? ativa : 0];
    if (escolha !== undefined) {
      escolher(escolha);
      return;
    }
    if (prontos !== undefined) return; // asked already: nothing found
    const encontrados = await pedir(consulta);
    if (encontrados?.[0] !== undefined) escolher(encontrados[0]);
  }

  function aoTeclar(evento: KeyboardEvent<HTMLInputElement>) {
    if (evento.key === "ArrowDown" || evento.key === "ArrowUp") {
      if (lugares.length === 0) return;
      evento.preventDefault();
      setAberta(true);
      const passo = evento.key === "ArrowDown" ? 1 : -1;
      const n = lugares.length;
      setAtiva((atual) => (atual < 0 ? (passo > 0 ? 0 : n - 1) : (atual + passo + n) % n));
    } else if (evento.key === "Escape") {
      if (mostrarLista) {
        evento.preventDefault();
        setAberta(false);
        setAtiva(-1);
      } else if (texto !== "") {
        evento.preventDefault();
        setTexto("");
        setAviso(undefined);
      }
    }
  }

  return (
    <form role="search" aria-label="Ir para endereço ou bairro" onSubmit={aoEnviar} className="relative flex flex-col gap-1">
      <label className="flex h-[46px] w-[340px] items-center gap-2.5 rounded-10 bg-white px-3.5 text-ink-3 shadow-[inset_0_0_0_1px_var(--color-ctl)] focus-within:shadow-[inset_0_0_0_2px_var(--color-foco)]">
        <Icon name="search" size={16} />
        <input
          type="search"
          role="combobox"
          aria-label="Ir para endereço ou bairro"
          aria-autocomplete="list"
          aria-expanded={mostrarLista}
          aria-controls={idLista}
          aria-activedescendant={mostrarLista && ativa >= 0 ? `${idLista}-${ativa}` : undefined}
          aria-busy={buscando || undefined}
          autoComplete="off"
          spellCheck={false}
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value);
            setAberta(true);
            setAtiva(-1);
            setAviso(undefined);
          }}
          onKeyDown={aoTeclar}
          onFocus={() => setAberta(true)}
          onBlur={() => setAberta(false)}
          placeholder="Ir para endereço ou bairro"
          maxLength={120}
          className="min-w-0 flex-1 bg-transparent text-[15.5px] text-ink outline-none"
        />
        {buscando ? (
          <span
            aria-hidden="true"
            className="size-4 shrink-0 animate-spin rounded-full border-2 border-line-2 border-t-ink-2 motion-reduce:animate-none"
          />
        ) : null}
      </label>

      <ul
        id={idLista}
        role="listbox"
        aria-label="Sugestões de endereço"
        hidden={!mostrarLista}
        className="absolute top-[52px] right-0 z-[1000] flex w-[340px] flex-col overflow-hidden rounded-12 bg-white py-1.5 shadow-[0_1px_2px_rgba(22,32,29,0.12),0_12px_32px_-12px_rgba(22,32,29,0.35)] ring-1 ring-line"
      >
        {lugares.map((lugar, indice) => (
          <li
            key={`${lugar.nome}-${indice}`}
            id={`${idLista}-${indice}`}
            role="option"
            aria-selected={indice === ativa}
            // Keeps the focus in the field, so the list does not close before the click lands.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => escolher(lugar)}
            onMouseEnter={() => setAtiva(indice)}
            className={cn(
              "flex cursor-pointer items-start gap-2.5 px-3.5 py-2.5",
              indice === ativa ? "bg-hover" : undefined,
            )}
          >
            <Icon name="pin" size={16} className="mt-0.5 shrink-0 text-ink-3" />
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="truncate text-[15px] font-semibold text-ink">{lugar.nome}</span>
              {lugar.descricao === "" ? null : (
                <span className="truncate text-[13.5px] text-ink-3">{lugar.descricao}</span>
              )}
            </span>
          </li>
        ))}
      </ul>

      <p role="status" className="min-h-[18px] text-[13.5px] font-semibold text-erro">
        {aviso ?? ""}
      </p>
      <p role="status" className="sr-only">
        {mostrarLista
          ? `${lugares.length === 1 ? "1 sugestão" : `${lugares.length} sugestões`}. Use as setas para escolher.`
          : ""}
      </p>
    </form>
  );
}
