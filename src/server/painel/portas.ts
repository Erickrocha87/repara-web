import type { Resultado } from "@/server/api/falhas";

import type {
  AlterarSituacao,
  AutorizarServidor,
  CandidataUniao,
  Categoria,
  Contadores,
  CorrigirCategoria,
  DecisaoRevisao,
  DemandaDetalhe,
  FiltroFila,
  FotoBytes,
  Gestor,
  InicioLogin,
  ItemRevisao,
  MapaDemandas,
  PaginaFila,
  PaginaOcorrencias,
  PaginaRevisoes,
  PaginacaoOcorrencias,
  PaginacaoRevisoes,
  PedidoEntrada,
  PedidoEntradaSenha,
  ResultadoCategoria,
  ResultadoRevisao,
  SepararOcorrencia,
  SessaoGestor,
  Servidor,
  ServidorAutorizado,
  TokenSessao,
  UnirDemandas,
} from "./dominio";

/** Ports of the panel (spec ADR-W3). Implementations: `demo`, and HTTP (`painel-http.ts`). */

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
   * Signs in with e-mail and password. Same session as `entrar`; `credenciaisInvalidas` is the
   * single answer for every refusal (the backend never says which part was wrong).
   */
  entrarComSenha(pedido: PedidoEntradaSenha, ipCliente?: string): Promise<Resultado<SessaoGestor>>;
  /**
   * Revokes the session. A `naoAutenticado` answer (already revoked) counts as
   * success. Callers must not block on a failure (AC-9, AC-20).
   */
  encerrar(token: TokenSessao): Promise<Resultado<void>>;
  /** The manager behind a token, or `naoAutenticado`. */
  gestorAtual(token: TokenSessao): Promise<Resultado<Gestor>>;
}

/**
 * Staff allowlist administration (PW5, backend `GestorAdminResource`). Needs the
 * authority `ADMINISTRADOR`: the backend refuses anyone else with `403`, but callers
 * check the role first (the DAL gives them the gestor). Bound to one session token.
 */
export interface AdministracaoServidores {
  /** Newest first, no pagination. */
  listar(): Promise<Resultado<readonly Servidor[]>>;
  /**
   * Authorizes an e-mail: a new row, or reactivates a deactivated one. `conflito` is an
   * e-mail that is already active (any role).
   */
  autorizar(pedido: AutorizarServidor): Promise<Resultado<ServidorAutorizado>>;
  /**
   * Deactivates and revokes the member's sessions. Already deactivated is success.
   * `conflito`: the caller's own row or the last active administrator.
   */
  desativar(id: number): Promise<Resultado<void>>;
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
  /**
   * Every open demanda (`ABERTA`, `EM_ANDAMENTO`) with its snapped position, in queue order, for the
   * map. Filtering by category and status is done by the screen.
   */
  mapa(): Promise<Resultado<MapaDemandas>>;
  /** Sanitized photo bytes (T9 proxies them). */
  foto(imagemId: string): Promise<Resultado<FotoBytes>>;

  alterarSituacao(pedido: AlterarSituacao): Promise<Resultado<DemandaDetalhe>>;
  /**
   * Demandas that can be absorbed into `demandaId` (`docs/API_CONTRACT.md`, "Reads"): same
   * category, open, not merged, at most 20, nearest first, each with its `versao`. Needs the
   * authority `ADMINISTRADOR`. `naoEncontrado`: unknown or merged demanda; a closed one still
   * lists.
   */
  candidatasUniao(
    demandaId: number,
    q?: string,
  ): Promise<Resultado<readonly CandidataUniao[]>>;
  /**
   * Merges `origemId` into `demandaId`, which survives and is returned (`docs/API_CONTRACT.md`,
   * "Mutations" and "Union effects"). Needs the authority `ADMINISTRADOR`. IRREVERSIBLE: no
   * route undoes it. `requisicaoInvalida` naming `origemId`: itself or another category.
   * `naoEncontrado`: either demanda unknown or merged (so a repeated union too). `conflito` with
   * `causa` `demandaEncerrada`: either is closed; without `causa`: stale `versao` or
   * `versaoOrigem`.
   */
  unir(pedido: UnirDemandas): Promise<Resultado<DemandaDetalhe>>;
  /**
   * Moves the occurrence to a new demanda (`docs/API_CONTRACT.md`, "Mutations" and "Split and
   * category effects"). `naoEncontrado`: unknown occurrence or one without a demanda. `conflito`
   * without `causa`: the occurrence is not in `demandaId`, the demanda was merged or `versao` is
   * stale; `causa` `demandaEncerrada` or `ocorrenciaUnica` otherwise. The old demanda's new
   * `versao` is not returned.
   */
  separar(pedido: SepararOcorrencia): Promise<Resultado<{ demandaNovaId: number }>>;
  /**
   * Corrects the category of the occurrence (same sections of the contract). Failures as in
   * `separar` (there is no `ocorrenciaUnica`); `requisicaoInvalida` naming `categoriaId` is an
   * unknown or unchanged category.
   */
  corrigirCategoria(pedido: CorrigirCategoria): Promise<Resultado<ResultadoCategoria>>;

  /** Oldest first (A13). Offset limited to `MAX_DESLOCAMENTO_REVISOES`. */
  revisoes(paginacao: PaginacaoRevisoes): Promise<Resultado<PaginaRevisoes>>;
  revisao(ocorrenciaId: number): Promise<Resultado<ItemRevisao>>;
  /** `conflito`: already decided or another round. */
  decidirRevisao(decisao: DecisaoRevisao): Promise<Resultado<ResultadoRevisao>>;
}

/** What the rest of the app depends on. */
export interface Painel {
  readonly modo: "api" | "demo";
  readonly autenticacao: AutenticacaoGestor;
  /** Repository bound to a session token. */
  repositorioPara(token: TokenSessao): PainelRepositorio;
  /** Staff administration bound to a session token (PW5). */
  administracaoPara(token: TokenSessao): AdministracaoServidores;
}
