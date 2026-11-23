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
| 6 | Polyfill de `CSS.escape` em `vitest.setup.ts` | jsdom não tem; user-event precisa | remover quando o jsdom suportar |
