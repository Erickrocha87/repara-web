---
title: Plano de pendências do painel web
status: draft
approved-by:
created: 2026-11-26
area: painel do gestor (este repositório, Next.js)
plano-geral: C:\repara\frontend\repara\docs\specs\2026-11-26-plano-do-que-falta.md
---
# Plano de pendências do painel web

Recorte do plano geral (`C:\repara\frontend\repara\docs\specs\2026-11-26-plano-do-que-falta.md`), que também cobre o backend (`C:\repara\backend\repara-backend`) e o app Flutter (`C:\repara\frontend\repara`).

Fontes:
- `git log` e `git status` deste repositório (2026-11-26);
- `docs/PROJECT_CONTEXT.md` e `docs/RELATORIO_DECISOES.md`;
- a spec `C:\repara\frontend\repara\docs\specs\2026-11-24-backend-rotas-de-dados-do-painel.md` (tarefas WD*, A-1 a A-16);
- a spec `C:\repara\frontend\repara\docs\specs\2026-11-23-backend-login-servidor-limite-e-revogacao.md` (Q18, Q19, BK10).

O que não foi confirmado está marcado **UNKNOWN**.

## Onde estamos
- Ramo `master`, **sem remoto git configurado**: nada deste repositório está fora da máquina.
- Commitados:
  - login do servidor com code + PKCE e página `/admin/servidores` (PW1 a PW5);
  - WD0, contrato ressincronizado com o backend (`e319fcd`);
  - WD1, adaptador HTTP de leitura (`ded26d5`). Ele inclui a correção que tirou o código de rastreio da URL (A-14, A-15).
- **WD2, adaptador de foto: em correção pós-revisão, não commitada.** Há 6 arquivos modificados e 5 novos no working tree (`src/server/painel/foto-http.ts`, `regras-foto.ts`, `src/features/demanda/carregamento-foto.ts` e outros), e outro agente está trabalhando nela.
- O painel roda só em **modo demo**. O modo `api` só é ligado na WD7.
- Nada rodou contra o backend real, o Google ou a Vercel. Não há E2E: a T16 (Playwright) foi cancelada.
- `docs/PROJECT_CONTEXT.md` está **defasado**: ainda diz que as rotas de dados são "propostas" e que o contrato não tem login de servidor.

## Tarefas
Modelos: S → haiku, M → sonnet, L → sonnet com `security-reviewer` em opus. Cada tarefa termina com lint, typecheck, `npm test` e build verdes.

| ID | Tarefa | Tam. | Modelo | Depende de | Bloqueado por |
|---|---|---|---|---|---|
| WD2 | Fechar a correção do adaptador de foto: tratar o `503` com `Retry-After: 5`, espaçar as miniaturas, revisar o diff e commitar | L (em curso) | sonnet + opus sec | WD1 | — (outro agente) |
| WD-A16 | Rota de foto sem a conferência `GET /gestor/me` a cada foto, em modo `api` (A-16). Muda o fluxo de autenticação: exige ADR | M | sonnet + opus sec | WD2 | aprovação do dono (decisão 1) |
| WD3 | Situação: ver detalhamento abaixo da tabela | M | sonnet | WD1 | — |
| WD4 | Revisão: ver detalhamento abaixo da tabela | M | sonnet | WD1 | — |
| WD5 | Separar e corrigir categoria: corpo com `demandaId` + `versao` (A-9); tratar `OCORRENCIA_UNICA`, `DEMANDA_ENCERRADA` e `409` de ocorrência que saiu da demanda (A-11); resposta `reavaliacao` | M | sonnet | WD1 | — |
| WD6 | Unir: `versaoOrigem`; ação só para `ADMINISTRADOR`; `unioes` no detalhe; aviso de que a união é irreversível | M | sonnet | WD1 | decisão 2, se mudar a regra no backend |
| WD7 | Ligar o modo `api` em `criarPainel` (login, admin e repositório) e tirar `AdaptadorIndisponivelError` do caminho real; reler e revalidar a tela quando uma mutação termina com resultado desconhecido (`tempoEsgotado`, `semConexao`, `respostaInvalida`, `servidor`, `desconhecida`; pendência da revisão da WD3) | M | sonnet + opus sec | WD2 a WD6, WD-A16 | aprovação da WD-A16 |
| WD8 | Ponta a ponta: modo `api` contra o backend local, com login Google real, fila, foto e todas as mutações | M | sonnet | WD7, BE-0 do backend | cliente OAuth do painel (Q18) |
| WD9 | Atualizar `docs/PROJECT_CONTEXT.md` (estado WD*, rotas reais, modo `api`) | S | haiku | WD7 | — |

Detalhamento:
- **WD3:**
  - a porta da situação passa a levar `motivo`;
  - tratar `TRANSICAO_INVALIDA`, `PROTOCOLO_DEFINIDO` e o `409 CONFLITO` cujo `campo` é `numeroProtocolo` (A-3, protocolo repetido; é diferente de versão velha);
  - reabertura pede um motivo de uma linha só, sem quebras;
  - o protocolo fica só leitura depois de definido.
- **WD4:**
  - a porta da revisão fica paginada, com um item próprio em que `candidatas` é uma contagem;
  - `rodada` vai no item e na decisão;
  - decisões `NOVA_DEMANDA` e `REPROCESSAR` (esta responde `202`);
  - um `400` em `demandaId` significa "recarregue" (A-10); `DEMANDA_ENCERRADA` vira `requisicaoInvalida(["demandaId"])`;
  - "Mais N fotos" aparece sem o número N.

WD3, WD4, WD5 e WD6 podem andar em paralelo depois da WD2, porque não dependem do banco real.

## Dependências entre repositórios
- Backend: `C:\repara\backend\repara-backend\docs\specs\2026-11-26-plano-pendencias-backend.md`.
  - As rotas usadas por WD3 a WD6 já existem lá (RD8, RD10 a RD15). O BC está em `C:\repara\backend\repara-backend\docs\API_CONTRACT.md`.
  - **A WD8 depende da BE-0** (validação em PostgreSQL real). Defeitos de banco achados lá (BE-1) podem mudar respostas.
  - A WD6 muda se a decisão 2 mudar a regra da união (BE-4).
  - A WD-A16 pode pedir ajuste no limite de fotos do backend (hoje 300 por minuto e 8 simultâneas).
- App: `C:\repara\frontend\repara\docs\specs\2026-11-26-plano-pendencias-mobile.md`. Não há dependência direta; as mudanças que o painel faz aparecem no app pela MB-0.

## Decisões do dono que tocam este repositório
| # | Decisão | Recomendação | Bloqueia |
|---|---|---|---|
| 1 | A-16: rota de foto sem conferência de sessão por foto | Aprovar com ADR: o BFF já valida a sessão ao montar a página, e o paliativo (espaçar as miniaturas) deixa a página lenta | WD-A16 → WD7 |
| 2 | União: efeito no cidadão da absorvida (regressão de situação ou perda do protocolo) | Recusar a união quando a absorvida tem protocolo ou está mais avançada que a sobrevivente | WD6 (via BE-4) |
| 4 | Confirmar a A-15 (a busca trata como código de rastreio qualquer texto parecido com um, priorizando a privacidade) | Confirmar | — |
| 9 | Q19: restringir o login a um domínio Workspace (`hd`) ou exigir 2FA | Restringir ao domínio do órgão, se ele existir | BE-10 no backend |

## Ações que só o dono pode fazer
- **Criar o repositório remoto e fazer o push.** Hoje nada está salvo fora da máquina.
- **Autorizar o commit da WD2** quando ela passar na revisão.
- **Q18:** criar o cliente OAuth Web do painel no Google Cloud, com as URIs de retorno da Vercel (produção e preview), e o secret. Decidir quem guarda o secret.
- **Variáveis na Vercel:**
  - o secret OAuth;
  - `PAINEL_IP_CLIENTE=vercel`;
  - `PAINEL_CHAVE_IP`, que precisa ser igual a uma das `REPARA_PAINEL_CHAVES` do backend (BK10).
- **Deploy na Vercel** (fora de escopo até você decidir).

## Ordem recomendada
1. **Já:** fechar e commitar a WD2, criar o remoto e fazer o push, tomar a decisão 1.
2. WD3, WD4, WD5 e WD6 (em paralelo, enquanto o backend faz a BE-0).
3. WD-A16, depois WD7.
4. WD8 (exige BE-0 e Q18), depois WD9.
5. Deploy.

## Riscos
- **Repositório sem remoto:** perda total de trabalho se a máquina falhar.
- **Nada contra o backend real:** os adaptadores foram testados com `fetch` falso. O backend nunca rodou em banco, então formatos e erros reais podem divergir (BE-0).
- **Fotos:** o backend aceita 8 pedidos simultâneos e 300 por minuto por sessão, e cada foto gasta também uma conferência de sessão (120 por minuto) até a WD-A16. Uma página com muitas miniaturas recebe `503` ou `429`. Uma foto recodificada acima de 16 MiB dá `500` (limitação aceita).
- **Privacidade:** a revisão recebe `codigoRastreio` do backend (A-7). O BFF não pode registrá-lo em log nem guardá-lo. Também ficaram adiados da WD1: um código sem prefixo partido dentro de uma frase não é detectado, e o primeiro pedido com código ainda chega ao log do servidor.
- **Docs defasados:** agentes futuros podem planejar sobre fatos velhos (WD9).
