import "server-only";

import { falhou, ok } from "@/server/api/falhas";
import type {
  AutorizarServidor,
  LinkGerado,
  PapelAutorizavel,
  Servidor,
  TokenSessao,
} from "@/server/painel/dominio";
import { PAPEIS_AUTORIZAVEIS } from "@/server/painel/dominio";
import type { AdministracaoServidores } from "@/server/painel/portas";

/**
 * In-memory demo of the staff administration port (PW5, invitations V18). Isolated like the rest
 * of the demo: only `painel-demo.ts` imports it, and only `repositorio.ts` imports that. It mirrors
 * the backend rules the screen depends on (`conflito` for an e-mail already accepted and active,
 * for the caller's own row and for links in the wrong state; a deactivated or pending row invited
 * again; unknown id is `naoEncontrado`) so the page can be exercised without the backend. It never
 * sends an e-mail: every link comes back to copy, with a fake token. Every demo
 * session is the demo administrator (row `ID_GESTOR_DEMO`). Not persistent.
 */

export const ID_GESTOR_DEMO = 1;

/** Same rule as the backend `EmailGestor` (the screen validates it first; this is a backstop). */
const EMAIL_VALIDO = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+$/;
const MAX_EMAIL = 160;

export type OpcoesServidoresDemo = {
  agora: () => Date;
  sessaoValida: (token: TokenSessao) => boolean;
  papel: PapelAutorizavel;
  nomeGestor: string;
};

export function criarAdministracaoDemo(
  opcoes: OpcoesServidoresDemo,
): (token: TokenSessao) => AdministracaoServidores {
  const hoje = opcoes.agora().toISOString();
  const servidores = new Map<number, Servidor>();
  let proximoId = 5;

  const semear = (servidor: Servidor): void => {
    servidores.set(servidor.id, servidor);
  };
  semear({
    id: ID_GESTOR_DEMO,
    nome: opcoes.nomeGestor,
    email: "gestora.ficticia@exemplo.test",
    papel: opcoes.papel,
    ativo: true,
    vinculado: true,
    eu: true,
    criadoEm: "2026-10-01T12:00:00Z",
    ultimoLoginEm: hoje,
  });
  semear({
    id: 2,
    nome: "Servidor Fictício",
    email: "servidor.ficticio@exemplo.test",
    papel: "SERVIDOR_PUBLICO",
    ativo: true,
    vinculado: true,
    eu: false,
    criadoEm: "2026-10-15T12:00:00Z",
    ultimoLoginEm: "2026-11-20T09:30:00Z",
  });
  semear({
    id: 3,
    nome: "novo.servidor",
    email: "novo.servidor@exemplo.test",
    papel: "SERVIDOR_PUBLICO",
    ativo: true,
    vinculado: false,
    eu: false,
    criadoEm: "2026-11-22T15:00:00Z",
    convite: {
      expiraEm: new Date(opcoes.agora().getTime() + 20 * 60 * 60 * 1000).toISOString(),
      valido: true,
    },
  });
  semear({
    id: 4,
    nome: "Antiga Servidora",
    email: "antiga.servidora@exemplo.test",
    papel: "SERVIDOR_PUBLICO",
    ativo: false,
    vinculado: true,
    eu: false,
    criadoEm: "2026-09-01T12:00:00Z",
    ultimoLoginEm: "2026-10-30T18:00:00Z",
  });

  const DIA_MS = 24 * 60 * 60 * 1000;
  // A link the demo "sends": never a real token, never an e-mail (the demo sends none).
  const linkDemo = (): string => `/convite#${"demo".padEnd(43, "0")}`;
  const expira = (): string => new Date(opcoes.agora().getTime() + DIA_MS).toISOString();
  const gerado = (servidor: Servidor, comExpiracao: string): LinkGerado => ({
    servidor: { ...servidor },
    emailEnviado: false,
    link: linkDemo(),
    expiraEm: comExpiracao,
  });

  return (token) => ({
    async listar() {
      if (!opcoes.sessaoValida(token)) return falhou({ tipo: "naoAutenticado" });
      // Newest first, like the backend; ties by id.
      const itens = [...servidores.values()]
        .sort((a, b) => Date.parse(b.criadoEm) - Date.parse(a.criadoEm) || b.id - a.id)
        .map((s) => ({ ...s }));
      return ok(itens);
    },

    async convidar(pedido: AutorizarServidor) {
      if (!opcoes.sessaoValida(token)) return falhou({ tipo: "naoAutenticado" });
      if (
        pedido.email.length > MAX_EMAIL ||
        !EMAIL_VALIDO.test(pedido.email) ||
        !PAPEIS_AUTORIZAVEIS.includes(pedido.papel)
      ) {
        return falhou({ tipo: "requisicaoInvalida", campos: ["email"] });
      }
      const email = pedido.email.toLowerCase();
      const existente = [...servidores.values()].find((s) => s.email === email);
      if (existente?.ativo === true && existente.vinculado) return falhou({ tipo: "conflito" });
      const expiraEm = expira();
      if (existente !== undefined) {
        // Pending or deactivated: pending again, with a new link (the Google link is cleared).
        const pendente: Servidor = {
          id: existente.id,
          nome: existente.nome,
          email: existente.email,
          papel: pedido.papel,
          ativo: true,
          vinculado: false,
          eu: existente.eu,
          criadoEm: existente.criadoEm,
          ...(existente.ultimoLoginEm === undefined
            ? {}
            : { ultimoLoginEm: existente.ultimoLoginEm }),
          convite: { expiraEm, valido: true },
        };
        servidores.set(existente.id, pendente);
        return ok({ ...gerado(pendente, expiraEm), novo: false });
      }
      const novo: Servidor = {
        id: proximoId++,
        // Until a Google login the name is the local part of the e-mail.
        nome: email.slice(0, email.indexOf("@")),
        email,
        papel: pedido.papel,
        ativo: true,
        vinculado: false,
        eu: false,
        criadoEm: opcoes.agora().toISOString(),
        convite: { expiraEm, valido: true },
      };
      servidores.set(novo.id, novo);
      return ok({ ...gerado(novo, expiraEm), novo: true });
    },

    async reenviarConvite(id) {
      if (!opcoes.sessaoValida(token)) return falhou({ tipo: "naoAutenticado" });
      const alvo = servidores.get(id);
      if (alvo === undefined) return falhou({ tipo: "naoEncontrado" });
      if (!alvo.ativo || alvo.vinculado) return falhou({ tipo: "conflito" });
      const expiraEm = expira();
      const pendente: Servidor = { ...alvo, convite: { expiraEm, valido: true } };
      servidores.set(id, pendente);
      return ok(gerado(pendente, expiraEm));
    },

    async cancelarConvite(id) {
      if (!opcoes.sessaoValida(token)) return falhou({ tipo: "naoAutenticado" });
      const alvo = servidores.get(id);
      if (alvo === undefined) return falhou({ tipo: "naoEncontrado" });
      if (!alvo.ativo || alvo.vinculado) return falhou({ tipo: "conflito" });
      servidores.set(id, { ...alvo, convite: { valido: false } });
      return ok(undefined);
    },

    async gerarRedefinicao(id) {
      if (!opcoes.sessaoValida(token)) return falhou({ tipo: "naoAutenticado" });
      const alvo = servidores.get(id);
      if (alvo === undefined) return falhou({ tipo: "naoEncontrado" });
      if (id === ID_GESTOR_DEMO || !alvo.ativo || !alvo.vinculado) return falhou({ tipo: "conflito" });
      return ok(gerado(alvo, expira()));
    },

    async desativar(id) {
      if (!opcoes.sessaoValida(token)) return falhou({ tipo: "naoAutenticado" });
      const alvo = servidores.get(id);
      if (alvo === undefined) return falhou({ tipo: "naoEncontrado" });
      // Already deactivated: success, nothing changes (backend contract).
      if (!alvo.ativo) return ok(undefined);
      // The caller's own row. (The backend also refuses the last active administrator; in the
      // demo the only caller is this administrator, so that rule can never apply to another row.)
      if (id === ID_GESTOR_DEMO) return falhou({ tipo: "conflito" });
      // Deactivation also cancels the open links.
      const desativado: Servidor = { ...alvo, ativo: false };
      delete desativado.convite;
      servidores.set(id, desativado);
      return ok(undefined);
    },
  });
}
