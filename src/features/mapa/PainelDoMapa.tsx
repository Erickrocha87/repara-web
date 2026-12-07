"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { LIMITE_ALERTA_DIAS, rotuloDias } from "@/lib/format/dias";
import type { StatusDemanda } from "@/server/painel/dominio";
import { CategoriaIcon } from "@/ui/CategoriaBadge";
import { cn } from "@/ui/cn";
import { Icon } from "@/ui/Icon";
import { copiarTexto } from "@/ui/copiar";
import { avisarFalha, avisarSucesso } from "@/ui/Notificacoes";
import { rotuloSituacao } from "@/ui/StatusPill";

import { BuscaDeEndereco } from "./BuscaDeEndereco";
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

type Ordem = "relatos" | "antigas";

/** Most reports first (the queue's own order), or longest open first; ties by queue rank. */
function ordenar(demandas: readonly DemandaDoMapa[], ordem: Ordem): DemandaDoMapa[] {
  const dias = (d: DemandaDoMapa) => d.dias ?? -1;
  return [...demandas].sort((a, b) =>
    ordem === "relatos"
      ? b.relatos - a.relatos || dias(b) - dias(a) || a.posicaoFila - b.posicaoFila
      : dias(b) - dias(a) || b.relatos - a.relatos || a.posicaoFila - b.posicaoFila,
  );
}

/** "em aberto há 38 dias", "aberta hoje"; nothing when the creation date was invalid. */
function textoDaEspera(dias: number | undefined): string | undefined {
  if (dias === undefined) return undefined;
  return dias === 0 ? "aberta hoje" : `em aberto há ${rotuloDias(dias)}`;
}

/** How long the copy button shows its check. The toast says what was copied. */
const MS_COPIADO = 1600;

const ROTULOS_ORDEM: readonly { valor: Ordem; rotulo: string }[] = [
  { valor: "relatos", rotulo: "Mais relatos" },
  { valor: "antigas", rotulo: "Mais antigas" },
];

/**
 * Client part of the map screen: filters (category chips and status, the queue's), the address
 * search (MapTiler geocoding, only with a key), the Leaflet map with its floating controls, and the
 * side list of the demandas in the visible area (owner decision 2026-12-04, artifact board "Mapa ·
 * proposta A"). Nothing is selected: each row copies the demanda number, to look it up in the
 * queue. Hovering or focusing a row highlights its marker; clicking a marker highlights its row.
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
  const [destacadaId, setDestacadaId] = useState<number | undefined>(undefined);
  const [ordem, setOrdem] = useState<Ordem>("relatos");
  const [copiadaId, setCopiadaId] = useState<number | undefined>(undefined);
  const temporizador = useRef<ReturnType<typeof setTimeout>>(undefined);
  const linhas = useRef(new Map<number, HTMLLIElement>());
  const [naArea, setNaArea] = useState<ReadonlySet<number>>(new Set());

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
  const visiveis = filtradas.filter((d) => naArea.has(d.id));
  const porCategoriaNaArea = categoriasDe(visiveis);
  const relatosNaArea = visiveis.reduce((soma, d) => soma + d.relatos, 0);
  const lista = ordenar(visiveis, ordem);
  const destacada = filtradas.find((d) => d.id === destacadaId)?.id;

  useEffect(() => () => clearTimeout(temporizador.current), []);

  async function copiar(id: number) {
    const ok = await copiarTexto(String(id));
    clearTimeout(temporizador.current);
    if (!ok) {
      setCopiadaId(undefined);
      avisarFalha("Não foi possível copiar", { descricao: `O número da demanda é ${id}.`, id: "copia" });
      return;
    }
    setCopiadaId(id);
    temporizador.current = setTimeout(() => setCopiadaId(undefined), MS_COPIADO);
    // One toast at a time: copying another number replaces it.
    avisarSucesso(`Número da demanda ${id} copiado`, { descricao: "Cole na busca da fila.", id: "copia" });
  }

  function aoClicarMarcador(id: number) {
    setDestacadaId(id);
    linhas.current.get(id)?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  }

  return (
    <>
      <div className="flex flex-wrap items-end gap-4 px-10 pt-7">
        <div className="flex flex-1 basis-[380px] flex-col gap-1">
          <h1 className="text-[30px] leading-[1.15] font-extrabold tracking-[-0.03em] text-ink">Mapa de demandas</h1>
          <p className="text-[16px] text-ink-2">
            {demandas.length === 1 ? "1 demanda não encerrada" : `${demandas.length} demandas não encerradas`}.
            O número no marcador é a quantidade de relatos.
          </p>
        </div>
        <BuscaDeEndereco
          tiles={tiles}
          centro={() => controle.current?.centro()}
          aoEscolher={(destino) => controle.current?.irPara(destino)}
        />
      </div>

      {/* Two columns (owner decision 2026-12-04): the filters sit above the map only, and the list of
          the area runs from the filters line to the bottom. */}
      <div className="flex min-h-0 flex-1 gap-5 px-10 pt-4 pb-10">
        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label="Filtrar por categoria" className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-pressed={categoriaId === undefined}
                onClick={() => setCategoriaId(undefined)}
                className={cn(
                  "inline-flex h-[38px] cursor-pointer items-center gap-2 rounded-pill text-[14.5px] font-semibold whitespace-nowrap",
                  categoriaId === undefined
                    ? "bg-ink px-3.5 text-white"
                    : "bg-white pr-3 pl-3.5 text-ink shadow-[inset_0_0_0_1px_var(--color-ctl)] hover:bg-hover hover:shadow-[inset_0_0_0_1px_var(--color-ctl)]",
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
                      "inline-flex h-[38px] cursor-pointer items-center gap-2 rounded-pill text-[14.5px] font-semibold whitespace-nowrap",
                      ativa
                        ? "bg-ink px-3.5 text-white"
                        : "bg-white pr-3 pl-3.5 text-ink shadow-[inset_0_0_0_1px_var(--color-ctl)] hover:bg-hover hover:shadow-[inset_0_0_0_1px_var(--color-ctl)]",
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className="size-2.5 rounded-full"
                      style={{ background: corDaCategoria(categoria.codigo) }}
                    />
                    {categoria.nome}
                    <span className={cn("font-semibold tabular-nums", ativa ? "text-white/75" : "text-ink-3")}>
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
                className="h-[38px] cursor-pointer appearance-none rounded-pill bg-white pr-9 pl-3.5 text-[14.5px] font-semibold text-ink shadow-[inset_0_0_0_1px_var(--color-ctl)] hover:bg-hover hover:shadow-[inset_0_0_0_1px_var(--color-ctl)]"
              >
                <option value="">Todas as situações</option>
                {SITUACOES.map((s) => (
                  <option key={s} value={s}>
                    {rotuloSituacao(s)}
                  </option>
                ))}
              </select>
              <Icon name="down" size={16} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-ink-2" />
            </label>
            {truncado ? (
              <p role="status" className="ml-auto text-[13.5px] font-bold text-warn">
                Há mais demandas do que o mapa mostra. Use os filtros.
              </p>
            ) : null}
          </div>

          <div className="relative min-h-0 flex-1 overflow-hidden rounded-14 bg-soft shadow-[inset_0_0_0_1px_var(--color-line)]">
            <MapaLeaflet
              ref={controle}
              demandas={filtradas}
              destacadaId={destacada}
              aoClicarMarcador={aoClicarMarcador}
              aoMudarArea={setNaArea}
              tiles={tiles}
            />

            <div className="absolute top-4 right-4 z-[500] flex flex-col overflow-hidden rounded-12 bg-white shadow-[0_1px_2px_rgba(22,32,29,0.12),0_8px_24px_-8px_rgba(22,32,29,0.22)]">
              <button
                type="button"
                aria-label="Aproximar"
                onClick={() => controle.current?.aproximar()}
                className="flex size-11 cursor-pointer items-center justify-center text-ink hover:bg-hover"
              >
                <Icon name="plus" size={20} />
              </button>
              <span aria-hidden="true" className="h-px bg-line" />
              <button
                type="button"
                aria-label="Afastar"
                onClick={() => controle.current?.afastar()}
                className="flex size-11 cursor-pointer items-center justify-center text-ink hover:bg-hover"
              >
                <Icon name="minus" size={20} />
              </button>
            </div>
            <button
              type="button"
              aria-label="Ver todas as demandas"
              title="Ver todas as demandas"
              onClick={() => controle.current?.verTudo()}
              className="absolute top-[122px] right-4 z-[500] flex size-11 cursor-pointer items-center justify-center rounded-12 bg-white text-ink shadow-[0_1px_2px_rgba(22,32,29,0.12),0_8px_24px_-8px_rgba(22,32,29,0.22)] hover:bg-hover"
            >
              <Icon name="locate" size={20} />
            </button>

            <div
              aria-hidden="true"
              className="absolute bottom-7 left-4 z-[500] flex items-center gap-1.5 rounded-12 bg-white px-3 py-2 text-[13px] font-bold text-ink-2 shadow-[0_1px_2px_rgba(22,32,29,0.12),0_8px_24px_-8px_rgba(22,32,29,0.22)]"
            >
              <span
                className="block size-4 rounded-full p-[3px]"
                style={{
                  background: `conic-gradient(${corDaCategoria("BURACO")} 0 90deg, ${corDaCategoria("ESGOTO")} 90deg 180deg, ${corDaCategoria("POSTE_CAIDO")} 180deg 270deg, ${corDaCategoria("DEJETO")} 270deg)`,
                }}
              >
                <span className="block size-full rounded-full bg-white" />
              </span>
              Grupo: clique para aproximar
            </div>
          </div>
        </div>

        <aside aria-label="Demandas nesta área" className="flex min-h-0 w-[380px] shrink-0 flex-col">
          <section
            aria-labelledby="titulo-area"
            className="flex min-h-0 flex-1 flex-col gap-3.5 rounded-14 bg-white px-5 pt-[18px] pb-2.5 shadow-[inset_0_0_0_1px_var(--color-line)]"
          >
            <div className="flex items-baseline justify-between gap-3">
              <h2 id="titulo-area" className="text-[16px] font-extrabold tracking-[-0.01em] text-ink">
                Nesta área do mapa
              </h2>
              <span className="text-[14px] text-ink-3 tabular-nums">
                {visiveis.length === 1 ? "1 demanda" : `${visiveis.length} demandas`} ·{" "}
                {relatosNaArea === 1 ? "1 relato" : `${relatosNaArea} relatos`}
              </span>
            </div>

            {visiveis.length === 0 ? (
              <p className="pb-2.5 text-[14px] text-ink-3">
                Nenhuma demanda nesta área. Afaste o mapa ou mude os filtros.
              </p>
            ) : (
              <>
                <div aria-hidden="true" className="flex h-2 gap-0.5 overflow-hidden rounded-pill bg-line">
                  {porCategoriaNaArea.map((categoria) => (
                    <span
                      key={categoria.id}
                      className="h-full"
                      style={{ flexGrow: categoria.quantidade, background: corDaCategoria(categoria.codigo) }}
                    />
                  ))}
                </div>
                <ul aria-label="Por categoria" className="flex flex-wrap gap-x-3.5 gap-y-1.5 text-[13.5px] text-ink-2">
                  {porCategoriaNaArea.map((categoria) => (
                    <li key={categoria.id} className="inline-flex items-center gap-1.5">
                      <span
                        aria-hidden="true"
                        className="size-2.5 rounded-full"
                        style={{ background: corDaCategoria(categoria.codigo) }}
                      />
                      {categoria.nome}
                      <b className="font-bold text-ink tabular-nums">{categoria.quantidade}</b>
                    </li>
                  ))}
                </ul>

                <div className="flex items-center border-t border-line pt-3">
                  <div role="group" aria-label="Ordenar" className="inline-flex gap-0.5 rounded-10 bg-soft p-[3px]">
                    {ROTULOS_ORDEM.map(({ valor, rotulo }) => (
                      <button
                        key={valor}
                        type="button"
                        aria-pressed={ordem === valor}
                        onClick={() => setOrdem(valor)}
                        className={cn(
                          "h-8 cursor-pointer rounded-[8px] px-2.5 text-[13.5px] font-bold",
                          ordem === valor
                            ? "bg-white text-ink shadow-[0_1px_2px_rgba(16,32,28,0.12)]"
                            : "text-ink-2 hover:text-ink",
                        )}
                      >
                        {rotulo}
                      </button>
                    ))}
                  </div>
                </div>

                <ul aria-label="Demandas desta área" className="-mx-2 flex min-h-0 flex-col overflow-y-auto">
                  {lista.map((d) => {
                    const alerta = d.dias !== undefined && d.dias >= LIMITE_ALERTA_DIAS;
                    const espera = textoDaEspera(d.dias);
                    const copiada = copiadaId === d.id;
                    return (
                      <li
                        key={d.id}
                        ref={(el) => {
                          if (el === null) linhas.current.delete(d.id);
                          else linhas.current.set(d.id, el);
                        }}
                        onMouseEnter={() => setDestacadaId(d.id)}
                        onMouseLeave={() => setDestacadaId(undefined)}
                        onFocus={() => setDestacadaId(d.id)}
                        onBlur={() => setDestacadaId(undefined)}
                        className={cn(
                          "grid grid-cols-[34px_minmax(0,1fr)_auto_40px] items-center gap-3 rounded-10 px-2 py-2.5 [&+&]:border-t [&+&]:border-line",
                          d.id === destacada ? "bg-hover" : undefined,
                        )}
                      >
                        <CategoriaIcon codigo={d.categoria.codigo} />
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <span className="text-[15.5px] font-bold text-ink">{d.categoria.nome}</span>
                          <span className="text-[13.5px] text-ink-3 tabular-nums">
                            Demanda {d.id}
                            {espera === undefined ? null : (
                              <>
                                {" · "}
                                <span className={alerta ? "font-bold text-warn" : undefined}>{espera}</span>
                              </>
                            )}
                          </span>
                        </div>
                        <div className="flex flex-col items-end gap-0.5">
                          <b className="text-[18px] leading-none font-extrabold text-ink tabular-nums">{d.relatos}</b>
                          <span className="text-[12px] text-ink-3">{d.relatos === 1 ? "relato" : "relatos"}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => void copiar(d.id)}
                          aria-label={`Copiar o número da demanda ${d.id}`}
                          title="Copiar número"
                          className={cn(
                            "flex size-10 cursor-pointer items-center justify-center rounded-10 hover:bg-soft",
                            copiada ? "text-brand" : "text-ink-2 hover:text-ink",
                          )}
                        >
                          <Icon name={copiada ? "check" : "copy"} size={16} />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </section>
        </aside>
      </div>
    </>
  );
}
