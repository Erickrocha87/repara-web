import type { Resultado } from "@/server/api/falhas";

import type {
  AlterarSituacao,
  CandidataUniao,
  Categoria,
  Contadores,
  DecisaoRevisao,
  DemandaDetalhe,
  FiltroFila,
  FotoBytes,
  Gestor,
  InicioLogin,
  ItemRevisao,
  PaginaFila,
  PaginaOcorrencias,
  PaginacaoOcorrencias,
  PedidoEntrada,
  SessaoGestor,
  TokenSessao,
  UnirDemandas,
} from "./dominio";

/** Ports of the panel (spec ADR-W3). Implementations: `demo` now, HTTP in T15. */

export interface AutenticacaoGestor {
  /**
   * Starts a Google sign-in: asks for a nonce bound to a fresh secret `vinculo`.
   * `ipCliente` (from `ipDoCliente`) keys the backend's per-IP limits; it may be absent.
   */
  iniciar(ipCliente?: string): Promise<Resultado<InicioLogin>>;
  /**
   * Turns the Google ID token (and the `vinculo` of its nonce) into a session.
   * `gestorNaoAutorizado` means a valid Google account outside the allowlist.
   */
  entrar(pedido: PedidoEntrada, ipCliente?: string): Promise<Resultado<SessaoGestor>>;
  /**
   * Revokes the session. A `naoAutenticado` answer (already revoked) counts as
   * success. Callers must not block on a failure (AC-9, AC-20).
   */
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
  readonly autenticacao: AutenticacaoGestor;
  /** Repository bound to a session token. */
  repositorioPara(token: TokenSessao): PainelRepositorio;
}
