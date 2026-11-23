import type { Resultado } from "@/server/api/falhas";

import type {
  AlterarSituacao,
  CandidataUniao,
  Categoria,
  Contadores,
  CredenciaisGestor,
  DecisaoRevisao,
  DemandaDetalhe,
  FiltroFila,
  FotoBytes,
  Gestor,
  ItemRevisao,
  PaginaFila,
  PaginaOcorrencias,
  PaginacaoOcorrencias,
  SessaoGestor,
  TokenSessao,
  UnirDemandas,
} from "./dominio";

/** Ports of the panel (spec ADR-W3). Implementations: `demo` now, HTTP in T15. */

export interface AutenticacaoGestor {
  entrar(credenciais: CredenciaisGestor): Promise<Resultado<SessaoGestor>>;
  /** Revokes the session. Callers must not block on a failure (AC-9). */
  encerrar(token: TokenSessao): Promise<Resultado<void>>;
  /** The manager behind a token, or `naoAutenticado`. */
  gestorAtual(token: TokenSessao): Promise<Resultado<Gestor>>;
}

/** Every operation runs for one session token and needs the backend to accept it. */
export interface PainelRepositorio {
  /** Whether the neighborhood filter and column are backed by data (B9). */
  readonly suportaBairro: boolean;

  contadores(): Promise<Resultado<Contadores>>;
  categorias(): Promise<Resultado<readonly Categoria[]>>;

  fila(filtro: FiltroFila): Promise<Resultado<PaginaFila>>;
  /** `codigo` is the canonical tracking code. Returns the demanda id. */
  demandaPorCodigo(codigo: string): Promise<Resultado<{ id: number }>>;
  demanda(id: number): Promise<Resultado<DemandaDetalhe>>;
  ocorrencias(
    demandaId: number,
    paginacao: PaginacaoOcorrencias,
  ): Promise<Resultado<PaginaOcorrencias>>;
  /** Sanitized photo bytes (T9 proxies them). */
  foto(imagemId: string): Promise<Resultado<FotoBytes>>;

  alterarSituacao(pedido: AlterarSituacao): Promise<Resultado<DemandaDetalhe>>;
  candidatasUniao(
    demandaId: number,
    q?: string,
  ): Promise<Resultado<readonly CandidataUniao[]>>;
  unir(pedido: UnirDemandas): Promise<Resultado<void>>;
  /** Moves the occurrence to a new demanda. */
  separar(ocorrenciaId: number): Promise<Resultado<{ demandaNovaId: number }>>;
  corrigirCategoria(
    ocorrenciaId: number,
    categoriaId: number,
  ): Promise<Resultado<void>>;

  /** Oldest first (A13). */
  revisoes(): Promise<Resultado<readonly ItemRevisao[]>>;
  revisao(ocorrenciaId: number): Promise<Resultado<ItemRevisao>>;
  /** Returns the demanda the occurrence ended up in. */
  decidirRevisao(decisao: DecisaoRevisao): Promise<Resultado<{ demandaId: number }>>;
}

/** What the rest of the app depends on. */
export interface Painel {
  readonly modo: "api" | "demo";
  /**
   * Fictional credentials, present ONLY in demo mode. The login screen (T6)
   * reads them from here to show a hint, so it never imports `@/server/demo`
   * (ESLint, AC-2). `undefined` in `api` mode.
   */
  readonly credenciaisDemo?: CredenciaisGestor;
  readonly autenticacao: AutenticacaoGestor;
  /** Repository bound to a session token. */
  repositorioPara(token: TokenSessao): PainelRepositorio;
}
