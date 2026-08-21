# Zen365 — Dashboard de Apostas

Extensão de navegador (Chrome/Edge, Manifest V3) que captura apostas confirmadas no bet365 e dashboard web que sincroniza o histórico na nuvem por conta.

## Funcionalidades Implementadas

### Extensão (Captura)

- **Captura automática de apostas abertas** — lê cards de "Em Aberto" via seletores DOM + React Fiber (betID, over/under, playerFromTeams)
- **Captura de apostas resolvidas** — detecta status (Ganhou/Perdeu/Volta/Cashout) via classes `myb-WinLossIndicator`
- **Reconciliação por sourceKey** — usa betID do React Fiber para deduplicar entre "Em Aberto" e "Resolvidas" sem perder apostas idênticas
- **Fila de mutações offline** — bets ficam em `chrome.storage.local` e sincronizam quando a conexão volta
- **Auto-switch de abas** — aba "Captura" alterna automaticamente entre "Em Aberto" e "Resolvidas" a cada 45s
- **Captura de saldo** — lê o saldo do header bet365 e sincroniza com o Supabase
- **Captura de nome de conta** — abre/fecha o popup de perfil para extrair o username (uma vez por sessão)
- **Controle de controller tab** — apenas a aba criada pela extensão faz auto-switch; abas manuais do usuário não são interferidas
- **Sincronização de abas** — mantém uma aba de "Minhas Apostas" disponível em segundo plano com intervalo configurável

### Dashboard Web

- **Autenticação** — login/cadastro com e-mail e senha via Supabase Auth
- **Dashboard principal** — cards de resumo (total apostado, ganhas, perdidas, pendentes, lucro/prejuízo)
- **Tabela de histórico** — todas as apostas com data, conta, evento, times, odd, valor, retorno, status, lucro
- **Filtros** — por período (hoje, hoje+ontem, últimos 7 dias, mês atual, mês específico), com seletor de mês/ano
- **Exclusão de apostas** — botão de delete por aposta
- **Limpar tudo** — exclusão em massa de todas as apostas

### Análise (5 Dimensões)

- **Eventos** — agrupa por confronto (Crystal Palace x Bayer 04), com lucro, ROI, win%, odd média, maior ganho/perda
- **Jogadores** — stats por jogador (Vito, Jose, etc.) filtrando apenas apostas de mercado de jogador
- **Jogador + Mercado** — combinação jogador × mercado (ex: Vito — Vitória, Jose — Over 2.5)
- **Mercados da Partida** — mercados que não dependem de jogador específico (Empate, Over/Under genérico, Partida - Gols)
- **Ligas** — stats por competição (GT League, Premier League, etc.)

### Classificação de Mercados (detectMarketType)

Taxonomia implementada para separar apostas de jogador vs. partida:

| Texto do Mercado | Classificação |
|---|---|
| "Time da Casa - Gols" | Jogador |
| "Time Visitante - Gols" | Jogador |
| "Vitória" + jogador | Jogador |
| "Vitória" sem jogador | Partida |
| "Partida - Gols" | Partida |
| "Resultado Final (Empate)" | Partida |
| "Resultado Final (Player)" | Jogador |
| Over/Under genérico | Partida |
| Empate/Dupla Chance/Handicap | Partida |

### Modal de Detalhes

- Clique em qualquer linha das tabelas de análise abre popup com todas as apostas daquela categoria
- Colunas: Data, Confronto, Mercado, Odd, Apostado, Retorno, Lucro, Status

### UI/UX

- Tema claro/escuro com toggle
- Design Apple-like (SFUIDisplay, border-radius, shadows)
- Responsivo (mobile-friendly)
- Tabs de navegação na análise
- Sort por colunas (clique no header)

## Arquitetura

```
apps/extension/       Extensão MV3 (coleta + sincronização)
apps/web/             Dashboard web Vite + React + TypeScript
packages/domain/      Contratos e validações compartilhadas (ESM, sem build)
supabase/migrations/  Schema, RLS e RPC
```

Fluxo de coleta:

```
content.js (página bet365)
  → messages ao service worker
  → cache local + fila de mutações (offline ok)
  → RPC autenticada apply_bet_mutations
  → pull dos dados canônicos da nuvem
  → dashboard web / dashboard da extensão
```

## Setup

### Requisitos

- Node.js ≥ 20
- Projeto no [Supabase](https://supabase.com)

### 1. Supabase

1. Crie um projeto no Supabase
2. Em **Authentication → URL Configuration**: `Site URL` = `http://localhost:5173`
3. Adicione `http://localhost:5173/auth/callback` em **Redirect URLs**
4. Aplique a migration (SQL Editor ou `supabase db push`)
5. Copie **Project URL** e **anon key** em Settings → API

### 2. Variáveis de ambiente

```bash
cp apps/extension/.env.example apps/extension/.env.local
cp apps/web/.env.example apps/web/.env.local
```

Preencha `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` e `VITE_WEB_APP_URL`.

### 3. Instalar e rodar

```bash
npm install
npm test                        # 44 testes do packages/domain
npm run dev:web                 # http://localhost:5173
npm run build:extension         # gera apps/extension/dist
```

### 4. Carregar extensão

1. Abra `chrome://extensions`
2. Ative **Modo do desenvolvedor**
3. **Carregar sem compactação** → selecione `apps/extension/dist`
4. Clique no ícone, faça login com sua conta Zen365
5. Ative a captura no dashboard

## Segurança

- Nunca armazenamos credenciais do bet365 — a extensão apenas lê a sessão logada
- Conta Zen365 (e-mail + senha) fica em `chrome.storage.local` (protegida)
- Content script não importa Supabase — tudo passa pelo service worker
- RLS no Supabase isola dados por conta
- `service_role` nunca é usada em clientes

## Comandos

| Comando | Descrição |
|---|---|
| `npm test` | Testes unitários do domain (44 testes) |
| `npm run build` | Build completo (domain + extension + web) |
| `npm run build:extension` | Build só da extensão |
| `npm run dev:web` | Dev server do dashboard |
| `npm run typecheck` | Typecheck do web |
