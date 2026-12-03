"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";

import { LIMITE_ALERTA_DIAS, rotuloDias } from "@/lib/format/dias";
import type { StatusDemanda } from "@/server/painel/dominio";
import { CategoriaIcon } from "@/ui/CategoriaBadge";
import { cn } from "@/ui/cn";
import { Icon } from "@/ui/Icon";
import { rotuloSituacao, StatusPill } from "@/ui/StatusPill";

import { fotosDaDemanda, type FotosDaDemanda } from "./actions";
import { MapaLeaflet, type ControleDoMapa } from "./MapaLeaflet";
import type { DemandaDoMapa, FonteDeTiles } from "./tipos";
import { corDaCategoria } from "./visual";

const SITUACOES: readonly StatusDemanda[] = ["ABERTA", "EM_ANDAMENTO"];

/** Category of the filter chips, in the order the demandas list them (queue order). */
function categoriasDe(demandas: readonly DemandaDoMapa[]) {
  const vistas = new Map<number, { id: number; codigo: string; nome: string; quantidade: number }>();
  for (const d of demandas) {
    const atual = vistas.get(d.categoria.id);
    if (atual === undefined) vistas.set(d.categoria.id, { ...d.categoria, quantidade: 1 });
    else atual.quantidade += 1;
  }
  return [...vistas.values()].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

/** "1º", "2º", … */
function ordinal(n: number): string {
  return `${n}º`;
}

/**
 * MapTiler geocoding of the typed text, from the browser (the same service and parameters as the
 * mobile app's search, ADR-006 of `../repara`). Only the typed text, the language and the country go
 * out; nothing about a demanda. `undefined` when nothing was found or the request failed.
 */
async function geocodificar(
  texto: string,
  chave: string,
): Promise<{ oeste: number; sul: number; leste: number; norte: number } | { lat: number; lng: number } | undefined> {
  const url = new URL(`https://api.maptiler.com/geocoding/${encodeURIComponent(texto)}.json`);
  url.searchParams.set("key", chave);
  url.searchParams.set("language", "pt");
  url.searchParams.set("country", "br");
  url.searchParams.set("limit", "1");
  try {
    const resposta = await fetch(url, { referrerPolicy: "origin", credentials: "omit" });
    if (!resposta.ok) return undefined;
    const json: unknown = await resposta.json();
    const primeiro = (json as { features?: unknown[] }).features?.[0] as
      | { bbox?: unknown; center?: unknown }
      | undefined;
    const bbox = primeiro?.bbox;
    if (Array.isArray(bbox) && bbox.length === 4 && bbox.every((v) => typeof v === "number" && Number.isFinite(v))) {
      const [oeste, sul, leste, norte] = bbox as [number, number, number, number];
      if (oeste < leste && sul < norte) return { oeste, sul, leste, norte };
    }
    const centro = primeiro?.center;
    if (Array.isArray(centro) && centro.length === 2 && centro.every((v) => typeof v === "number" && Number.isFinite(v))) {
      const [lng, lat] = centro as [number, number];
      return { lat, lng };
    }
    return undefined;
  } catch {
    return undefined;
  }
}

function FotosDaSelecionada({ demandaId }: { demandaId: number }) {
  const [fotos, setFotos] = useState<{ id: number; valor: FotosDaDemanda | null } | undefined>();
  useEffect(() => {
    let ativo = true;
    void fotosDaDemanda(demandaId).then((r) => {
      if (ativo) setFotos({ id: demandaId, valor: r.ok ? r.valor : null });
    });
    return () => {
      ativo = false;
    };
  }, [demandaId]);

  const atual = fotos?.id === demandaId ? fotos : undefined;
  if (atual === undefined) {
    return (
      <div className="flex gap-2" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <span key={i} className="h-[74px] w-[100px] animate-pulse rounded-10 bg-line" />
        ))}
      </div>
    );
  }
  if (atual.valor === null || atual.valor.ids.length === 0) return null;
  const { ids, mais } = atual.valor;
  return (
    <ul className="flex gap-2" aria-label="Fotos dos relatos mais recentes">
      {ids.map((id, indice) => (
        <li key={id} className="relative h-[74px] w-[100px] overflow-hidden rounded-10 bg-[#B9C0BC]">
          {/* eslint-disable-next-line @next/next/no-img-element -- spec "Fotos de cidadãos": same-origin proxy, next/image forbidden */}
          <img
            src={`/api/fotos/${encodeURIComponent(id)}`}
            alt={`Foto ${indice + 1} dos relatos da demanda ${demandaId}`}
            referrerPolicy="no-referrer"
            decoding="async"
            className="size-full object-cover"
          />
          {indice === ids.length - 1 && mais > 0 ? (
            <span className="absolute inset-0 flex items-center justify-center bg-[rgba(22,32,29,0.55)] text-[15px] font-extrabold text-white">
              +{mais}
              <span className="sr-only"> fotos</span>
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function PainelDaSelecionada({ demanda, aoFechar }: { demanda: DemandaDoMapa; aoFechar: () => void }) {
  const alerta = demanda.dias !== undefined && demanda.dias >= LIMITE_ALERTA_DIAS;
  return (
    <section
      aria-label={`Demanda ${demanda.id} selecionada`}
      className="flex flex-col gap-[18px] rounded-14 bg-white p-5 shadow-[inset_0_0_0_1px_var(--color-line)]"
    >
      <div className="flex items-start gap-3">
        <CategoriaIcon codigo={demanda.categoria.codigo} size={44} className="rounded-12" />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h2 className="text-[19px] font-extrabold tracking-[-0.02em] text-ink">{demanda.categoria.nome}</h2>
          <p className="text-[14px] text-ink-2">Demanda {demanda.id} · Endereço indisponível</p>
        </div>
        <button
          type="button"
          onClick={aoFechar}
          aria-label="Fechar"
          className="flex size-[34px] shrink-0 cursor-pointer items-center justify-center rounded-9 text-ink-2 hover:bg-canvas hover:text-ink"
        >
          <Icon name="close" size={16} />
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <div className="flex flex-col gap-0.5 rounded-12 bg-canvas px-3.5 py-3">
          <span className="text-[24px] font-extrabold tracking-[-0.03em] tabular-nums">{demanda.relatos}</span>
          <span className="text-[13px] text-ink-2">
            {demanda.relatos === 1 ? "relato independente" : "relatos independentes"}
          </span>
        </div>
        <div className="flex flex-col gap-0.5 rounded-12 bg-canvas px-3.5 py-3">
          <span
            className={cn(
              "text-[24px] font-extrabold tracking-[-0.03em] tabular-nums",
              alerta ? "text-warn" : "text-ink",
            )}
          >
            {demanda.dias === undefined ? "—" : rotuloDias(demanda.dias)}
          </span>
          <span className="text-[13px] text-ink-2">em aberto</span>
        </div>
      </div>

      <dl className="flex flex-col gap-2.5 text-[14px]">
        <div className="flex items-center justify-between gap-3">
          <dt className="text-ink-2">Situação</dt>
          <dd>
            <StatusPill status={demanda.status} />
          </dd>
        </div>
        <div className="flex items-center justify-between gap-3">
          <dt className="text-ink-2">Protocolo oficial</dt>
          <dd className={demanda.numeroProtocolo ? "font-semibold tabular-nums" : "text-ink-3"}>
            {demanda.numeroProtocolo ?? "Não informado"}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-3">
          <dt className="text-ink-2">Posição na fila</dt>
          <dd className="font-bold tabular-nums">{ordinal(demanda.posicaoFila)}</dd>
        </div>
      </dl>

      <FotosDaSelecionada demandaId={demanda.id} />

      <div className="flex flex-col gap-2">
        <Link
          href={`/demandas/${demanda.id}`}
          className="flex h-11 items-center justify-center rounded-11 bg-brand text-[14.5px] font-bold text-white hover:bg-brand-ink"
        >
          Abrir demanda
        </Link>
        <Link
          href={`/demandas/${demanda.id}?acao=situacao`}
          className="flex h-11 items-center justify-center rounded-11 bg-white text-[14.5px] font-bold text-ink shadow-[inset_0_0_0_1px_var(--color-line-2)] hover:bg-canvas"
        >
          Alterar situação
        </Link>
      </div>
    </section>
  );
}

/**
 * Client part of the map screen: filters (category chips and status, the queue's), the address
 * search (MapTiler geocoding, only with a key), the Leaflet map with its floating controls and
 * legend, and the side panel (the selected demanda and the counts of the visible area). Gets plain
 * data only; photos come through a Server Action and the photo proxy.
 */
export function PainelDoMapa({
  demandas,
  truncado,
  tiles,
}: {
  demandas: readonly DemandaDoMapa[];
  truncado: boolean;
  tiles: FonteDeTiles;
}) {
  const controle = useRef<ControleDoMapa>(null);
  const [categoriaId, setCategoriaId] = useState<number | undefined>(undefined);
  const [situacao, setSituacao] = useState<StatusDemanda | undefined>(undefined);
  const [selecionadaId, setSelecionadaId] = useState<number | undefined>(undefined);
  const [naArea, setNaArea] = useState<ReadonlySet<number>>(new Set());
  const [busca, setBusca] = useState("");
  const [buscando, setBuscando] = useState(false);
  const [avisoBusca, setAvisoBusca] = useState<string | undefined>(undefined);

  const categorias = useMemo(() => categoriasDe(demandas), [demandas]);
  const filtradas = useMemo(
    () =>
      demandas.filter(
        (d) =>
          (categoriaId === undefined || d.categoria.id === categoriaId) &&
          (situacao === undefined || d.status === situacao),
      ),
    [demandas, categoriaId, situacao],
  );
  const selecionada = filtradas.find((d) => d.id === selecionadaId);
  const visiveis = filtradas.filter((d) => naArea.has(d.id));
  const porCategoriaNaArea = categoriasDe(visiveis);

  async function buscar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (tiles.tipo !== "maptiler") return;
    const texto = busca.trim();
    if (texto.length < 3) {
      setAvisoBusca("Digite ao menos 3 caracteres.");
      return;
    }
    setBuscando(true);
    setAvisoBusca(undefined);
    const destino = await geocodificar(texto.slice(0, 120), tiles.chave);
    setBuscando(false);
    if (destino === undefined) setAvisoBusca("Endereço não encontrado.");
    else controle.current?.irPara(destino);
  }

  return (
    <>
      <div className="flex items-start gap-4 px-10 pt-7">
        <div className="flex flex-1 flex-col gap-1">
          <h1 className="text-[28px] font-extrabold tracking-[-0.03em] text-ink">Mapa de demandas</h1>
          <p className="text-[15px] text-ink-2">
            {demandas.length === 1 ? "1 demanda não encerrada" : `${demandas.length} demandas não encerradas`}.
            O número no marcador é a quantidade de relatos.
          </p>
        </div>
        {tiles.tipo === "maptiler" ? (
          <form role="search" aria-label="Ir para endereço ou bairro" onSubmit={buscar} className="flex flex-col gap-1">
            <label className="flex h-11 w-[340px] items-center gap-2.5 rounded-11 bg-white px-3.5 text-ink-3 shadow-[inset_0_0_0_1px_var(--color-line-2)] focus-within:shadow-[inset_0_0_0_2px_var(--color-brand)]">
              <Icon name="search" size={16} />
              <input
                type="search"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Ir para endereço ou bairro"
                aria-label="Ir para endereço ou bairro"
                maxLength={120}
                aria-busy={buscando || undefined}
                className="min-w-0 flex-1 bg-transparent text-[14.5px] text-ink outline-none"
              />
            </label>
            <p role="status" className="min-h-[18px] text-[13px] font-semibold text-warn">
              {avisoBusca ?? ""}
            </p>
          </form>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-2 px-10 pt-[18px] pb-4">
        <div role="group" aria-label="Filtrar por categoria" className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={categoriaId === undefined}
            onClick={() => setCategoriaId(undefined)}
            className={cn(
              "inline-flex h-9 cursor-pointer items-center gap-[7px] rounded-pill text-[14px] font-semibold whitespace-nowrap",
              categoriaId === undefined
                ? "bg-ink px-[15px] text-white"
                : "bg-white pr-[13px] pl-[11px] text-ink shadow-[inset_0_0_0_1px_var(--color-line-2)] hover:bg-canvas",
            )}
          >
            Todas
          </button>
          {categorias.map((categoria) => {
            const ativa = categoriaId === categoria.id;
            return (
              <button
                key={categoria.id}
                type="button"
                aria-pressed={ativa}
                onClick={() => setCategoriaId(ativa ? undefined : categoria.id)}
                className={cn(
                  "inline-flex h-9 cursor-pointer items-center gap-[7px] rounded-pill text-[14px] font-semibold whitespace-nowrap",
                  ativa
                    ? "bg-ink px-[15px] text-white"
                    : "bg-white pr-[13px] pl-[11px] text-ink shadow-[inset_0_0_0_1px_var(--color-line-2)] hover:bg-canvas",
                )}
              >
                <span
                  aria-hidden="true"
                  className="size-2.5 rounded-full"
                  style={{ background: corDaCategoria(categoria.codigo) }}
                />
                {categoria.nome}
                <span className={cn("text-[13px] tabular-nums", ativa ? "text-white/75" : "text-ink-3")}>
                  {categoria.quantidade}
                </span>
              </button>
            );
          })}
        </div>
        <span aria-hidden="true" className="mx-1.5 h-7 w-px bg-line-2" />
        <label className="relative">
          <span className="sr-only">Situação</span>
          <select
            value={situacao ?? ""}
            onChange={(e) => setSituacao(e.target.value === "" ? undefined : (e.target.value as StatusDemanda))}
            className="h-10 cursor-pointer appearance-none rounded-11 bg-white pr-9 pl-3.5 text-[14px] font-semibold text-ink shadow-[inset_0_0_0_1px_var(--color-line-2)]"
          >
            <option value="">Todas as situações</option>
            {SITUACOES.map((s) => (
              <option key={s} value={s}>
                {rotuloSituacao(s)}
              </option>
            ))}
          </select>
          <Icon name="down" size={16} className="pointer-events-none absolute top-3 right-3 text-ink-2" />
        </label>
        {truncado ? (
          <p role="status" className="ml-auto text-[13.5px] font-semibold text-warn">
            Há mais demandas do que o mapa mostra. Use os filtros.
          </p>
        ) : null}
      </div>

      <div className="flex min-h-0 flex-1 gap-5 px-10 pb-10">
        <div className="relative min-w-0 flex-1 overflow-hidden rounded-14 shadow-[inset_0_0_0_1px_var(--color-line)]">
          <MapaLeaflet
            ref={controle}
            demandas={filtradas}
            selecionadaId={selecionada?.id}
            aoSelecionar={setSelecionadaId}
            aoMudarArea={setNaArea}
            tiles={tiles}
          />

          <div className="absolute top-4 right-4 z-[500] flex flex-col overflow-hidden rounded-12 bg-white shadow-[0_1px_2px_rgba(22,32,29,0.12),0_8px_24px_-8px_rgba(22,32,29,0.22)]">
            <button
              type="button"
              aria-label="Aproximar"
              onClick={() => controle.current?.aproximar()}
              className="flex size-10 cursor-pointer items-center justify-center text-[20px] font-semibold text-ink hover:bg-canvas"
            >
              +
            </button>
            <span aria-hidden="true" className="h-px bg-line" />
            <button
              type="button"
              aria-label="Afastar"
              onClick={() => controle.current?.afastar()}
              className="flex size-10 cursor-pointer items-center justify-center text-[20px] font-semibold text-ink hover:bg-canvas"
            >
              −
            </button>
          </div>
          <button
            type="button"
            aria-label="Ver todas as demandas"
            title="Ver todas as demandas"
            onClick={() => controle.current?.verTudo()}
            className="absolute top-[116px] right-4 z-[500] flex size-10 cursor-pointer items-center justify-center rounded-12 bg-white text-ink shadow-[0_1px_2px_rgba(22,32,29,0.12),0_8px_24px_-8px_rgba(22,32,29,0.22)] hover:bg-canvas"
          >
            <Icon name="locate" size={20} />
          </button>

          <div
            aria-hidden="true"
            className="absolute bottom-7 left-4 z-[500] flex items-center gap-3.5 rounded-12 bg-white px-3.5 py-2.5 text-[13px] font-semibold text-ink-2 shadow-[0_1px_2px_rgba(22,32,29,0.12),0_8px_24px_-8px_rgba(22,32,29,0.22)]"
          >
            {categorias.map((categoria) => (
              <span key={categoria.id} className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-full" style={{ background: corDaCategoria(categoria.codigo) }} />
                {categoria.nome}
              </span>
            ))}
            <span className="h-[18px] w-px bg-line-2" />
            <span className="flex items-center gap-1.5">
              <span className="block size-4 rounded-full bg-[conic-gradient(#C9500C_0_90deg,#0A6A94_90deg_180deg,#6442C2_180deg_270deg,#7A5718_270deg)] p-[3px]">
                <span className="block size-full rounded-full bg-white" />
              </span>
              Grupo: clique para aproximar
            </span>
          </div>
        </div>

        <aside aria-label="Demanda selecionada" className="flex w-[360px] shrink-0 flex-col gap-3 overflow-y-auto">
          {selecionada === undefined ? (
            <div className="flex flex-col gap-2 rounded-14 bg-white p-5 shadow-[inset_0_0_0_1px_var(--color-line)]">
              <p className="text-[16px] font-bold text-ink">Nenhuma demanda selecionada</p>
              <p className="text-[14px] text-ink-2">
                Clique num marcador para ver a demanda aqui. Os grupos aproximam o mapa.
              </p>
            </div>
          ) : (
            <PainelDaSelecionada
              key={selecionada.id}
              demanda={selecionada}
              aoFechar={() => setSelecionadaId(undefined)}
            />
          )}

          <section
            aria-labelledby="titulo-area"
            className="flex flex-col gap-3 rounded-14 bg-white px-5 py-4 shadow-[inset_0_0_0_1px_var(--color-line)]"
          >
            <div className="flex items-baseline justify-between">
              <h2 id="titulo-area" className="text-[16px] font-bold tracking-[-0.01em]">
                Nesta área do mapa
              </h2>
              <span className="text-[13.5px] text-ink-3 tabular-nums">
                {visiveis.length === 1 ? "1 demanda" : `${visiveis.length} demandas`}
              </span>
            </div>
            {porCategoriaNaArea.length === 0 ? (
              <p className="text-[14px] text-ink-3">Nenhuma demanda nesta área.</p>
            ) : (
              <ul className="flex flex-col gap-3">
                {porCategoriaNaArea.map((categoria) => (
                  <li key={categoria.id} className="flex items-center gap-2.5 text-[14px]">
                    <span
                      aria-hidden="true"
                      className="size-2.5 rounded-full"
                      style={{ background: corDaCategoria(categoria.codigo) }}
                    />
                    <span className="flex-1">{categoria.nome}</span>
                    <span className="font-bold tabular-nums">{categoria.quantidade}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </>
  );
}
