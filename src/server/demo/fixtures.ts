import type {
  Categoria,
  OrigemOcorrencia,
  StatusDemanda,
} from "@/server/painel/dominio";

/**
 * DEMO DATA. Everything here is fictional and must never be shown as real
 * (spec AC-2). Names, addresses, protocols and tracking codes are obviously
 * fake; the whole module is reachable only from the demo mode.
 */

export const NOME_GESTOR_DEMO = "Servidor Demo (fictício)";

/**
 * Small opaque RGB PNG (64x40, grey with a "DEMO" mark) used for every demo
 * photo, so a demo photo is never mistaken for a real one.
 */
export const FOTO_DEMO_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAEAAAAAoCAIAAADBrGu+AAAAfklEQVR42u3XMQrAIAyFYederJujg9frnQriZbqWloRHBzXlhwyiIeYDBU25ltCRci1nb0EDAAAAAAAAAABgAODYt0f4q/ecd741b9UHYG/mt2i1pSBFBgAZoI8BfAX4VxzAGkdIrwAAwIoA3kLzAPwHAAAAAAAAAAA/BoSOC24smhPsm/frAAAAAElFTkSuQmCC";

export const CATEGORIAS_DEMO: readonly Categoria[] = [
  { id: 1, codigo: "BURACO", nome: "Buraco na via" },
  { id: 2, codigo: "ESGOTO", nome: "Esgoto" },
  { id: 3, codigo: "POSTE_CAIDO", nome: "Poste caído" },
  { id: 4, codigo: "DEJETO", nome: "Dejeto" },
];

export type DemandaSemente = {
  id: number;
  categoriaId: number;
  status: StatusDemanda;
  diasAtras: number;
  /** Days ago the demanda was closed; only for terminal statuses. */
  encerradaHaDias?: number;
  numeroProtocolo?: string;
  endereco?: string;
  bairro?: string;
  raioMetros: number;
};

export type OcorrenciaSemente = {
  id: number;
  /** `null` while the occurrence waits for review. */
  demandaId: number | null;
  categoriaId: number;
  /** Hours ago. */
  horasAtras: number;
  descricao: string;
  precisaoGps?: number;
  distanciaMetros: number;
  identificada: boolean;
  origem: OrigemOcorrencia;
  revisadaPor?: string;
  fotos: number;
  codigoRastreio: string;
  endereco?: string;
};

export type CandidataSemente = {
  demandaId: number;
  scoreLocalizacao?: number;
  scoreImagem?: number;
  scoreDescricao?: number;
  scoreFinal: number;
  distanciaMetros: number;
  raioMetros: number;
};

export type SementeDemo = {
  demandas: DemandaSemente[];
  ocorrencias: OcorrenciaSemente[];
  /** Candidates per occurrence in review. */
  candidatas: Record<number, CandidataSemente[]>;
};

function dias(n: number): number {
  return n * 24;
}

function oc(
  id: number,
  demandaId: number | null,
  categoriaId: number,
  horasAtras: number,
  extra: Partial<OcorrenciaSemente> = {},
): OcorrenciaSemente {
  return {
    id,
    demandaId,
    categoriaId,
    horasAtras,
    descricao: `[DEMO] Relato fictício número ${id}. Texto de exemplo, sem dados reais.`,
    distanciaMetros: 10 + id,
    identificada: id % 2 === 0,
    origem: "AUTOMATICA",
    fotos: 1 + (id % 3),
    codigoRastreio: `FAKE${String(id).padStart(4, "0")}`,
    ...extra,
  };
}

/** Fresh, mutable copy per call so every demo instance starts from the same state. */
export function criarSementeDemo(): SementeDemo {
  return {
    demandas: [
      { id: 1, categoriaId: 1, status: "ABERTA", diasAtras: 41, endereco: "Rua Fictícia, 100 (demo)", bairro: "Bairro Demo Norte", raioMetros: 50 },
      { id: 2, categoriaId: 2, status: "ABERTA", diasAtras: 34, endereco: "Avenida Inventada, 200 (demo)", bairro: "Bairro Demo Sul", raioMetros: 80 },
      { id: 3, categoriaId: 3, status: "EM_ANDAMENTO", diasAtras: 12, numeroProtocolo: "DEMO-0003", endereco: "Travessa Imaginária, 30 (demo)", bairro: "Bairro Demo Norte", raioMetros: 30 },
      { id: 4, categoriaId: 1, status: "ABERTA", diasAtras: 3, endereco: "Rua Fictícia, 140 (demo)", bairro: "Bairro Demo Norte", raioMetros: 50 },
      { id: 5, categoriaId: 4, status: "RESOLVIDA", diasAtras: 20, encerradaHaDias: 5, numeroProtocolo: "DEMO-0005", endereco: "Praça de Mentira, s/n (demo)", bairro: "Bairro Demo Centro", raioMetros: 40 },
      { id: 6, categoriaId: 1, status: "REJEITADA", diasAtras: 15, encerradaHaDias: 9, endereco: "Rua Fictícia, 900 (demo)", bairro: "Bairro Demo Sul", raioMetros: 50 },
      { id: 7, categoriaId: 1, status: "ABERTA", diasAtras: 1, raioMetros: 50 },
    ],
    ocorrencias: [
      oc(11, 1, 1, dias(41), { precisaoGps: 8 }),
      oc(12, 1, 1, dias(30), { origem: "REVISAO", revisadaPor: NOME_GESTOR_DEMO }),
      oc(13, 1, 1, dias(2)),
      oc(21, 2, 2, dias(34), { precisaoGps: 12 }),
      oc(22, 2, 2, dias(10)),
      oc(31, 3, 3, dias(12)),
      oc(41, 4, 1, dias(3)),
      oc(51, 5, 4, dias(20)),
      oc(61, 6, 1, dias(15)),
      oc(71, 7, 1, dias(1)),
      oc(101, null, 1, 5, { endereco: "Rua Fictícia, 120 (demo)", precisaoGps: 15 }),
      oc(102, null, 2, 3, { endereco: "Avenida Inventada, 999 (demo)" }),
    ],
    candidatas: {
      101: [
        // Another category than the occurrence's: never offered (A-10).
        { demandaId: 3, scoreLocalizacao: 0.95, scoreFinal: 0.9, distanciaMetros: 12, raioMetros: 30 },
        { demandaId: 4, scoreLocalizacao: 0.91, scoreImagem: 0.52, scoreFinal: 0.71, distanciaMetros: 22, raioMetros: 50 },
        { demandaId: 1, scoreLocalizacao: 0.74, scoreImagem: 0.61, scoreDescricao: 0.4, scoreFinal: 0.63, distanciaMetros: 31, raioMetros: 50 },
      ],
      102: [],
    },
  };
}
