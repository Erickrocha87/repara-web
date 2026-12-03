import { FotoGrade } from "@/features/demanda/FotoGrade";
import { formatarCodigoRastreio } from "@/lib/format/codigo";
import { formatarDataHora } from "@/lib/format/datas";
import type { OcorrenciaEmRevisao } from "@/server/painel/dominio";
import { CategoriaIcon } from "@/ui/CategoriaBadge";
import { Icon } from "@/ui/Icon";

/**
 * "Nova ocorrência" column of the review (spec AC-25): tracking code (`RPR-XXXX-XXXX`),
 * category, address, photos, description, author ("Relato anônimo" or "Relato com conta", never
 * the identity: A3, Q6), date and "GPS ±N m". The description is free text from a citizen and
 * is rendered as text only (React escapes it). A code that is not canonical is not shown.
 */
export function NovaOcorrencia({ ocorrencia }: { ocorrencia: OcorrenciaEmRevisao }) {
  const codigo = formatarCodigoRastreio(ocorrencia.codigoRastreio);
  const data = formatarDataHora(ocorrencia.criadoEm);
  return (
    <section
      aria-label="Nova ocorrência"
      className="flex flex-col gap-3.5 rounded-14 bg-white p-5 shadow-[inset_0_0_0_1px_var(--color-line)]"
    >
      <header className="flex items-center justify-between gap-3">
        <h2 className="text-[16px] font-bold tracking-[-0.01em] text-ink">Nova ocorrência</h2>
        <span className="text-[13.5px] text-ink-3 tabular-nums">{codigo ?? "Código indisponível"}</span>
      </header>

      <div className="flex items-center gap-2.5">
        <CategoriaIcon codigo={ocorrencia.categoria.codigo} size={34} />
        <div className="flex flex-col">
          <span className="font-bold text-ink">{ocorrencia.categoria.nome}</span>
          <span className="text-[13.5px] text-ink-3">
            {ocorrencia.endereco ? ocorrencia.endereco : "Endereço indisponível"}
          </span>
        </div>
      </div>

      {ocorrencia.imagens.length > 0 ? (
        <FotoGrade fotos={ocorrencia.imagens} data={data ?? "data indisponível"} variante="grade" />
      ) : null}

      <p className="whitespace-pre-line break-words text-[15px] leading-normal text-ink">{ocorrencia.descricao}</p>

      <p className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13.5px] text-ink-2">
        <span className="inline-flex items-center gap-1.5">
          <Icon name={ocorrencia.identificada ? "user" : "anon"} size={16} />
          {ocorrencia.identificada ? "Relato com conta" : "Relato anônimo"}
        </span>
        {data === undefined ? (
          <span>Data indisponível</span>
        ) : (
          <time dateTime={ocorrencia.criadoEm}>{data}</time>
        )}
        {ocorrencia.precisaoGps === undefined ? null : (
          <span className="inline-flex items-center gap-1.5">
            <Icon name="locate" size={16} />
            GPS ±{Math.round(ocorrencia.precisaoGps)} m
          </span>
        )}
      </p>
    </section>
  );
}
