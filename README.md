# Zen365 — Dashboard de Apostas

Extensão de navegador (Chrome/Edge, Manifest V3) que captura apostas do bet365 e dashboard web que sincroniza o histórico na nuvem por conta.

## Funcionalidades

### Extensão (Captura)

- **Toggle único "Captura de apostas"** — abre/coloca em foco a aba bet365, inicia auto-switch e captura em um clique
- **Captura de apostas abertas** — lê cards via seletores DOM (`.myb-OpenBetItem`, `.myb-OpenBetParticipantBetBuilder`)
- **Captura de apostas resolvidas** — detecta status (Ganhou/Perdeu/Volta/Cashout) via classes `.myb-WinLossIndicator`
- **Tipos de aposta suportados:**
  - **Aposta simples** — seleção única com odd, mercado, times
  - **Múltipla (Dupla/Tripla/etc)** — vários jogos, participantes separados
  - **Criar Aposta (Bet Builder)** — múltiplas seleções dentro do mesmo jogo
- **Reconciliação por sourceKey** — deduplica entre "Em Aberto" e "Resolvidas"
- **Fila de mutações offline** — bets ficam em `chrome.storage.local` e sincronizam quando a conexão volta
- **Auto-switch de abas** — aba "Captura" alterna entre "Em Aberto" e "Resolvidas" a cada 45s
- **Captura de saldo** — lê o saldo do header bet365 via heurística DOM
- **Captura de nome de conta** — abre/fecha popup de perfil para extrair username
- **Controller tab isolada** — apenas aba criada pela extensão faz auto-switch

### Dashboard Web

- **Autenticação** — login/cadastro com e-mail e senha via Supabase Auth
- **Dashboard principal** — cards de resumo (total apostado, ganhas, perdidas, pendentes, lucro/prejuízo)
- **Tabela de histórico** — data, conta, evento, times, mercado, odd, valor, retorno, status, lucro
- **Edição de apostas** — modal com campos preenchidos para editar
- **Apostas manuais** — formulário para cadastrar apostas feitas fora do bet365
- **Filtros** — período (hoje, últimos 7 dias, mês, período customizado)
- **Exclusão** — individual e em massa
- **Gráficos** — lucro acumulado e volume apostado ao longo do tempo

### Análise (5 Dimensões)

- **Eventos** — agrupamento por confronto com lucro, ROI, win%, odd média
- **Jogadores** — stats por jogador (apenas mercados de jogador)
- **Jogador + Mercado** — combinação jogador x mercado
- **Mercados da Partida** — mercados genéricos (Empate, Over/Under, Partida - Gols)
- **Ligas** — stats por competição

### Classificação de Mercados

| Texto do Mercado | Classificação |
|---|---|
| "Partida - Gols" | Partida |
| "Time da Casa - Gols" | Jogador |
| "Time Visitante - Gols" | Jogador |
| "Vitória" + contexto jogador | Jogador |
| "Vitória" sem jogador | Partida |
| "Empate" / "Resultado Final (Empate)" | Partida |
| Over/Under genérico | Partida |

### Gerenciamento

- **Bankroll** — saldo inicial, valor por aposta, meta de lucro
- **Saldo por conta** — rastreamento de saldo bet365 por conta de usuário
- **Configurações** — persistidas em `localStorage` com fallback Supabase (não-bloqueante)

### UI/UX

- Tema claro/escuro com toggle
- Design Apple-like (SFUIDisplay, border-radius, shadows)
- Responsivo (mobile-friendly)
- Sort por colunas (clique no header)
- Tooltips em apostas múltiplas (Times e Mercados)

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
  → extrai bets via DOM + seletores myb-*
  → envia ao service worker via chrome.runtime.sendMessage
  → cache local (chrome.storage.local) + fila de mutações
  → RPC autenticada apply_bet_mutations → Supabase
  → pull dos dados canônicos da nuvem
  → dashboard web / dashboard da extensão
```

## Setup

### Requisitos

- Node.js >= 20
- Projeto no [Supabase](https://supabase.com)

### 1. Supabase

1. Crie um projeto no Supabase
2. Em **Authentication > URL Configuration**: `Site URL` = `http://localhost:5173`
3. Adicione `http://localhost:5173/auth/callback` em **Redirect URLs**
4. Aplique as migrations no SQL Editor (todas na ordem cronológica)
5. Copie **Project URL** e **anon key** em Settings > API

### 2. Variáveis de ambiente

```bash
cp apps/extension/.env.example apps/extension/.env.local
cp apps/web/.env.example apps/web/.env.local
```

Preencha `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` e `VITE_WEB_APP_URL`.

### 3. Instalar e rodar

```bash
npm install
npm test                        # testes do packages/domain
npm run dev:web                 # http://localhost:5173
npm run build:extension         # gera apps/extension/dist
```

### 4. Carregar extensão

1. Abra `chrome://extensions`
2. Ative **Modo do desenvolvedor**
3. **Carregar sem compactação** > selecione `apps/extension/dist`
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
| `npm test` | Testes unitários do domain |
| `npm run build` | Build completo (domain + extension + web) |
| `npm run build:extension` | Build só da extensão |
| `npm run dev:web` | Dev server do dashboard |
| `npm run typecheck` | Typecheck do web |
