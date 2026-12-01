# Caracol Campanhas

App da suite Caracol pra **cadastrar e gerenciar campanhas**. Fonte de verdade pras campanhas usadas no NF, no Tracker e nos demais apps da suite.

Faz parte da suite Caracol — entrada pelo [Hub](https://app.aeobr.com.br).

## Status: producao

CRUD completo, backend integrado, layout de login unificado com o resto da suite. Em 26/05/2026 ganhou integracao com o robo **api_af** (AppsFlyer Pull API): novos campos `tipo`/`budget_mode`/`timezone`/`external_id` na campanha, eventos com `target_cpa`/`budget_monthly`, secoes de **Apps** e **Publishers**, alem da tela de **/desempenho** com cards por plataforma. Em 02/06/2026 o modelo de media sources virou **Publishers**: cada publisher tem suas media sources (strings) + **PO (payout) por evento** — o payout saiu do evento (que agora so tem `target_cpa`/`budget_monthly`). Ver `CONTEXT.md` pra evolucao.

## Stack

- Next.js 14 (App Router) + TypeScript
- Tailwind CSS (mesmo tema laranja escuro da suite)
- SheetJS (`xlsx`, tarball oficial da CDN sheetjs — nao o registry npm) pra ler o Excel de fechamento no navegador (botao "Importar Excel" no modal de fechamento: soma `PO total` por Publisher, casa nomes pela chave sem espaco/pontuacao + aproximacao por sufixo societario/prefixo com checkbox, previa antes de aplicar, nada salva sozinho; secao recolhida opcional lista os PIDs da coluna `Media Source` que nao estao no cadastro da campanha e cadastra os marcados via `POST /campanhas/publishers/{id}/media-sources`, 1 por publisher)
- js-cookie pra sessao
- Auth via API do Tracker (`POST /api/v1/auth/login`) com SSO via cookie `.aeobr.com.br`
- **Sem backend proprio** — rotas `/api/v1/campanhas/*` vivem em `tracker-caracol/backend/app/routes/campanhas.py`

## Telas

- `/login` — split panel (layout unificado da suite)
- `/` — landing logada com atalhos pra lista e nova campanha
- `/campanhas` — lista "planilhao" (densa, com scroll horizontal) com colunas: Codigo, Mes, Inicio, Fim, Campanha, Budget (numero PT-BR sem simbolo), Moeda (R$/U$), Evento pago (nomes empilhados, 1 linha por evento), PO (`target_cpa` de cada evento, empilhado e alinhado linha-a-linha com Evento pago; ausente = "—"), Plataforma (`mmp` capitalizado: Appsflyer/Adjust), Status, Wave
- `/campanhas/new` — form completo: Identificacao, **Tipo e budget (UA/RTG, budget_mode, timezone, external_id)**, Periodo, App/parceiro, Financeiro (budget + moeda BRL/USD com mascara PT-BR), **Eventos pagos (nome + target_cpa + budget_monthly condicional)**, **Apps (N plataformas android/ios; com budget mensal por app no modo per_platform)**, **Publishers (nome + media sources dinamicas + PO/payout por evento, reconciliado por `evento_nome`)**, Criativo e Observacoes
- `/campanhas/[id]` — detalhe com toggle in-place pra editar (sem rota `/edit` separada); botao "Desempenho" leva pra `/campanhas/[id]/desempenho`. Resumo ordenado por hierarquia: Identificacao (codigo/status/nome/tipo/moeda/mes ref) → **Budget** (modo legivel + valores conforme `budget_mode`: `total` = budget unico; `per_event` = tabela eventos x `budget_monthly` + total; `per_platform` = tabela apps por plataforma x `budget_monthly` + soma) → Periodo → Eventos pagos → App/parceiro → Apps → Publishers → Criativo/obs → **Tecnico** (external_id/timezone/MMP no fim) → Metadados
- `/campanhas/[id]/desempenho` — cards por plataforma (consolidado, android, ios) com gasto/budget + pace + fraude P360 + PA False, alem de grafico de historico (7/30/90 dias) consumindo `/api/v1/campanhas/{id}/metrics/{latest,history}`
- `/desempenho` — dashboard cross-campanha (item na sidebar). Tabela com a linha consolidada (mais recente) de cada campanha: gasto/budget com barra, % MTD, pace_status, % P360 Evt, % PA False, data da ultima atualizacao. Filtros: status / tipo (UA/RTG) / pace_status (incl. "sem dados") / busca por nome/codigo. Fetch: 1 chamada a `/campanhas` + Promise.allSettled em `/{id}/metrics/latest` por campanha (opcao A; pra >20 campanhas pedir endpoint agregador no backend)
- `/media-sources` — **lista plana global** (link "Media Sources" na sidebar). Todas as campanhas do mes numa tabela unica, **uma linha por combinacao** (campanha × publisher × media source × evento/payout) — reproduz o fluxo antigo do Google Sheets. Colunas: Codigo, Campanha, Status, Publisher, Media source, Ativa, Evento, Payout (numero cru + Moeda em coluna propria), Cap. **Filtro multi-select por campanha** (vazio = todas) + busca por texto (publisher/media source/campanha/evento). **Exporta o conjunto FILTRADO COMPLETO** (nao so a pagina, nao ha paginacao): botao **CSV** (dialeto pt-BR — `;`, decimal virgula, BOM UTF-8, pra Excel pt-BR nao quebrar acento/numero) e **Copiar** (TSV pro clipboard, cola direto no Excel pra PROCV). Escopo POR MES (cada mes = snapshot). Consome `GET /campanhas/summary/flat-list?month=YYYY-MM` (tolerante: 404/rede → aviso "indisponivel", sem erro)
- `/fechamento` — **painel do fechamento do mes** (link "Fechamento" na sidebar). Seletor de mes (default: mes anterior ate o dia 10, senao corrente) + 1 chamada a `GET /campanhas/fechamento/status?month=`: por campanha mostra robo (ok/atrasado com data), PIDs do robo nao cadastrados (badge → bloco no detalhe da campanha), publishers sem valor, status do fechamento, spend final e NFs vinculadas ("NF 123 · receber", link pro NF conforme o tipo). Contadores no topo, filtro "So pendentes", pendentes primeiro; clique na linha abre o modal de fechamento. No detalhe da campanha, o bloco "PIDs do robo nao cadastrados" (`GET /campanhas/{id}/pids-nao-cadastrados`) deixa escolher o publisher (com sugestao da propria campanha em meses anteriores) e cadastrar via `POST /campanhas/publishers/{id}/media-sources`. 404 = "em implantacao"
- `/pagamentos` — **agregado por publisher no mes** (link "Pagamentos" na sidebar). Seletor de mes → lista de publishers com o **total a pagar** (soma do `spend_final` de TODAS as campanhas fechadas do mes, agrupado por moeda — nunca soma entre moedas), com **drill-down** por linha mostrando de quais campanhas veio cada parcela (codigo/nome + estado travado/fechado + valor). Base pra emissao da NF do publisher. Reaproveita o payout JA calculado pelo fechamento (cap, exclusao por pausa, excedente aprovado ja embutidos) — **nao recalcula** e **nunca aplica a partilha Wave** (o publisher recebe o valor cheio). Consome `GET /campanhas/fechamento/summary/publishers?month=YYYY-MM` (tolerante: 404/rede → aviso "indisponivel", sem erro)
- `/admin/papeis` — **admin-only** (item "Papeis" na sidebar so pra admin). Grade papel×permissao (toggles) consumindo `GET /perms/campanhas/matrix` e salvando via `PUT`. Coluna `admin` read-only (god-mode); demais papeis editaveis
- `/inicio-campanha` — **composer do e-mail de oferta/reinicio pros publishers** (item "Inicio Campanha" na sidebar, `Send`). v2 = so "quem recebe e quanto": campanha (busca, default mes atual) → **oferta somente leitura** (resumo do template + selo da origem + "Editar no cadastro da oferta" → `/campanhas/{id}?editar=1&secao=oferta-template`) → **selecao multipla de publishers** (checkboxes + "Selecionar todos") + modo unico pro lote (Nova oferta | Reinicio). Cada publisher vira um card com prefill proprio (`GET /campanhas/{id}/inicio/prefill`): destinatarios/CC (chips), **PO** (default = `template.po` da oferta, fallback PO vigente do publisher; editavel por publisher com "voltar ao padrao"), budget events (obrigatorio no reinicio, pre-preenchido com o do mes anterior), observacao. **af_prt fixo** da campanha (`af_prt` da resposta do oferta-template, fallback `campanhas.af_prt`), sem input. Preview ao vivo com abas por publisher (`lib/inicio-campanha.ts#buildCorpo`), assunto unico pro lote. Acoes por publisher: **Copiar e registrar** (`canal=copiar`) e **Abrir no e-mail** (`canal=mailto`); depois de registrado os botoes so copiam/abrem ("Registrar de novo" explicito). **Registrar todos** = 1 `POST /campanhas/{id}/envios` por publisher pendente, `canal=manual`, resultado por linha. Deep link `?campanha=<id>&publisher=<id>`.
- `/inicio-campanha/envios` — **acompanhamento de envios** (subitem na sidebar). `GET /campanhas/envios` com filtros (campanha, publisher via `supplier_id`, status, modo, periodo, busca), status inline (`PATCH /campanhas/envios/{id}/status`), drawer com o corpo gravado + nota de status. `disponivel:false`/rota ausente → "Em implantacao".

## RBAC (controle de acesso por papel)

A UI gateia acoes por **permissoes dinamicas por papel**, nao mais so por `isAdmin`:

- `lib/perms-context.tsx` (`PermsProvider`) carrega `GET /perms/campanhas/me` no boot e expoe `useCan()` → `can(key)` (admin sempre true).
- Keys: `campanhas.view_all`, `campanhas.create`, `campanhas.edit`, `campanhas.delete`, `campanhas.metrics_manual`.
- Gating: criar/duplicar → `create`; editar/pausar/despausar/toggle media source/fechamento → `edit`; metrics manual → `metrics_manual`; deletar → `delete`. A lista nao e escondida por `isAdmin` — papel `campanha` ve todas (backend resolve via `view_all`).
- Graceful degradation: se o backend de perms cair, fallback por `hub_role` (admin = tudo; campanha = view_all+create+edit).
- NAO mexe em `lib/auth-context.tsx` (replicado nos 5 apps) — o RBAC vive em arquivo proprio. Rotas `/perms/campanhas/*` sao do backend (subagente `tracker`).

## Modelo de dados (campanha)

- **Codigo CMP-NNN** gerado automaticamente por trigger no Postgres (`set_campanha_codigo`)
- **Periodo** (inicio/fim), **app/parceiro**, **plataforma**, **fluxo**
- **Financeiro**: budget + moeda BRL ou USD (moeda **da campanha** — todos os valores monetarios dos eventos usam essa moeda)
- **api_af**: `tipo` (`ua` | `rtg`), `budget_mode` (`total` | `per_event` | `per_platform`), `timezone`, `external_id` (= `product_name` no `config/apps.yaml` do api_af), `mmp` (`appsflyer` | `adjust`)
  - `budget_mode === 'per_platform'`: o budget total da campanha some e cada app (`campanhas_apps`) ganha seu proprio `budget_monthly` (obrigatorio > 0 por app)
- **Parceria Wave** (`parceria_wave`, default false): se Sim, a campanha entra no relatorio AppsFlyer enviado pro parceiro Wavesync (cron seg/qua/sex do api_af, `--only-wave`). Coluna "Wave" (Sim/Nao) na lista. Default Nao = nao vaza pro parceiro sem marcar
- **Coleta de dados** (`coleta_manual`, default false): `Manual` tira a campanha do `apps.yaml` (robo nao busca) e libera o form "Inserir metrics manualmente" mesmo em `mmp=appsflyer` (ex: campanha de parceiro so com input manual). O backend auto-calcula `spend_pace_pct`/`budget_used_pct` no `/metrics/manual` a partir do budget da campanha
- **Eventos pagos** (tabela filha `campanhas_eventos_pagos`): `nome` + `target_cpa` (= PO/CPA contratado pelo cliente) + `budget_monthly` (este so obrigatorio quando `budget_mode === 'per_event'`). **Sem payout** — o payout virou propriedade do publisher. Edicao do array faz replace (PATCH manda lista nova inteira)
- **Apps** (tabela filha `campanhas_apps`): N apps `{name, app_id, platform (android|ios), p360_enabled, only_primary_attribution, ordem}`. Replace total no PATCH
- **Publishers** (filhas `campanhas_publishers` + `campanhas_publisher_media_sources` + `campanhas_publisher_payouts`): cada publisher `{nome, media_sources, payouts: [{evento_nome, payout}], moeda, ordem}`. Em **LEITURA** as media sources vem como objetos `{id, name, active, deactivated_reason, deactivated_at, deactivated_registered_at}` (cada PID pode ser ativada/desativada com justificativa + `deactivated_at` = data EFETIVA da pausa, editavel/default hoje + `deactivated_registered_at` = registro automatico now(), read-only); em **GRAVACAO** (POST/PATCH) manda-se `string[]` de nomes — o backend reconcilia o estado (`active`/`reason`/`data`) por nome, entao editar a campanha nao zera os toggles. O payout (PO/repasse) e por evento, keyado por `evento_nome` (sobrevive ao replace dos eventos). A `moeda` (`BRL`/`USD`, default `USD`) e **por publisher** e aplica a todos os POs dele — independente da moeda da campanha. Replace total no PATCH. O toggle de media source NAO passa pelo form: vai por endpoint dedicado (ver abaixo), so na tela de detalhe
- **Template do e-mail de oferta** (`campanha_oferta_templates`, 1 por campanha, migration 084 + `po`): editado no **cadastro da campanha** (secao "E-mail de oferta (template)" do `components/campanha-form.tsx`, hook `useOfertaTemplate` em `components/oferta-template-section.tsx`). Campos: campaign_info, offer_name, vertical, model, attribution_model, geo, os, ideal_fraud_rate, payable_events, **po** (PO padrao da oferta), important_note, creative_links. Carrega de `GET /campanhas/{id}/oferta-template` (sem template proprio = pre-preenche com a heranca/sugestao, selo "salve pra fixar"); grava com `PUT` separado **depois** do POST/PATCH da campanha dar certo (nunca no payload da campanha). Edit so grava se o GET carregou e (alterou ou origem != proprio); create so grava se algum campo foi preenchido; erro (503 = migration pendente) vira toast informativo sem bloquear. O Inicio Campanha so le
- **Gestores** (tabela filha `campanhas_users`): N:N com users
- **Owner**: `campanhas.owner_id` (quem criou)
- **Metrics** (tabela filha `campanhas_metrics_daily`, alimentada pelo api_af): row por `(campanha_id, platform, report_date)` com `spend_actual`, `budget_monthly`, `spend_pace_pct`, `budget_used_pct`, `p360_event_rate`, `pa_false_rate`, `pace_status`

> Modelo antigo (ate 19/05) tinha `eventos_pagos` (so nome) + `campanhas_pos` (tabela paralela com numero + moeda). Refatorado em 22/05 — PO virou payout do evento. Em 26/05 evento ganhou `target_cpa` + `budget_monthly` e a campanha ganhou `tipo`/`budget_mode`/`timezone`/`external_id` + filhas `campanhas_apps` e `campanhas_media_sources`. Em 01/06 ganhou `parceria_wave` (relatorio Wavesync) e `coleta_manual` (fora do robo + input manual). Em 02/06 `campanhas_media_sources` foi substituida por **Publishers** (`campanhas_publishers` + media sources/payouts filhos): o `payout` saiu do evento e virou PO por evento dentro de cada publisher.

## URLs e infra

| | |
|---|---|
| Producao | https://campanhas.aeobr.com.br |
| Vercel project | caracol-campanhas |
| DNS | Cloudflare, modo **DNS only (nuvem cinza)**, CNAME `campanhas` → `cname.vercel-dns.com` |
| Backend | `tracker-caracol/backend/app/routes/campanhas.py` |

## Como rodar (local)

```bash
cp .env.example .env.local
# preencha as variaveis (so API e Hub — o app nao fala com o Supabase direto)
npm install
npm run dev
```

App em http://localhost:3000.

## Variaveis de ambiente

| Var | Descricao |
|---|---|
| `NEXT_PUBLIC_API_URL` | Base do backend (Tracker). Ex: `https://trk.aeobr.com.br`. O config concatena `/api/v1` se faltar. |
| `NEXT_PUBLIC_HUB_URL` | URL do Hub pra "voltar" e fallbacks. Ex: `https://app.aeobr.com.br` |
| `NEXT_PUBLIC_NF_URL` | Opcional. Base do app NF pros links de NF no `/fechamento`. Default `https://nf.aeobr.com.br` |

> `NEXT_PUBLIC_SUPABASE_URL`/`NEXT_PUBLIC_SUPABASE_ANON_KEY` foram removidas (2026-09-23): nenhum codigo as lia — todo acesso a dados passa pelo backend do Tracker. Se ainda estiverem setadas na Vercel, podem ser apagadas.

## CI

`.github/workflows/ci.yml` roda em push/PR pra `main`: `npm ci` + `npx tsc --noEmit`. Nao bloqueia o deploy da Vercel (que builda por conta propria) — serve de sinal no GitHub.

## Deploy

Vercel detecta o repo e builda em cada push pra `main`. Dominio `campanhas.aeobr.com.br` aponta pro projeto. **Framework Preset: Next.js** (importante — `Other` quebra silenciosamente).

Configurar na Vercel as mesmas env vars do `.env.example`, com `NEXT_PUBLIC_API_URL=https://trk.aeobr.com.br`.

## Backend

Vive no Tracker — qualquer rota nova em `/api/v1/campanhas/*` e trabalho do subagente `tracker`. Repo: https://github.com/epicchiotti2103/tracker-caracol.

Endpoints principais:
- `GET /api/v1/campanhas` — lista (cada item inclui `eventos_pagos`; **nao** traz `apps`/`publishers` — payload morto na listagem, so no detalhe)
- `GET /api/v1/campanhas/{id}` — detalhe completo (inclui `apps` + `publishers` + `paused_at`/`paused_registered_at`/`paused_reason`)
- `GET /api/v1/campanhas/{id}/publishers` — `{items, total}` dos publishers (substituiu o removido `/{id}/media-sources`). Cada media source vem como `{id, name, active, deactivated_reason, deactivated_at, deactivated_registered_at}`
- `PATCH /api/v1/campanhas/publishers/media-sources/{ms_id}` — ativa/desativa uma media source (PID). Body `{active, reason?, deactivated_at?}`: desativar EXIGE `reason` (400 se vazio) e aceita `deactivated_at` (data efetiva da pausa em ISO `YYYY-MM-DD`; se omitido o backend usa hoje), o `deactivated_registered_at` e gravado automaticamente (now()); reativar limpa `reason`+ambas as datas e aceita `effective_at` (data de retorno `YYYY-MM-DD`, default hoje; 400 se anterior a pausa) — o front pede via `DateOnlyModal` "Data de retorno". Usado pelo toggle na tela de detalhe (modal de justificativa obrigatoria + campo data da pausa)
- `POST /api/v1/campanhas` — cria. Body: campos da campanha + `eventos_pagos: [{nome, target_cpa?, budget_monthly?}]` + `apps: [{name, app_id, platform, p360_enabled, only_primary_attribution, ordem}]` + `publishers: [{nome, media_sources: [str], payouts: [{evento_nome, payout}], moeda}]` (`moeda` BRL/USD, default USD)
- `PATCH /api/v1/campanhas/{id}` — atualiza; arrays (`eventos_pagos`/`apps`/`publishers`) fazem replace total quando enviados. Se o payload remove PIDs existentes, responde `409 {detail:{message, pids_removidos:[{publisher_nome, media_source}]}}` a menos que venha `confirmar_remocao_pids: true` (form mostra modal de confirmacao). Aceita `expected_updated_at` (form manda o `updated_at` carregado): se a campanha mudou depois, `409 {detail:{code:"campanha_alterada"}}`. O form entao faz `GET /campanhas/{id}` e compara o conteudo com a base carregada (`lib/campanha-snapshot.ts`): igual -> reenvia o mesmo payload com o `updated_at` novo (1x); diferente -> modal com a lista do que mudou + "Recarregar (descarta)" / "Fechar e copiar minhas edicoes" (nunca forca). Media source nova (sem par na base) vai com `active` explicito (true na nova)
- `POST /api/v1/campanhas/{id}/pause` — pausa a campanha inteira (status → `pausada`). Body `{reason, paused_at?}` (`paused_at` = data efetiva ISO `YYYY-MM-DD`, default hoje; `paused_registered_at` gravado automatico). Botao "Pausar campanha" no detalhe abre modal motivo+data (`ReasonDateModal`)
- `POST /api/v1/campanhas/{id}/unpause` — reativa (status → `ativa`), limpa os 3 campos de pausa. Body `{ effective_at? }` (data efetiva da reativacao ISO `YYYY-MM-DD`, default hoje). Botao "Reativar campanha" no detalhe abre modal so-data (`DateOnlyModal`); registra a janela no pause-log
- `GET /api/v1/campanhas/{id}/status-windows?month=YYYY-MM` — janelas de pausa do mes `{ dias_ativos, dias_no_mes, pausas: [{ inicio, fim|null }] }`. Janela e `[inicio, fim)` (o dia da reativacao ja conta como ativo; `fim=null` = segue pausada no fim do mes); o endpoint NAO traz motivo. O mesmo objeto vem no campo `status_windows` do GET do fechamento. Exibido na secao "Historico de pausa" do detalhe (`PauseWindowsView`, via helper `lib/pause-windows.ts`). No **fechamento** o backend desconta as conversoes de dias pausados (spend ja liquido) e cada publisher traz `pausa_aplicada`/`realizado_qty_bruto`/`qty_excluida_pausa`/`spend_excluida_pausa` — o modal mostra "X conversoes excluidas por pausa" (ou "exclusao nao aplicada" se sem base diaria) via `PausaExclusaoInfo`
- `GET /api/v1/campanhas/publishers/media-sources/{ms_id}/status-log[?all_months=true]` — historico append-only de pausa/reativacao do PID (tabela `campanhas_media_source_status_log`, migration 077): `{..., active, log: [{action: pausa|reativacao, effective_at, reason, changed_by_name, registered_at, mes_referencia}]}`. Modal `MediaSourceStatusLogModal` (icone de historico em cada media source no detalhe, toggle "Todos os meses")
- `GET /api/v1/campanhas/{id}/media-sources/status-windows?month=YYYY-MM&only_paused=true` — janelas de pausa por PID no mes `{media_sources: [{publisher_nome, media_source_name, sem_data, dias_ativos|null, dias_no_mes, pausas[]}]}`. Secao "PIDs com pausa no mes" no detalhe + painel informativo no modal de fechamento (`components/media-source-pause-windows.tsx`). So exibicao. As duas rotas de log sao tolerantes: se falharem (500 antes da 077, 404) o front esconde secao/botoes
- `GET /api/v1/campanhas/{id}/fechamento` (aberto, tracker 450e8ef) — `publishers[].pausa_pid` + raiz `pausas_pid`: desconto dos eventos dos dias de PID pausado no valor sugerido. Modal mostra badge por publisher (`PausaPidBadge`, com memorial) e status por PID no painel de janelas (`components/pausa-pid-fechamento.tsx`). Travado nao traz os campos; nada e aplicado sozinho
- `GET /api/v1/audit?entidade=fechamento&entidade_id=<id da linha de campanhas_fechamento_mensal>` — historico de alteracoes `{items:[{id,acao,campo,valor_antes,valor_depois,user_email,created_at}], total, disponivel}` (desc). Botao "Historico" no rodape do modal de fechamento (so fechamento salvo; 403 esconde o botao; `disponivel:false` = "Historico em implantacao"), `components/historico-audit-modal.tsx`
- `DELETE /api/v1/campanhas/{id}` — exclui em cascata (remove eventos_pagos, apps, publishers e campanhas_users). Gateado por `campanhas.delete`. Botao "Excluir" no header do detalhe + acao de lixeira por item na lista, ambos com modal de confirmacao destrutiva
- `GET /api/v1/campanhas/{id}/metrics/latest` — snapshot mais recente por plataforma (`android`/`ios`/`consolidado`)
- `GET /api/v1/campanhas/{id}/metrics/history?days=N` — serie diaria (default 30, max 180). Usada pelo grafico de /desempenho
- Gestao de gestores: `GET/PUT /api/v1/campanhas/{id}/users`

## Helpers reaproveitados

Copiados do NF/Tracker — quando a duplicacao virar dor real, vale extrair pra `@caracol/ui`:

- `lib/api.ts` (fetch com Bearer e refresh automatico)
- `lib/auth-context.tsx` (**nao editar** sem alinhar com o orquestrador — replicado em N apps)
- `lib/toast-context.tsx`
- `lib/config.ts`
- `lib/format.ts` (`formatCurrency` + helpers PT-BR `formatNumberPtBr`/`parseNumberPtBr`/`blurFormatNumberPtBr`/`sanitizeNumberInput` usados nos inputs monetarios pra aceitar virgula)
- `lib/pace.ts` (helpers de cor/badge pro `pace_status` e taxas de fraude — usado pelas duas telas de desempenho)
- `lib/cache.ts` (**proprio do Campanhas**, nao replicado): `cachedFetch`/`invalidateCache` — camada de cache+dedupe LOCAL por cima do `apiFetch` (sem tocar no `apiFetch` compartilhado). Dedupa GETs in-flight iguais e cacheia por TTL em memoria de sessao; `months_available` usa TTL longo. Usado no boot pra cortar requests repetidas (`/hub/me/apps`, `months_available`, lista).
- `components/app-shell.tsx` (+ `components/sidebar.tsx`, propria do Campanhas), `components/status-badge.tsx`
