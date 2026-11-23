# Relatório de decisões (execução autônoma, 2026-11-22)

O dono se ausentou e pediu: decidir pelo que for recomendado, sem pedir autorização, deixar commits para o fim se travarem, e entregar este relatório. Cada decisão tem motivo e como reverter.

## Limites mantidos (não cruzados mesmo em autonomia)
- Nenhuma dependência além das aprovadas (D1). `zod` (D2) e Playwright (D3) NÃO foram adicionados: a validação usa código próprio e não há E2E (T16 fica pendente).
- Nada de `git push`, deploy ou ação externa.
- T15 (adaptadores HTTP reais) não foi feito: o backend não tem as rotas (B1 a B14). Nada foi inventado como contrato.

## Decisões
| # | Decisão | Motivo | Como reverter |
|---|---|---|---|
| 1 | `vitest` fixado na major 4 | vitest 5 exige `@types/node` 22+ e o projeto usa 20; subir seria upgrade não aprovado | trocar para vitest 5 junto com `@types/node` 22+, com aprovação |
| 2 | `import "server-only"` sem o pacote `server-only` | o Next resolve internamente; evita dependência nova | instalar o pacote se o bundler reclamar |
| 3 | Harness copiado manualmente para `repara-web` (sem rodar `/harness-init`) | projeto pequeno, scout desnecessário | rodar `/harness-init refresh` |
| 4 | `Tabs` com ativação manual (Enter/Espaço) | evita navegação a cada seta quando as abas vivem em `searchParams` | trocar para ativação automática em `Tabs.tsx` |
| 5 | Demo atrás de `process.env.NODE_ENV !== "production"` e recusado em produção | AC-2 | n/a |
| 7 | O BFF NÃO limita tentativas de login; o limite fica como requisito do backend (lockout B1) | atrás de proxy o IP do cliente é UNKNOWN e um contador em memória seria enganoso (revisão de segurança, item 2) | adicionar limitador por IP+e-mail quando houver infraestrutura confiável (ex.: Redis) |
| 8 | Erros 403/indisponível da sessão tratados na `GuardaDoPainel` (não em `error.tsx`) | em produção o RSC apaga `message`/`name` do erro, então um `error.tsx` não distinguiria | criar `error.tsx` com `digest` se preferir |
| 9 | Toda page/action/route handler do painel chama o DAL (teste varre `(painel)`); o layout não é fronteira de segurança | layouts não re-renderizam na navegação (revisão de segurança, item 1) | n/a |
| 10 | Revogação no logout é best effort; selo stateless | AC-9; mitigado por TTL curto exigido do backend | adicionar denylist no BFF se o backend não revogar |
| 11 | Contadores do menu só atualizam em renderização completa do layout (carga ou refresh); o menu também aparece sem números se `contadores()` lançar | o layout não re-renderiza na navegação cliente e a spec não pede atualização ao vivo; evita refetch por clique | revalidar no sucesso de mutações (T11 a T14) ou mover os contadores para um componente por página |
| 12 | Sessão recusada pelo backend durante a renderização da fila (`naoAutenticado` em `fila()`/`categorias()`) mostra "Entrar novamente", um `<a>` para `GET /sessao/expirada` (Route Handler fora de `(painel)`), que só apaga o cookie `__Host-` e responde 303 para `/entrar?expirou=1`. Não usa `next/link` (o prefetch deslogaria sem clique) e não chama o DAL (não lê dado nem chama o backend); `connection()` o mantém em tempo de requisição sob `cacheComponents` | um Server Component não escreve cookies, então "Tentar novamente" ficaria preso num 401 para sempre | trocar por um `redirect` na página se o Next passar a permitir escrever cookie ali |
| 13 | Texto com formato de código (8 caracteres Crockford) que `demandaPorCodigo` responde `naoEncontrado` vira busca por texto (`/demandas?q=…&literal=1`) em vez de beco sem saída. Leitura literal do AC-15 ("código vai para a demanda") deixaria uma palavra como `STAMP123` sem saída; o fallback só age quando NÃO existe demanda, então nada secreto vai para a URL. Um código que existe nunca entra na URL. A página ignora qualquer `q` que normalize para código (histórico), exceto com `literal=1`, flag que só a action coloca (`aceitarCodigo` na leitura é só da action) | usabilidade sem violar "o código não fica na URL/histórico" | remover `literal`/`aceitarCodigo` de `parametros.ts` e voltar o `case "naoEncontrado"` de `actions.ts` à mensagem de erro |
| 14 | Item BAIXO documentado, não corrigido: a troca de página/aba/filtro da fila não é anunciada por leitor de tela via região ativa (o conteúdo novo vem num render do servidor; uma região `aria-live` inserida junto com ele não é anunciada de forma confiável). Hoje o foco fica no link clicado e o título "Página N de M" muda | evita código frágil sem como testar com leitor de tela real | mover o foco para o `<h1>`/tabela após a navegação ou manter uma região ativa persistente no layout |
| 15 | `GET /api/fotos/{id}` (T9): sessão (DAL) primeiro, depois id estrito `^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$` (formato real UNKNOWN, B4), allow-list `image/jpeg`/`image/png` conferida também pela assinatura dos bytes, teto de 16 MiB, limite de 10 s, `private, no-store`, `nosniff`, `inline`, CSP `sandbox`, CORP `same-origin`. Falhas viram 401/403/404/429/502 sem corpo. O limite de tempo é `Promise.race`: a porta não aceita `AbortSignal`, então o adaptador HTTP (T15) precisa do próprio timeout | defesa em profundidade: o repositório não é confiável quanto a tipo e tamanho | alargar o regex do id quando o contrato real existir |
| 6 | Polyfill de `CSS.escape` em `vitest.setup.ts` | jsdom não tem; user-event precisa | remover quando o jsdom suportar |
