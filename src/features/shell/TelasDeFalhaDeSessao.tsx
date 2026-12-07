import { NovaTentativa } from "./RecarregarPagina";
import { SairButton } from "./SairButton";
import { AreaDeErro, CartaoDeErro, LinkParaAFila, PaginaDeErro } from "./TelaDeErro";

/**
 * Screens for the session failures that are not a redirect (rendered by a Server Component, see
 * `sessao-ou-tela.tsx`: an `error.tsx` boundary would only receive a masked error in production).
 * App-owned pt-BR text only.
 */

export const MSG_ACESSO_NEGADO = "Esta conta não tem acesso ao painel";
export const MSG_SO_ADMINISTRADORES = "Esta área é só para administradores";
export const MSG_SESSAO_INDISPONIVEL = "Não conseguimos falar com o servidor";

/**
 * A valid session whose role has no access to the panel at all (checked by the layout): the
 * whole screen, with "Sair" as the way out.
 */
export function TelaAcessoNegado() {
  return (
    <PaginaDeErro>
      <CartaoDeErro
        tom="info"
        icone="lock"
        titulo={MSG_ACESSO_NEGADO}
        texto="Você entrou com uma conta que não é de servidor da prefeitura. Saia e entre com o e-mail em que recebeu o convite."
        acoes={<SairButton discreto />}
      />
    </PaginaDeErro>
  );
}

/** A public servant on an administrators' page: inside the panel, back to the queue. */
export function TelaSoAdministradores() {
  return (
    <AreaDeErro>
      <CartaoDeErro
        tom="info"
        icone="lock"
        titulo={MSG_SO_ADMINISTRADORES}
        texto="Sua conta é de servidor público. Se precisar deste acesso, peça a um administrador do painel."
        acoes={<LinkParaAFila texto="Voltar para a fila" />}
      />
    </AreaDeErro>
  );
}

/**
 * The session cookie is valid but the backend could not confirm it now (down or restarting, too
 * slow, a 5xx, a rate limit): signing in again would not help, so the screen keeps the session and
 * retries on its own.
 */
export function TelaSessaoIndisponivel() {
  return (
    <PaginaDeErro>
      <CartaoDeErro
        tom="atencao"
        icone="cloud"
        titulo={MSG_SESSAO_INDISPONIVEL}
        texto="Sua sessão continua guardada: você não precisa entrar de novo. Isso costuma passar em alguns segundos, e o painel tenta sozinho."
        rodape="Continua depois de alguns minutos? Avise o suporte técnico da prefeitura."
      >
        <NovaTentativa acaoExtra={<SairButton discreto />} />
      </CartaoDeErro>
    </PaginaDeErro>
  );
}
