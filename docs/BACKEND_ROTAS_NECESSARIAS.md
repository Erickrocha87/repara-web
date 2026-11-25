# Rotas de backend necessárias para o painel (T15)

Documento para o dono do projeto analisar. Data: 2026-11-24.
Origem: levantamento do contract-auditor sobre `src/server/painel/portas.ts`, `dominio.ts`, o README do adaptador HTTP (requisitos 1 a 15), o spec do painel, o contrato do backend (BC) e o código do backend (`SecurityConfig`, `MatchingService`, migrations V3, V4 e V10).

**Regra deste documento.** Tudo que não existe no backend está marcado **PROPOSTA**. Nada abaixo foi executado contra PostgreSQL (`RT`). Nenhuma rota foi implementada.

## 1. O que já existe no backend

| Item | Fonte | Observação |
|---|---|---|
| Login do servidor com Google e allowlist: `POST /gestor/sessao/nonce`, `POST /gestor/sessao`, `GET /gestor/me`, `POST /gestor/sessao/encerrar` | BC, seção "Staff (gestor) login"; `LoginGestorResource`, `GestorResource` | Já usado pelo painel (PW2 a PW4). |
| Administração de servidores: `GET/POST /gestor/admin/servidores`, `POST .../{id}/desativar` | `GestorAdminResource` | Página `/admin/servidores` do painel (PW5). |
| Sessão JWT sem refresh: 30 min ocioso, 8 h absoluto, até 5 por servidor | `SessaoGestorAutenticacaoService` | Toda requisição renova a ociosidade: o painel não deve fazer polling dos contadores. |
| Papéis `SERVIDOR_PUBLICO` e `ADMINISTRADOR` | `Papel`, `AutoridadesGestor` | O B1 do spec (e-mail e senha) foi superado pelo login com Google. |
| Peças reaproveitáveis | `ArmazenamentoImagem#ler`, `ImagemRepository`, `matching_ocorrencia`, `score`, `revisao_matching` (sem serviço), `historico_status_demanda.gestor_id`, `categoria.raio_matching_metros`, `DemandaRepository#travarCategoriaParaMatching` | Existem como dados ou métodos, mas nenhuma rota do painel as usa. |
| **Nenhuma rota de dados do painel** | `SecurityConfig` | Todo o resto de `/gestor/**` cai em `denyAll`. |

Divergência encontrada: o `docs/API_CONTRACT.md` do painel (2026-11-23) ainda diz que o backend não tem login de gestor. Está desatualizado em relação ao BC e precisa ser ressincronizado.

## 2. Rotas propostas (PROPOSTA)

Todas exigem a autoridade `SERVIDOR_PUBLICO` (o `ADMINISTRADOR` também a tem) e respondem com `Cache-Control: no-store`.

| # | Rota | Para que serve |
|---|---|---|
| 1 | `GET /gestor/contadores` | Contadores do menu (fila, revisão). |
| 2 | `GET /gestor/categorias` | Categorias para filtro e correção. Rota nova, para não mudar a autorização do `GET /categorias` dos cidadãos. |
| 3 | `GET /gestor/demandas` | Fila. Parâmetros: aba, status, categoriaId, bairro (só com B9), q (até 100 pontos de código, parâmetro vinculado), pagina (base 1), tamanho (1 a 100, padrão 50). Ordem: abertas por relatos decrescente e `criado_em` crescente; encerradas por `encerrado_em` decrescente. Sem coordenadas. |
| 4 | `POST /gestor/demandas/por-codigo` | Busca por código de rastreio. É POST para o código não ir na URL; 404 uniforme. |
| 5 | `GET /gestor/demandas/{id}` | Detalhe: `versao`, histórico com `gestorNome`, `transicoesPermitidas`, `raioAgrupamentoMetros`. |
| 6 | `GET /gestor/demandas/{id}/ocorrencias` | Ocorrências da demanda, até 100 por página. `distanciaMetros` calculada no servidor. `identificada` é só booleano. `imagens` é lista de ids. |
| 7 | `GET /gestor/imagens/{id}` | Só os bytes, `Content-Type` da lista permitida, sem redirect e sem URL pré-assinada. Autorização por recurso. |
| 8 | `POST /gestor/demandas/{id}/situacao` | Altera a situação com compare-and-set por `versao`. `EM_ANDAMENTO` exige protocolo de 1 a 50 pontos de código. Estado terminal grava `encerrado_em` (CHECK) e a linha de histórico com `gestor_id`. |
| 9 | `GET /gestor/demandas/{id}/candidatas-uniao` | Demandas candidatas à união. |
| 10 | `POST /gestor/demandas/{id}/unir` | Une demandas. |
| 11 | `POST /gestor/ocorrencias/{id}/separar` | Separa uma ocorrência da demanda. |
| 12 | `POST /gestor/ocorrencias/{id}/categoria` | Corrige a categoria de uma ocorrência. |
| 13 | `GET /gestor/revisoes` e `GET /gestor/revisoes/{ocorrenciaId}` | Fila e detalhe da revisão (`EM_REVISAO`). |
| 14 | `POST /gestor/revisoes/{ocorrenciaId}` | Decisão da revisão. |

São 15 linhas no mapa e 13 rotas novas, contando a lista e o detalhe da revisão como linhas separadas.

**Códigos de erro novos propostos:** `TRANSICAO_INVALIDA` (422), `DEMANDA_ENCERRADA` (422), `OCORRENCIA_UNICA` (409). Versão desatualizada e revisão já decidida usam `409 CONFLITO`.

Os requisitos 1 a 15 do adaptador (atomicidade, autorização por foto, limite de tamanho, paginação, parâmetros vinculados, concorrência) continuam em `src/server/painel/README.md` e valem para todas as rotas acima.

## 3. Riscos que o spec não cobria (verificados no código do backend)

1. **`Demanda` não tem versão.** Não há `@Version` nem coluna. É preciso uma migration (`demanda.versao`). Falta decidir se a associação automática do matching também incrementa a versão.
2. **Reavaliação de pares.** `uq_matching_par` e `uq_score_par` impedem avaliar o mesmo par duas vezes. "Corrigir categoria" precisa devolver a ocorrência ao matching com status `RECEBIDA`, por causa de `ck_ocorrencia_demanda`.
3. **Lock de matching.** Toda mutação do painel deve tomar o mesmo advisory lock de categoria do `MatchingService` antes dos locks de linha, para não correr contra o matching nem causar deadlock.
4. **Revisão com 0 ou N candidatas.** `revisao_matching.matching_ocorrencia_id` é NOT NULL e UNIQUE. Isso não comporta a decisão de uma ocorrência com 0 candidatas (caso do varredor, sem linhas em `matching_ocorrencia`) nem `NAO_ASSOCIAR` com N candidatas (Q4). Precisa de migration.
5. **Demanda "unida".** `ck_demanda_status` aceita só 4 valores. Para "unida" falta uma coluna ou estado, e as rotas públicas precisam excluir demandas unidas.
6. **Origem MANUAL.** Não é derivável do que existe hoje; só `AUTOMATICA` e `REVISAO`.
7. **Auditoria das ações (B12).** O CHECK de `registro_acesso_gestor` é uma lista fechada de 6 eventos de acesso. Auditar ações exige migration ou tabela nova.
8. **Paginação da revisão.** A porta `revisoes()` do painel devolve a lista inteira, sem paginação. 
9. **Tamanho de foto.** O painel aceita até 16 MiB (`MAX_BYTES_FOTO`) e o envio do cidadão aceita 10 MiB. Se a imagem recodificada pode passar de 10 MiB é UNKNOWN.

## 4. Ordem sugerida de entrega

| Etapa | Conteúdo |
|---|---|
| 0 | Base do login: já existe. Faltam provisionar `GESTOR_GOOGLE_CLIENT_ID`, `REPARA_PAINEL_CHAVES` etc. e ressincronizar o contrato do painel. |
| 1 | Fundação: matchers no `SecurityConfig`, políticas de limite por sessão, códigos de erro novos, esqueleto de auditoria. |
| 2 | Leitura da fila: contadores, categorias, fila, busca por código. |
| 3 | Detalhe e ocorrências, com a migration `demanda.versao`. |
| 4 | Fotos. |
| 5 | Alterar situação, junto com a auditoria B12. |
| 6 | Revisão, com migration em `revisao_matching`. |
| 7 | Separar e corrigir categoria. |
| 8 | Unir, com migration da marca de unida. Por último, por ter o maior risco. |
| 9 | B9 (endereço/bairro), B10, B13 e B14 (além do booleano) só se o produto decidir. |

## 5. Decisões que dependem de você

1. **Transições permitidas (Q2).** Quais mudanças de situação são válidas? de review para matching, e abrir, fechar demanda pelo servidor Pode reabrir? pode, mas deve pedir um motivo Pode editar o protocolo? não,  Qual o formato e a unicidade do `numeroProtocolo`? não entendi Ele fica visível ao cidadão? sim
2. **Versão.** O que incrementa `versao`? A associação automática do matching incrementa?v versão do que tu está falando ? 
3. **Unir (Q3).** Qual demanda sobrevive? O que acontece com protocolo e situação divergentes? O que o cidadão vê de uma demanda unida? me explica melhor de onde tu tirou essa demanda unida, o que é o Q3?
4. **Revisão (Q4).** Onde gravar a decisão com 0 ou N candidatas? `ASSOCIAR` aceita só as candidatas avaliadas? me explica melhor aqui

5. **Corrigir categoria.** Como tratar a unicidade de par e a demanda que fica vazia? não entendi 
6. **Privacidade (Q6, Q10).** O servidor pode ver o nome de outros servidores e do cidadão? apenas do servidor O código de rastreio aparece inteiro ou mascarado? inteiro
7. **Auditoria (B12).** Qual a estratégia (migration no CHECK ou tabela nova) e a retenção? não entendi
8. **Endereço e bairro (B9).** Geocodificar ou cortar do MVP? geocodificar, isso é na pesquisa certo ? 
9. **Limites de taxa** das rotas novas.
10. **Perfis.** Alguma ação deve ser só de `ADMINISTRADOR`? destrutivos como excluir
11. **Busca por código sem demanda.** Uma ocorrência `EM_REVISAO` não tem demanda: a busca devolve 404 ou leva à revisão? uma ocorrencia em revisão busca pelo status, agr quem criou a ocorreência ja vai ta registrado no aparelho dele, então ele ve o código

12. **Infra.** URL base do backend, TLS e `X-Forwarded-For`. ainda n entendi, isso é só dps pra prd não ?

13. **Imagem.** Limite de tamanho da imagem recodificada. qual tu acha ?

O levantamento original listou 23 perguntas; estas são as principais. As demais são detalhes de cada rota e saem na especificação de cada etapa.

## 6. Limites desta análise

- Nada foi executado: tudo que depende de PostgreSQL, do Google real ou da Vercel está `RT`.
- As rotas e códigos de erro acima são propostas de desenho, não fatos do backend.
- As etapas 3 a 8 incluem migrations e mudanças de contrato público, que precisam da sua aprovação antes de serem implementadas.
