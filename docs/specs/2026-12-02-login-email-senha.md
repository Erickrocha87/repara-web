---
title: Login do servidor por e-mail e senha (tela Entrar do protótipo + rota no backend)
status: approved
approved-by: owner (2026-12-02)   # dono aprovou o plano, mexer em auth do backend (dependência só se inevitável) e as respostas Q-S1 (a), Q-S2 e Q-S3 abaixo; implementação direta, sem o fluxo de agentes do harness (pedido do dono)
level: L
created: 2026-12-02
areas: [web (C:\repara\frontend\repara-web), backend (C:\repara\backend\repara-backend)]
---
# Login do servidor por e-mail e senha

## Summary
A tela `/entrar` hoje só tem "Continuar com o Google". Ela passa a ser a do protótipo (`entrar-repara-prototipo.png`): e-mail, senha com mostrar/ocultar, "Esqueci minha senha", botão verde "Entrar", separador "ou", Google e aviso de acesso restrito. O login por e-mail e senha passa a funcionar de verdade: rota pública nova no backend, que reaproveita a allowlist `gestor`, a coluna legada `hash_senha`, a sessão `sessao_gestor` e os limites do login de gestor. Isso reverte em parte a rev. 2 do spec `../repara/docs/specs/2026-11-23-backend-login-servidor-limite-e-revogacao.md` ("sem senha"), por decisão do dono. O Google continua.

**Fontes.** BC = `C:\repara\backend\repara-backend\docs\API_CONTRACT.md`. J: = `src/main/java/com/repara/` do backend. Lidos em 2026-12-02 (backend HEAD `a023bfa`, árvore com mudanças não commitadas do mapa).

## Complexity
| Logic | Blast radius | Novelty | Sensitivity | Ambiguity | Verification | Total | Level |
|---|---|---|---|---|---|---|---|
| 2 | 2 | 1 | 2 | 1 | 2 | 10 | L |

- Logic 2: lockout por IP e por e-mail antes do hash, equalização de tempo com hash fictício, resposta única para sete causas, sessão na mesma transação.
- Blast 2: rota pública nova (contrato), cadeia de segurança, back e BFF.
- Novelty 1: adapta `LoginGestorEntrada`/`LoginGestorService`; `PasswordEncoder` é novo no código, mas já vem no classpath (`spring-boot-starter-security` traz `spring-security-crypto`; nenhuma dependência nova).
- Sensitivity 2: autenticação, guarda de senha, dado pessoal (e-mail).
- Ambiguity 1: como a senha é definida em produção está aberto (Q-S1); o resto está no spec do painel (AC-11, A5).
- Verification 2: só fecha rodando contra PostgreSQL (BE-0) e num navegador.

## Context
- Painel: `src/features/entrar/FormularioEntrar.tsx` (só botão Google), `actions.ts` (`entrarComGoogle`, `sair`, `prepararSessao`), `estado.ts` (`CausaDaEntrada`, `mensagemDeLimite`), `TelaEntrar.tsx` (herói + coluna), `src/server/painel/portas.ts#AutenticacaoGestor`, `autenticacao-http.ts`, `src/server/api/falhas.ts#PainelFailure`, `erros.ts#mapearErro`, demo em `src/server/demo/`.
- Spec do painel `../repara/docs/specs/2026-11-22-painel-gestor-web.md`: **AC-11** (campos, `autocomplete`, mostrar/ocultar com `aria-pressed`, botão desabilitado no envio, mensagens, senha limpa e e-mail mantido), **A5** ("Esqueci minha senha" só orienta), **B1** (proposta original com `PasswordEncoder`, rate limit por e-mail e IP, `internalCode` UNKNOWN).
- Backend: `gestor.hash_senha` existe e é NULL (V10 relaxou; J:entity/Gestor comenta "legado"). `sessao_gestor.nonce_hash` é `NOT NULL UNIQUE` (V10). `registro_acesso_gestor.evento` tem CHECK com `LOGIN_SUCESSO`/`LOGIN_NEGADO` (reaproveitáveis). Login Google: J:resource/LoginGestorResource, J:service/LoginGestorEntrada (ordem: habilitado → limites → verificação → transação), J:service/LoginGestorService#autorizar (allowlist com `buscarParaAtualizar`, sessão, auditoria), J:service/SessaoGestorService#criar(gestor, nonceHash). Limites: J:limite/PoliticasLimite#exigirLoginGestor/#registrarFalhaLoginGestor (20 falhas/h por IP, 10/min por IP, medidor global), J:limite/LimiteCorpoLoginGestorFilter (antes do bearer), J:security/RotasPublicasBearerTokenResolver, J:config/SecurityConfig (`permitAll` exato), J:limite/ExigeChavePainel (amarrado a `GestorProperties#habilitado`, que hoje = Google ligado). Admin: J:service/GestorAdminService#autorizar (reativação limpa `sub_google`). Semente: J:service/AdministradoresIniciais (`REPARA_GESTOR_ADMINS_INICIAIS`, só insere, sem senha).
- Boot 4.1.1 → Spring Security 7: `BCryptPasswordEncoder` recusa senhas com mais de 72 bytes (conferir na doc antes de codar).

## Contrato proposto (H2: contrato aditivo, aprovado pelo dono no escopo "auth")
`POST /gestor/sessao/senha` — pública, `Authorization` ignorado (casamento exato), `Content-Type: application/json`, `Content-Length` obrigatório, corpo ≤ 1024 bytes.
- Pedido: `{email, senha}`. `email`: string, 3..160, com `@`, comparada por `lower(email)`. `senha`: string 1..128 caracteres. Violação: `400 VALIDACAO_FALHOU` (sem eco do valor).
- `200` `no-store`: `{accessToken, accessTokenExpiraEm, gestor: {nome, papel}}`, idêntico ao `POST /gestor/sessao` (mesmo DTO `LoginGestorResponse`, mesmo JWT `tipo=GESTOR`, mesmas regras de sessão: 30 min ocioso, 8 h absoluto, teto 5).
- `401 CREDENCIAIS_INVALIDAS` (código novo), **corpo e cabeçalhos idênticos** para: e-mail sem linha, senha errada, linha sem `hash_senha`, linha desativada, papel `USUARIO`, senha acima de 72 bytes UTF-8.
- `429 LIMITE_EXCEDIDO` com `Retry-After` e `no-store`; `413 CORPO_MUITO_GRANDE`; `415`; `400 CORPO_ILEGIVEL`; `503 LOGIN_SENHA_INDISPONIVEL` (código novo; recurso desligado); `503 SERVICO_INDISPONIVEL` (banco fora).
- Limites, todos antes de tocar no banco ou no hash: lockout por IP **compartilhado** com o Google (`lgs:falha:ip`, 20 falhas/h); lockout por e-mail, chave = SHA-256 de `lower(email)` (5 falhas/15 min, vale também para e-mail inexistente); taxa 10/min por IP (contador próprio). Contam como falha: `CREDENCIAIS_INVALIDAS` e 400/413/415 da rota. Não contam: 429, 503, sucesso.
- Liga/desliga: `repara.gestor.login-senha.habilitado` (env `REPARA_GESTOR_LOGIN_SENHA`, padrão `false`). `ExigeChavePainel` passa a considerar "login de gestor ligado" = Google **ou** senha.

## Acceptance criteria
**Backend**
- **AC-1**: com o recurso ligado e uma linha ativa `SERVIDOR_PUBLICO|ADMINISTRADOR` cujo `hash_senha` confere, `POST /gestor/sessao/senha` responde `200 no-store` com o corpo do contrato; grava `ultimo_login_em`, cria a `sessao_gestor` e o `LOGIN_SUCESSO` na mesma transação; não toca em `sub_google` nem `nome`. O token abre `GET /gestor/me` com o mesmo `nome`/`papel`.
- **AC-2**: os seis casos de falha do contrato dão `401 CREDENCIAIS_INVALIDAS` iguais byte a byte (teste). Quando existe linha, grava `LOGIN_NEGADO` em melhor esforço com `gestor_id`; sem linha, `gestor_id` nulo.
- **AC-3** (tempo): quando não há linha ou hash, ou a senha passa de 72 bytes, é feito um `matches` contra um hash fictício pré-calculado na subida; uma linha desativada ou `USUARIO` ainda passa pelo `matches` real antes de negar. Nenhum caminho de falha responde sem custo de bcrypt (teste com `PasswordEncoder` espião contando chamadas).
- **AC-4** (hash): `PasswordEncoder` = `PasswordEncoderFactories.createDelegatingPasswordEncoder()` (formato `{bcrypt}$2…`, custo padrão 10 ou fixado 12; decidir no BS1 medindo). Um `hash_senha` sem prefixo `{id}` (ex.: o sintético da carga BE-0) nunca autentica e nunca lança 500 (vira 401).
- **AC-5** (limites): a ordem é desligado (503) → lockout IP → lockout e-mail → taxa IP → validação/hash. Seis falhas do mesmo e-mail em 15 min dão 429 com `Retry-After` antes de qualquer `matches`; a 21ª falha por IP em 1 h dá 429 também para o login Google, e vice-versa. Testes com `Clock` fixo.
- **AC-6** (cadeia): rota `permitAll` exata, bearer ignorado, filtro de corpo antes do bearer (413 sem `Content-Length` ou > 1024), 415 para outro tipo; token de dispositivo e de gestor não mudam o resultado. Slice no molde de `SecurityChainSliceTest`.
- **AC-7** (sessão): `sessao_gestor.nonce_hash` recebe o SHA-256 hex de 32 bytes aleatórios (`SecureRandom`), sem migration. Login por senha e por Google convivem na mesma linha.
- **AC-8** (reativação): `GestorAdminService#autorizar` sobre linha desativada também zera `hash_senha` (reautorizado precisa de senha nova). Desativar continua revogando todas as sessões (já existe).
- **AC-9** (logs): nenhum log, exceção ou corpo contém e-mail, senha, hash, token ou IP (teste de sentinela nos logs capturados, como AC-17 do spec de login).
- **AC-10** (ferramenta de hash): `tools/senha/GerarHashSenha.java` (arquivo único, `java GerarHashSenha.java`, só JDK + o jar do `spring-security-crypto` do repositório Maven local, ou uma classe `main` no próprio projeto rodada por `./mvnw exec`/`java -cp target/...`; o implementer escolhe a forma **sem dependência nova**) lê a senha do console sem eco (`System.console().readPassword`), exige 12..72 bytes UTF-8, e imprime só o hash `{bcrypt}…`. Nunca aceita a senha como argumento de linha de comando (vai para o histórico).
- **AC-11** (BC): BC documenta a rota, os dois códigos novos, os limites, a variável, o procedimento de definir senha (Q-S1) e marca tudo `RT`.

**Painel**
- **AC-12** (layout, protótipo): a coluna da direita tem marca, título "Entrar", subtítulo "Use a conta institucional cadastrada.", campo "E-mail" (`type=email`, `autocomplete=username`, `required`, placeholder `ana.souza@portoalegre.rs.gov.br`), rótulo "Senha" com o link/botão "Esqueci minha senha" à direita, campo senha (`autocomplete=current-password`, `required`) com botão de olho (`aria-pressed`, rótulo "Mostrar senha"/"Ocultar senha"), botão primário verde "Entrar" largura total, separador "ou", botão "Continuar com o Google" (como hoje) e o aviso com cadeado "Acesso restrito a servidores autorizados. As ações ficam registradas com seu nome." (texto atual mantido; o protótipo abrevia). Herói da esquerda sem mudança.
- **AC-13** (A5): "Esqueci minha senha" é um `button` que mostra, abaixo do campo, "Fale com o administrador do painel para redefinir sua senha." (sem rota, sem rede).
- **AC-14** (envio): "Entrar" chama a Server Action `entrarComSenha` (POST; e-mail e senha só no corpo, nunca em URL). Durante o envio os dois botões ficam desabilitados (sem envio duplo, nem Google em paralelo). Sucesso: sela a sessão como no Google (`prepararSessao`, revoga a anterior) e redireciona para `/demandas`.
- **AC-15** (mensagens, AC-11 do spec do painel): `credenciaisInvalidas` → "E-mail ou senha incorretos."; `limiteExcedido` → `mensagemDeLimite(Retry-After)`; `servicoIndisponivel`, rede, tempo esgotado, resposta inválida → "Não foi possível entrar agora. Tente em instantes."; validação local (vazio, e-mail sem `@`, > 160, senha > 128) → mensagem de campo, sem rede. Depois de qualquer falha a senha é limpa e o e-mail continua no campo (React 19 reseta formulários não controlados após a action: o e-mail fica em estado controlado no cliente; a senha nunca volta no estado da action). A mensagem é `role="alert"` com `key` por tentativa (padrão atual).
- **AC-16** (porta e adaptador): `AutenticacaoGestor.entrarComSenha({email, senha}, ipCliente?)` → `Resultado<SessaoGestor>`. `autenticacao-http.ts`: `POST /gestor/sessao/senha`, JSON, `redirect: "error"`, `no-store`, cabeçalhos de IP do painel (como as duas rotas de login), sem nova tentativa. `PainelFailure` ganha `{tipo: "credenciaisInvalidas"}`; `mapearErro`: `401 CREDENCIAIS_INVALIDAS` → ela; `503 LOGIN_SENHA_INDISPONIVEL` → `servicoIndisponivel`. Testes com `fetch` falso (método, URL, cabeçalhos, corpo, mapeamentos).
- **AC-17** (demo): no modo demo, qualquer e-mail válido com senha não vazia entra como o gestor fictício, sem rede (o banner de demo continua).
- **AC-18** (sigilo): senha e e-mail nunca vão para log, URL, cookie, `toString` de falha ou estado devolvido pela action (teste de sentinela no padrão AC-6 do spec do painel).

## Out of scope
Cadastro aberto, recuperação de senha por e-mail, troca de senha pelo próprio servidor, política de expiração, 2FA, captcha, rota de admin para definir senha (ver Q-S1), migração do hash existente.

## Design
- **Backend:** classe irmã `LoginSenhaGestorEntrada` (não transacional: habilitado → limites → validação de tamanho) + `LoginSenhaGestorService#autorizar(email, senha, ip)` `@Transactional` que busca por `lower(email)`, trava com `buscarParaAtualizar`, faz `matches` (real ou fictício), decide e chama `SessaoGestorService.criar(gestor, sha256(aleatório))`. Para não segurar lock de linha durante o bcrypt (~100 ms), a ordem é: ler sem lock, fazer o `matches`, e só então travar e reconferir `desativado_em`/papel/hash (padrão "verificar fora, travar e decidir" de `LoginGestorEntrada`). Bean `PasswordEncoder` num `@Configuration` próprio (não reutilizar nenhum outro). Hash fictício calculado uma vez na subida com o mesmo encoder.
- **Por que 401 único e não 403 para desativado:** responder diferente só depois de a senha conferir revelaria que a senha de uma conta desativada está certa.
- **Por que sem migration:** `hash_senha` já existe e é nulo; `LOGIN_SUCESSO`/`LOGIN_NEGADO` servem; o `nonce_hash` aleatório preserva `NOT NULL UNIQUE`. Alternativa: tornar `nonce_hash` nulo (V16) — mais limpa, mas é mudança de esquema que exige outra aprovação; descartada.
- **Painel:** Server Action nova ao lado de `entrarComGoogle` em `actions.ts`, reaproveitando `carregar`, `ipDoCliente`, `prepararSessao` e as causas de `estado.ts` (nova causa `credenciais`). O formulário ganha dois `form`s (senha e Google) ou um `form` com `formAction` por botão; os dois compartilham "pendente". `Field`/`Button`/`Icon` de `src/ui/` (conferir se há ícones de olho; senão SVG inline local, sem dependência).

## Tasks
| ID | Repo | Title | Files | ACs | Depends on | Level | Model | Done when |
|---|---|---|---|---|---|---|---|---|
| BS1 | backend | `PasswordEncoder` delegante + hash fictício + regra de 72 bytes; ferramenta `GerarHashSenha` | `config/SenhaConfiguration` (novo), `security/SenhaGestor` (novo), `tools/senha/**` | AC-3, AC-4, AC-10 | — | M | sonnet | testes unitários do encoder, do fictício e do limite; ferramenta gera hash que o encoder aceita |
| BS2 | backend | Limites e cadeia da rota: `PoliticasLimite#exigirLoginSenhaGestor/#registrarFalhaLoginSenhaGestor`, filtro de corpo, resolver de bearer, `SecurityConfig`, flag em `GestorProperties`, `ExigeChavePainel`, `ErrorCode` (2 códigos) | `limite/PoliticasLimite`, `limite/LimiteCorpoLoginGestorFilter`, `security/RotasPublicasBearerTokenResolver`, `config/SecurityConfig`, `config/GestorProperties`, `limite/ExigeChavePainel`, `exception/error/ErrorCode` | AC-5, AC-6 | — | M | sonnet | testes de política com `Clock` fixo e slice da cadeia |
| BS3 | backend | Login por senha: resource, entrada, service, sessão com `nonce_hash` aleatório, auditoria, resposta única, reativação limpa a senha | `resource/LoginGestorResource` (ou `LoginSenhaGestorResource`), `service/LoginSenhaGestor*` (novos), `dto/LoginSenhaGestorRequest` (novo), `service/GestorAdminService`, handler | AC-1, AC-2, AC-3, AC-7, AC-8, AC-9 | BS1, BS2 | L | sonnet | testes unitários dos 6 casos byte a byte, tempo (espião), lock, auditoria, logs sentinela |
| BS4 | backend | BC + README da ferramenta + roteiro BE-0 de semente | `docs/API_CONTRACT.md`, `tools/senha/README.md`, `tools/be0/README.md` | AC-11 | BS3 | S | haiku | BC descreve rota, códigos, limites, variável, semente |
| FS0 | web | Sincronizar `docs/API_CONTRACT.md` do painel a partir do BC (contract-auditor) | `docs/API_CONTRACT.md` | AC-16 (fatos) | BS4 | S | sonnet (contract-auditor) | rota e códigos com fonte BC, `RT` |
| FS1 | web | Porta `entrarComSenha`, adaptador HTTP, falha `credenciaisInvalidas`, `mapearErro`, demo | `server/painel/portas.ts`, `autenticacao-http.ts`, `server/api/falhas.ts`, `erros.ts`, `server/demo/**` + testes | AC-16, AC-17, AC-18 | FS0 | M | sonnet | testes de `fetch` falso e demo verdes |
| FS2 | web | Server Action `entrarComSenha`, validação, causas e mensagens | `features/entrar/actions.ts`, `estado.ts`, `validacao.ts` (novo) + testes | AC-14, AC-15, AC-18 | FS1 | M | sonnet | testes da action (sucesso sela e redireciona; cada falha; senha nunca no estado) |
| FS3 | web | Formulário do protótipo: campos, olho, "Esqueci minha senha", "Entrar", "ou", Google, aviso | `features/entrar/FormularioEntrar.tsx`, `TelaEntrar.tsx` (subtítulo) + testes | AC-12, AC-13, AC-15 (UI) | FS2 | M | sonnet | testes por papel/rótulo: aria-pressed, required, pendente desabilita os dois, senha limpa e e-mail mantido |
| FS4 | web | Teste local opt-in do login por senha contra BE-0 | `tests/local/sessao-senha.local.test.ts` | AC-1, AC-2, AC-5 (RUN) | BS4, FS1 | S | haiku | `npm run test:local` verde com a semente do BS4 |

Revisão: `security-reviewer` em **opus** após BS2, BS3 e FS2 (Sensitivity 2); `reviewer` por grupo (backend BS1–BS4; painel FS1–FS3). Gates: backend `bash .claude/harness/quality.sh` (`./mvnw test`); painel `bash .claude/harness/quality.sh` com build no fim. Ordem: BS1 ∥ BS2 → BS3 → BS4 → FS0 → FS1 → FS2 → FS3 → FS4. FS3 pode começar em paralelo a FS1 contra a porta (sem rede) se o orquestrador quiser só o visual antes.

## Test plan
- Backend unidade: encoder (prefixo, 72 bytes, hash sem prefixo → 401), fictício chamado nos caminhos sem linha/hash, seis casos idênticos, sucesso cria sessão + auditoria na transação, `nonce_hash` aleatório distinto por login, reativação zera hash, logs sentinela, políticas com `Clock` fixo (e-mail, IP compartilhado com Google, taxa).
- Backend slice: `permitAll` exato, bearer ignorado, 413/415/400 contam falha, 429 com `Retry-After`, `no-store`, 503 com flag desligada.
- Painel: adaptador com `fetch` falso; action com painel falso; componente (RTL) por papel e rótulo; demo sem rede.
- Local (FS4, BE-0): semente → login 200 → `/gestor/me` → senha errada 401 → e-mail inexistente 401 → 6ª falha do e-mail 429.
- Manual (NOT RUN até alguém rodar): navegador real em `/entrar`, gerenciador de senhas preenchendo `username/current-password`, tecla Enter, leitor de tela anunciando o alerta.

## Seed para testar
- **Local/BE-0:** ligar `REPARA_GESTOR_LOGIN_SENHA=true` em `tools/be0/app-start.sh` (perfil `completo`); gerar o hash com `GerarHashSenha` (AC-10) e aplicar `UPDATE gestor SET hash_senha = '<hash>' WHERE lower(email) = 'admin@be0.example.test'` (linha criada por `REPARA_GESTOR_ADMINS_INICIAIS`), opcionalmente um servidor criado por `POST /gestor/admin/servidores`. A senha de teste fica só no ambiente do BE-0 (fora do git); o teste FS4 a lê de `WD8_SENHA_GESTOR`. As linhas sintéticas da carga V8 (`be0-hash-sintetico-sem-senha`, desativadas) servem de caso "hash sem prefixo/desativado → 401".
- **Painel demo:** sem semente (AC-17).
- **Produção:** depende de Q-S1. Nunca por migration (e-mail e hash são dados pessoais/segredos) e nunca por variável de ambiente com senha.

## Risks and mitigations
- **Senha é mais fraca que o Google** (sem 2FA, reuso de senha, phishing): lockout por e-mail e IP, bcrypt, 401 único, auditoria, desativação imediata. Q19 (2FA) continua aberta; documentar no ADR.
- **DoS por lockout de e-mail** (alguém trava a conta de um servidor errando de propósito): janela curta (15 min), Google continua entrando; aceito.
- **DoS por CPU** (bcrypt a cada tentativa): limites rodam antes do hash; 10/min por IP; custo do bcrypt medido no BS1.
- **Sem chave do painel em produção:** todos compartilham o IP da Vercel e o lockout por IP derruba todos; `ExigeChavePainel` passa a cobrir o login por senha.
- **Limitador em memória:** restart zera contadores; N instâncias = N vezes o limite (já aceito no login Google).
- **Hashes legados/sintéticos** sem prefixo `{id}`: tratados como 401 (AC-4), nunca 500.
- **Enumeração por tempo:** AC-3; lock de linha só depois do `matches`.
- **Reversão de decisão registrada** (rev. 2 "sem senha"): registrar ADR novo no painel e decisão no backend `docs/DECISIONS.md`.

## Assumptions
- **S1**: e-mail desativado, `USUARIO` e sem senha respondem igual a senha errada (401), não `403 GESTOR_NAO_AUTORIZADO`.
- **S2**: valores 5 falhas/15 min por e-mail, 20/h por IP (compartilhado), 10/min por IP são padrões propostos, constantes no código como os do Google.
- **S3**: o recurso nasce desligado (`REPARA_GESTOR_LOGIN_SENHA=false`) e o painel mostra o formulário sempre; desligado, o usuário vê "Não foi possível entrar agora."
- **S4**: o domínio Workspace (`repara.gestor.google-hd`) não se aplica ao login por senha.
- **S5**: o nome exibido de quem só entra por senha é o que o admin/semente gravou (parte local do e-mail), até um login Google.

## Open questions
| # | Question | Blocking? | Owner | Answer |
|---|---|---|---|---|
| Q-S1 | Como a senha é definida em produção? (a) só operador: `GerarHashSenha` + `UPDATE` no banco (proposta mínima, já coberta pelo plano); (b) rota de admin "definir senha temporária" + tela em `/admin/servidores` (nova tarefa M/L, e provavelmente troca obrigatória no 1º acesso); (c) outro | Sim, só para liberar em produção (não bloqueia BS1–FS4) | dono | **(a)**, respondida pelo dono em 2026-12-02: senha definida só pelo operador com `GerarHashSenha` + `UPDATE`, sem rota de admin. |
| Q-S2 | Política mínima da senha (proposta: 12 a 72 bytes, sem regras de composição) | Não (S) | dono | **12 a 72 bytes**, sem regras de composição (dono, 2026-12-02). |
| Q-S3 | Mostrar o formulário de senha quando o recurso estiver desligado no backend? (proposta: sim, S3) | Não | dono | **Sim**, mostrar o formulário mesmo com o recurso desligado (dono, 2026-12-02). |

## Progress
- 2026-12-02: BS1 a BS4 implementadas no backend (sem commit), a pedido do dono, sem o fluxo de agentes. Ver o relatório do implementador: custo bcrypt 10 (medido: ~70 ms contra ~270 ms com 12), encoder só `{bcrypt}` (decisão mais estrita que `createDelegatingPasswordEncoder()` do AC-4, para que `{noop}` nunca autentique), rota em `LoginSenhaGestorResource` própria, e verificação da senha fora de transação (a linha só é travada depois do `matches`). Gates do backend (`bash .claude/harness/quality.sh`): PASS. FS0 a FS4 pendentes.
