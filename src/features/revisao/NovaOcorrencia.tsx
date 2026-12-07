import { formatarCodigoRastreio } from "@/lib/format/codigo";
import { formatarDataHora } from "@/lib/format/datas";
import type { OcorrenciaEmRevisao } from "@/server/painel/dominio";
import { CategoriaIcon } from "@/ui/CategoriaBadge";
import { cn } from "@/ui/cn";
import { Icon } from "@/ui/Icon";

import { Celula, COLUNA_DA_COMPARACAO, FUNDO_PROBLEMA } from "./Celula";
import { FotosDaRevisao } from "./FotosDaRevisao";

/**
 * "Nova ocorrência" column of the review (spec AC-25): tracking code (`RPR-XXXX-XXXX`),
 * category, address, photos, description, author ("Relato anônimo" or "Relato com conta", never
 * the identity: A3, Q6), date and "GPS ±N m". The description is free text from a citizen and
 * is rendered as text only (React escapes it). A code that is not canonical is not shown.
 *
 * `comparacao`: one column of the side-by-side table (rows Problema, Local, Fotos,
 * Descrição, Contexto); otherwise a standalone panel (the review without candidates).
 */
export function NovaOcorrencia({
  ocorrencia,
  comparacao = false,
}: {
  ocorrencia: OcorrenciaEmRevisao;
  comparacao?: boolean;
}) {
  const codigo = formatarCodigoRastreio(ocorrencia.codigoRastreio);
  const data = formatarDataHora(ocorrencia.criadoEm);
  const endereco = ocorrencia.endereco ? ocorrencia.endereco : "Endereço indisponível";
  const fotos =
    ocorrencia.imagens.length > 0 ? (
      <FotosDaRevisao lado="nova" fotos={ocorrencia.imagens} data={data ?? "data indisponível"} />
    ) : null;
  const gps =
    ocorrencia.precisaoGps === undefined ? null : `GPS ±${Math.round(ocorrencia.precisaoGps)} m`;
  const autor = (
    <span className="inline-flex items-center gap-1.5">
      <Icon name={ocorrencia.identificada ? "user" : "anon"} size={16} />
      {ocorrencia.identificada ? "Relato com conta" : "Relato anônimo"}
    </span>
  );
  const quando =
    data === undefined ? <span>Data indisponível</span> : <time dateTime={ocorrencia.criadoEm}>{data}</time>;
  const titulo = (
    <>
      <h2 className="text-[17px] font-extrabold tracking-[-0.01em] text-ink">Nova ocorrência</h2>
      <span className="text-[14px] text-ink-3 tabular-nums">{codigo ?? "Código indisponível"}</span>
    </>
  );

  if (comparacao) {
    return (
      <section aria-label="Nova ocorrência" className={cn(COLUNA_DA_COMPARACAO, "order-3 lg:col-start-2")}>
        <Celula rotulo="" primeira className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          {titulo}
        </Celula>
        <Celula rotulo="Problema" className={cn("flex items-center gap-2.5", FUNDO_PROBLEMA)}>
          <CategoriaIcon codigo={ocorrencia.categoria.codigo} size={30} />
          <b className="text-ink">{ocorrencia.categoria.nome}</b>
        </Celula>
        <Celula rotulo="Local" className="flex flex-col gap-0.5">
          {ocorrencia.endereco ? (
            <b className="font-semibold text-ink">{ocorrencia.endereco}</b>
          ) : (
            <span className="text-ink-3">{endereco}</span>
          )}
          {ocorrencia.bairro ? <span className="text-[14px] text-ink-3">{ocorrencia.bairro}</span> : null}
          {gps === null ? null : <span className="text-[14px] text-ink-3">{gps}</span>}
        </Celula>
        <Celula rotulo="Fotos">{fotos}</Celula>
        <Celula rotulo="Descrição">
          <p className="break-words whitespace-pre-line text-[16px] leading-[1.55] text-ink">{ocorrencia.descricao}</p>
        </Celula>
        <Celula
          rotulo="Contexto"
          className="flex flex-wrap items-center gap-x-[18px] gap-y-2 text-[14.5px] text-ink-2"
        >
          {autor}
          {quando}
        </Celula>
      </section>
    );
  }

  return (
    <section
      aria-label="Nova ocorrência"
      className="order-3 flex min-w-0 flex-col gap-3.5 rounded-14 bg-white p-5 lg:col-start-1 lg:row-start-1 shadow-[inset_0_0_0_1px_var(--color-line)]"
    >
      <header className="flex flex-wrap items-center gap-x-2.5 gap-y-1">{titulo}</header>

      <div className="flex items-center gap-2.5">
        <CategoriaIcon codigo={ocorrencia.categoria.codigo} size={34} />
        <div className="flex flex-col">
          <span className="font-bold text-ink">{ocorrencia.categoria.nome}</span>
          <span className="text-[14px] text-ink-3">{endereco}</span>
        </div>
      </div>

      {fotos}

      <p className="break-words whitespace-pre-line text-[16px] leading-[1.55] text-ink">{ocorrencia.descricao}</p>

      <p className="flex flex-wrap items-center gap-x-[18px] gap-y-1.5 text-[14.5px] text-ink-2">
        {autor}
        {quando}
        {gps === null ? null : (
          <span className="inline-flex items-center gap-1.5">
            <Icon name="locate" size={16} />
            {gps}
          </span>
        )}
      </p>
    </section>
  );
}
