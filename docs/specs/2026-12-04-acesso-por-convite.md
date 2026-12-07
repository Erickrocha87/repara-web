---
title: Acesso de servidores só por convite (primeiro admin pelo dev, os demais por convite de um admin)
status: implemented
approved-by: owner (2026-12-04)   # respostas Q1 a Q6 em "Decisões do dono"; "tudo temos que subir para produção"
level: L
created: 2026-12-04
areas: [web (C:\repara\frontend\repara-web), backend (C:\repara\backend\repara-backend)]
---
# Acesso de servidores só por convite

## Summary
Pedido do dono (2026-12-04): "servidor público só pode entrar a convite de um admin ou sendo cadastrado pelo dev; o primeiro usuário, que é o admin, apenas cadastrado pelo dev, porque não é qualquer um que pode entrar e mexer nessas demandas, apenas pessoas autorizadas".

**Boa parte disso já vale hoje** (seção "Estado atual"): não existe cadastro aberto, o login só aceita e-mail que está na lista `gestor`, e o primeiro admin só nasce de uma variável de ambiente que só quem faz o deploy controla. O que **falta** é o convite de verdade. Hoje "autorizar" só põe um e-mail na lista, sem link, sem prazo e sem prova de quem aceitou. Também não há como o servidor sem conta Google criar a própria senha, porque cada senha depende do dev. Este spec troca "autorizar e-mail" por **convite de uso único com prazo**, mantendo tudo o que já protege o acesso.

**Fontes.** BC = `C:\repara\backend\repara-backend\docs\API_CONTRACT.md` (seção "Staff", modelo da allowlist, login Google, login por senha, administração). J: = `src/main/java/com/repara/` do backend. Lidos em 2026-12-04 (árvore com mudanças não commitadas, V16/V17).

## Complexity
| Logic | Blast radius | Novelty | Sensitivity | Ambiguity | Verification | Total | Level |
|---|---|---|---|---|---|---|---|
| 2 | 2 | 1 | 2 | 2 | 2 | 11 | L |

- Logic 2: token de uso único com prazo, aceite com Google ou senha, revogação, corrida entre aceite e cancelamento.
- Blast 2: rotas públicas novas (aceite), migração, tela Servidores, tela nova de aceite, contrato.
- Novelty 1: reaproveita allowlist, sessão, hash de senha, limites e auditoria que já existem.
- Sensitivity 2: autenticação e quem pode mexer nas demandas.
- Ambiguity 2: como o link chega à pessoa (Q1) e como o primeiro admin entra sem Google (Q2) ainda estão abertos.
- Verification 2: só fecha rodando contra PostgreSQL e num navegador.

## Estado atual (já protege, `CODE`)
| # | O que já existe | Onde |
|---|---|---|
| E1 | **Sem cadastro aberto.** A tabela `gestor` é a allowlist: nenhum login cria linha. Login Google e login por senha só aceitam uma linha ativa daquele e-mail; o resto é o mesmo `403 GESTOR_NAO_AUTORIZADO` (Google) ou `401 CREDENCIAIS_INVALIDAS` (senha), sem dizer a causa. | BC "Model"; J:service/LoginGestorService, LoginSenhaGestorService |
| E2 | **Primeiro admin só pelo dev.** `REPARA_GESTOR_ADMINS_INICIAIS` (variável do servidor) cria as linhas de admin na subida, só insere, nunca reativa nem muda papel, e grava auditoria `ADMIN_INICIAL_CRIADO`. | J:service/AdministradoresIniciais |
| E3 | **Demais só por um admin.** `POST /gestor/admin/servidores` (papel `ADMINISTRADOR` no token) autoriza um e-mail com papel `SERVIDOR_PUBLICO` ou `ADMINISTRADOR`; desativar revoga todas as sessões; não dá para desativar a si mesmo nem o último admin ativo. Auditoria `SERVIDOR_AUTORIZADO` e `SERVIDOR_DESATIVADO`. | J:resource/GestorAdminResource, J:service/GestorAdminService |
| E4 | **Senha só pelo dev.** Não existe rota para definir senha: o operador gera o hash (`tools/senha/GerarHashSenha.java`) e roda um `UPDATE` à mão. | BC "Password storage" (Q-S1 a) |
| E5 | **Domínio opcional.** `GESTOR_GOOGLE_HD` limita o login Google às contas do Workspace da prefeitura (desligado por padrão). | BC "Workspace domain" |
| E6 | **Sessão curta.** 30 min ocioso, 8 h absoluto, no máximo 5 por pessoa, sem refresh; uma mudança de papel exige novo login. | BC "Staff access token" |

## Lacunas (o que este spec resolve)
- **L1. A autorização não expira.** Um e-mail autorizado e nunca usado ("Aguardando o primeiro acesso") continua aberto para sempre: quem controlar aquele e-mail um ano depois entra.
- **L2. Não há convite, só lista.** O admin precisa avisar a pessoa por fora, e nada liga o aceite a um pedido feito por um admin naquele momento.
- **L3. Servidor sem Google depende do dev.** Para cada senha (nova ou esquecida), alguém com acesso ao banco roda um `UPDATE`. O admin não consegue cadastrar sozinho quem não usa Google.
- **L4. Sem fluxo de "esqueci minha senha".** Hoje o link só orienta a procurar o administrador (spec do painel A5).
- **L5. O primeiro admin sem Google também depende do `UPDATE` manual** (E4).

## Proposta
### P1. Convite de uso único com prazo
- O admin, na tela Servidores, usa **"Convidar servidor"** (e-mail + papel). O backend cria (ou reaproveita, se desativada) a linha `gestor` no estado **convite pendente** e um **convite**: 32 bytes aleatórios, só o SHA-256 guardado, **uso único**, prazo `repara.gestor.convite.validade` (padrão **1 dia**, Q3).
- Um convite novo para a mesma pessoa **invalida o anterior** ("Reenviar convite"). **"Cancelar convite"** invalida sem criar outro. Desativar a pessoa invalida o convite pendente.
- Enquanto o convite não for aceito, **nenhum login entra** com aquele e-mail, nem Google nem senha. Isso fecha L1: a linha só vira ativa no aceite.
- Auditoria: `CONVITE_CRIADO`, `CONVITE_REENVIADO`, `CONVITE_CANCELADO`, `CONVITE_ACEITO`, `CONVITE_EXPIRADO_RECUSADO` (o CHECK de `registro_acesso_gestor.evento` precisa de migração).

### P2. Como o link chega (Q1)
- **(a) Recomendado para começar:** o painel mostra o link **uma vez**, num diálogo com "Copiar link", e o admin envia por e-mail institucional ou mensagem. Não precisa de serviço de e-mail. O link não aparece de novo: perdeu, reenvia.
- (b) O backend envia o e-mail sozinho (SMTP ou provedor; exige SPF/DKIM, remetente da prefeitura e modelo de mensagem).
- (c) Os dois: (b) com (a) como reserva.

### P3. Página de aceite `/convite`
- **Formato do link:** `https://<painel>/convite#<token>`. O token vai no **fragmento** (`#`), que o navegador nunca envia a servidor, proxy ou log; a página lê o fragmento e o manda no corpo de um `POST` do servidor do painel. A página usa `Referrer-Policy: no-referrer` e `no-store`.
- **A página mostra só o mínimo:** "Você foi convidado para o painel Repara como Servidor público" e o e-mail mascarado (`ma***@prefeitura...`). Não mostra quem convidou nem dado de demanda.
- **A pessoa escolhe como vai entrar:**
  - **"Continuar com o Google"**: o e-mail verificado da conta Google precisa ser **igual** ao do convite (e ao domínio de E5, se ligado). Liga o `sub` como hoje.
  - **"Criar senha"**: 12 a 72 bytes (regra Q-S2 que já existe), confirmação, e o hash é gravado no aceite (bcrypt como hoje). Só vale se o login por senha estiver ligado (`REPARA_GESTOR_LOGIN_SENHA`).
- **Aceite atômico:** na mesma transação o convite é marcado como usado, a linha vira ativa, a senha ou o Google são ligados, a sessão é aberta e a auditoria é gravada. Dois aceites ao mesmo tempo: só um passa (trava na linha do convite).
- **Recusa genérica:** convite expirado, usado, cancelado, inexistente ou de pessoa desativada dão **a mesma** resposta: "Este convite não vale mais. Peça um novo ao administrador." Nada diz qual foi a causa.
- **Limites:** a rota de aceite é pública e passa pelos limites que já existem por IP (falhas contam no bloqueio compartilhado do login), com corpo pequeno e `Content-Length` obrigatório.

### P4. Senha esquecida (fecha L3 e L4)
- O admin gera um **link de redefinição** para a pessoa (mesmo mecanismo, tipo `REDEFINICAO`, padrão **1 dia**, Q3). Isso invalida a senha antiga e revoga as sessões abertas. A pessoa cria a senha nova pela mesma página. O dev deixa de rodar `UPDATE`.
- "Esqueci minha senha" na tela Entrar continua só orientando a pedir o link ao administrador. Não existe redefinição pedida pelo próprio servidor, para não abrir um caminho que dispense o admin.

### P5. Primeiro admin (Q2)
- Continua **só pelo dev**: `REPARA_GESTOR_ADMINS_INICIAIS` (E2) cria a linha. **Recomendado:** com Google ligado, o primeiro admin entra pelo Google, como hoje, e a variável deve ser **esvaziada depois** (não reativa ninguém, mas não serve para mais nada).
- **Sem Google:** uma ferramenta do dev (`tools/convite/admin.sql`, como `tools/senha`) gera um convite de admin direto no banco e mostra o link **só no console**, nunca em log ou variável. Substitui o `UPDATE` manual de E4.
- Nenhuma rota, migração ou variável cria admin com senha pronta.

### P6. Tela Servidores
- O formulário "Autorizar servidor" vira **"Convidar servidor"**; o rótulo deixa de dizer "conta Google".
- **Nova situação "Convite pendente · expira em N dias"** (ou "Convite expirado"), com as ações **"Copiar novo link"** (reenviar) e **"Cancelar convite"**.
- Pessoa ativa: "Gerar link de nova senha" (P4) e "Desativar", que já existe.
- Pessoa desativada: "Convidar de novo" no lugar de digitar o e-mail no formulário.

## Contrato proposto (H2: aditivo, rotas antigas trocadas)
- `POST /gestor/admin/servidores/convites` (ADMINISTRADOR) `{email, papel}` → `201 {servidor, link}`, onde `link` só aparece nesta resposta, com `no-store`. `409` se a pessoa já está ativa.
- `POST /gestor/admin/servidores/{id}/convite` (ADMINISTRADOR): reenvia; `200 {link}`. `DELETE /gestor/admin/servidores/{id}/convite`: cancela; `204`.
- `POST /gestor/admin/servidores/{id}/redefinicao` (ADMINISTRADOR) → `200 {link}`.
- `POST /gestor/convite/consultar` (pública) `{token}` → `200 {papel, emailMascarado, tipo}` ou a recusa genérica `410 CONVITE_INVALIDO`.
- `POST /gestor/convite/aceitar` (pública) `{token, senha}` ou `{token, idToken, vinculo}` → `200` com o mesmo corpo do login (`accessToken`, `gestor`) ou `410 CONVITE_INVALIDO`.
- `GET /gestor/admin/servidores` ganha `convite: {expiraEm, expirado}` nas linhas pendentes.
- `POST /gestor/admin/servidores` (autorizar sem convite) é **removida** depois da migração do painel (Q4).

## Dados (migração V18)
- Tabela `convite_gestor(id, gestor_id, tipo CONVITE|REDEFINICAO, token_hash UNIQUE, criado_por, criado_em, expira_em, usado_em, cancelado_em)` com índice parcial dos pendentes por `gestor_id`. Só o hash do token é guardado.
- `gestor`: estado "convite pendente" (coluna `ativado_em` nula, ou equivalente) checado pelos dois logins.
- CHECK de `registro_acesso_gestor.evento` com os eventos novos de P1.

## Critérios de aceite
1. Sem convite aceito, nenhum login entra (Google, senha), qualquer que seja o e-mail.
2. Convite expirado, usado, cancelado ou inexistente: a mesma recusa, sem a causa; nada é criado.
3. Aceite pelo Google só com e-mail verificado igual ao do convite (e ao domínio, se E5 ligado).
4. Aceite por senha respeita 12 a 72 bytes, grava bcrypt e abre sessão; o token não vale uma segunda vez, nem em concorrência.
5. Reenviar invalida o link anterior; desativar invalida o convite pendente.
6. O token nunca aparece em log, URL enviada ao servidor, auditoria ou resposta além da que o cria.
7. Só ADMINISTRADOR convida, reenvia, cancela ou gera redefinição; SERVIDOR_PUBLICO recebe `403`.
8. O primeiro admin só nasce de E2 ou de `tools/convite/admin.sql` (P5); nenhuma rota cria o primeiro admin.
9. Toda ação de P1 e P4 gera uma linha de auditoria com o admin do token e sem dado secreto.

## Decisões do dono (2026-12-04)
- **Q1 → e-mail automático, pronto para produção**, com o link copiável como reserva. Implementação: SMTP genérico (Spring Boot Mail), sem prender a um provedor: qualquer serviço com SMTP serve (SES, Brevo, Resend, SendGrid, o servidor de e-mail da prefeitura). Variáveis `REPARA_EMAIL_*` (host, porta, usuário, senha, remetente) e `REPARA_PAINEL_URL` (base do link). Envio depois do commit, com tempo limite; se o envio falhar ou o e-mail estiver desligado, a resposta ao admin traz o link para copiar e diz que o e-mail não saiu. Para produção alguém precisa: uma conta SMTP e, no domínio do remetente, os registros SPF, DKIM e DMARC (senão o convite cai no spam).
- **Q2 → o primeiro admin entra com senha, criado pelo dev ou suporte** com `tools/convite/admin.sql` (P5). Pergunta do dono: "hoje qualquer um consegue fazer login pelo Google e entrar?". Resposta, conferida no código: **não**; o login Google recusa e-mail fora da lista, desativado ou de outra conta (`LoginGestorService#autorizar`, `403 GESTOR_NAO_AUTORIZADO`), e o modo demo é recusado em produção (`server/config.ts`, AC-2). O furo real é L1 (autorização sem prazo), que este spec fecha: com ele, nem o Google entra sem convite aceito. O Google continua opcional para convidados; deixar `GESTOR_GOOGLE_CLIENT_ID` vazio desliga o Google de vez.
- **Q3 → 1 dia** para o convite e **1 dia** para a nova senha.
- **Q4 → sim:** as linhas "Aguardando o primeiro acesso" viram convite pendente sem link válido; o admin reenvia.
- **Q5 → não se sabe ainda:** `GESTOR_GOOGLE_HD` fica como está (desligado por padrão, ligável depois).
- **Q6 → segundo fator só depois.**

## Perguntas para o dono (respondidas acima)
- **Q1.** Como o link chega: (a) o admin copia e envia (recomendado para começar), (b) e-mail automático, (c) os dois?
- **Q2.** O primeiro admin vai entrar pelo Google (variável E2, como hoje) ou com senha pela ferramenta `tools/convite/admin.sql`?
- **Q3.** Prazos: convite com 7 dias e redefinição com 24 h servem?
- **Q4.** As linhas que hoje estão "Aguardando o primeiro acesso": (a) viram convite pendente e o admin reenvia o link (recomendado, fecha L1), ou (b) continuam entrando como hoje até expirarem?
- **Q5.** A prefeitura usa Google Workspace com domínio próprio? Se usar, ligar `GESTOR_GOOGLE_HD` fecha o Google para qualquer conta de fora, mesmo convidada.
- **Q6.** Segundo fator (Q19 do spec do painel) fica para depois ou entra junto?

## Fora do escopo
- Cadastro aberto, convite feito por servidor que não é admin, convite em lote.
- Redefinição de senha pedida pelo próprio servidor sem passar pelo admin.
- Troca de e-mail de uma pessoa (continua sendo desativar e convidar o e-mail novo).

## Implementação (2026-12-04/05)

Feito no backend (V18 e serviços; ver backend `docs/DECISIONS.md` e `API_CONTRACT.md`, "Access by invitation") e no painel (ADR-020). Diferenças em relação ao texto acima:

- **Aceite só com senha.** A variante `{token, idToken, vinculo}` (aceitar pelo Google) ficou de fora para manter um caminho só; quem aceitou pode entrar pelo Google depois, com o mesmo e-mail. Por isso a página do convite exige `REPARA_GESTOR_LOGIN_SENHA=true`.
- **Respostas.** As rotas que geram link devolvem `{servidor, emailEnviado, link?, expiraEm}`; `link` só vem quando o e-mail não saiu. `GET` da lista traz `convite: {expiraEm?, valido}` nas linhas pendentes.
- **Verificação.** Testes unitários e de cadeia (backend) e testes de componente e modo demo (painel). Ainda não rodou contra PostgreSQL, um SMTP real nem num navegador.

## Tarefas (depois da aprovação)
- **Backend:** migração V18; serviço de convite (criar, reenviar, cancelar, consultar, aceitar), redefinição, logins checando "ativado"; rotas e limites; auditoria; `tools/convite/admin.sql`; testes de serviço, de cadeia de segurança e de texto da migração; contrato e decisões.
- **Painel:** tela Servidores (P6), diálogo do link, página `/convite` (fragmento, Google e senha), ações do servidor do painel, modo demo, testes; ADR.
- **Verificação:** rodar contra PostgreSQL e num navegador, nos dois modos de login.
