import type { Resultado } from "@/server/api/falhas";

import type {
  AlterarSituacao,
  AutorizarServidor,
  CandidataUniao,
  Categoria,
  ConsultaConvite,
  Contadores,
  CorrigirCategoria,
  DecisaoRevisao,
  DemandaDetalhe,
  FiltroFila,
  FotoBytes,
  Gestor,
  ItemRevisao,
  LinkGerado,
  MapaDemandas,
  PaginaFila,
  PaginaOcorrencias,
  PaginaRevisoes,
  PaginacaoOcorrencias,
  PaginacaoRevisoes,
  PedidoAceiteConvite,
  PedidoConvite,
  PedidoEntradaSenha,
  PerfilDoGestor,
  ResultadoCategoria,
  ResultadoRevisao,
  SepararOcorrencia,
  SessaoGestor,
  Servidor,
  ServidorConvidado,
  TokenSessao,
  UnirDemandas,
} from "./dominio";

/** Ports of the panel (spec ADR-W3). Implementations: `demo`, and HTTP (`painel-http.ts`). */

export interface AutenticacaoGestor {
  /**
   * Signs in with e-mail and password (the only staff sign-in of the panel, ADR-021).
   * `credenciaisInvalidas` is the single answer for every refusal (the backend never says which
   * part was wrong). `ipCliente` (from `ipDoCliente`) keys the backend's per-IP limits.
   */
  entrarComSenha(pedido: PedidoEntradaSenha, ipCliente?: string): Promise<Resultado<SessaoGestor>>;
  /**
   * What a staff link (invitation or new password) shows. `conviteInvalido` is the single answer
   * for every link that cannot be used.
   */
  consultarConvite(pedido: PedidoConvite, ipCliente?: string): Promise<Resultado<ConsultaConvite>>;
  /** Uses the link: creates the password and opens a session, the same as a sign-in. */
  aceitarConvite(pedido: PedidoAceiteConvite, ipCliente?: string): Promise<Resultado<SessaoGestor>>;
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
   * Invites an e-mail: a new pending row, or a pending or deactivated one again (a new link; the
   * old one stops working). `conflito`: the e-mail already accepted an invitation and is active.
   */
  convidar(pedido: AutorizarServidor): Promise<Resultado<ServidorConvidado>>;
  /** A new invitation link for a pending row. `conflito`: the row is not pending. */
  reenviarConvite(id: number): Promise<Resultado<LinkGerado>>;
  /** Cancels the open invitation of a pending row. `conflito`: the row is not pending. */
  cancelarConvite(id: number): Promise<Resultado<void>>;
  /**
   * A new-password link for an active row that accepted (not the caller's own). The current
   * password and sessions end at once. `conflito`: own row, or a row not active and accepted.
   */
  gerarRedefinicao(id: number): Promise<Resultado<LinkGerado>>;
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

/**
 * The signed-in manager's own profile ("Meu perfil", backend V19), bound to one session token:
 * the backend takes the row from the token, so nobody edits another person's profile.
 */
export interface PerfilGestor {
  perfil(): Promise<Resultado<PerfilDoGestor>>;
  /** `requisicaoInvalida` (field `nome`) for a name the backend refuses. */
  atualizarNome(nome: string): Promise<Resultado<PerfilDoGestor>>;
  /** JPEG or PNG up to 4 MB (Vercel's body cap; the backend takes 5); stored cropped to a square. */
  trocarFoto(foto: Blob): Promise<Resultado<PerfilDoGestor>>;
  removerFoto(): Promise<Resultado<PerfilDoGestor>>;
  /** The photo bytes (JPEG); `naoEncontrado` without a photo. */
  foto(): Promise<Resultado<FotoBytes>>;
}

/** What the rest of the app depends on. */
export interface Painel {
  readonly modo: "api" | "demo";
  readonly autenticacao: AutenticacaoGestor;
  /** Repository bound to a session token. */
  repositorioPara(token: TokenSessao): PainelRepositorio;
  /** Staff administration bound to a session token (PW5). */
  administracaoPara(token: TokenSessao): AdministracaoServidores;
  /** The caller's own profile bound to a session token (V19). */
  perfilPara(token: TokenSessao): PerfilGestor;
}
