import { getAuthState, getSupabase, refreshSessionIfNeeded, signIn, signOut, signUp } from './src/auth.js';
import { WEB_APP_URL } from './src/config.js';
import { clearAccountCache, enqueueArchive, enqueueUpsert, enqueueUpsertAccountBalance, getBets, getSyncState, importLegacyBets, saveBets } from './src/bet-cache.js';
import { syncNow } from './src/sync-engine.js';

const DEFAULT_OPEN_BETS_URL = 'https://www.bet365.bet.br/#/MB/UB';
const CLOUD_SYNC_ALARM = 'zen365-cloud-sync';
const BET365_URL_PATTERNS = ['*://*.bet365.com/*', '*://*.bet365.bet.br/*', '*://*.bet365.net/*'];
let lastControllerTabOpenedAt = 0;
let controllerTabId = null;
let controllerBootingAt = 0;

console.log('[Zen365] Service worker loaded at', new Date().toISOString());

// ── Notificações ─────────────────────────────────────────────────────────────
const DEFAULT_NOTIFICATIONS = {
  notificationsEnabled: false,
  notifyOnGreen: true,
  notifyOnLoss: true,
  notifyOnBetPlaced: true,
  notifyOnDailyGoal: true,
  notifyOnLossLimit: true,
  dailyGoal: null,
  perAccountLimits: true,
  dailyLossLimit: 200,
};

async function getNotificationSettings() {
  try {
    // Tentar cache local primeiro
    const raw = await chrome.storage.local.get('zen365-notification-settings');
    const cached = { ...DEFAULT_NOTIFICATIONS, ...raw['zen365-notification-settings'] };
    // Se notificationsEnabled está true no cache, usar direto
    if (cached.notificationsEnabled) return cached;
    // Se não, tentar buscar do Supabase
    try {
      const session = await refreshSessionIfNeeded();
      if (session) {
        const { data: sd } = await getSupabase()
          .from('user_management_settings')
          .select('notifications_enabled,notify_on_green,notify_on_loss,notify_on_bet_placed,notify_on_daily_goal,notify_on_loss_limit,daily_goal,per_account_limits,daily_loss_limit')
          .single();
        if (sd) {
          const settings = {
            notificationsEnabled: sd.notifications_enabled ?? false,
            notifyOnGreen: sd.notify_on_green ?? true,
            notifyOnLoss: sd.notify_on_loss ?? true,
            notifyOnBetPlaced: sd.notify_on_bet_placed ?? true,
            notifyOnDailyGoal: sd.notify_on_daily_goal ?? true,
            notifyOnLossLimit: sd.notify_on_loss_limit ?? true,
            dailyGoal: sd.daily_goal ?? null,
            perAccountLimits: sd.per_account_limits ?? true,
            dailyLossLimit: sd.daily_loss_limit ?? 200,
          };
          await chrome.storage.local.set({ 'zen365-notification-settings': settings });
          console.log('[Zen365 Notify] fetched from Supabase:', settings.notificationsEnabled);
          return settings;
        }
      }
    } catch (_) {}
    return cached;
  } catch (_) {
    return DEFAULT_NOTIFICATIONS;
  }
}

function notify(title, message) {
  try {
    chrome.notifications.create(`zen365-${Date.now()}`, {
      type: 'basic',
      iconUrl: 'assets/icons/icone-logo.png',
      title,
      message,
    });
  } catch (_) {}
}

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

async function checkDailyLimits(betAccount) {
  const settings = await getNotificationSettings();
  console.log('[Zen365 Notify] checkDailyLimits - enabled:', settings.notificationsEnabled, 'account:', betAccount, 'perAccount:', settings.perAccountLimits);
  if (!settings.notificationsEnabled) return;
  const bets = await getBets();
  const today = todayKey();
  const resolvedToday = bets.filter((b) =>
    b.status !== 'pending' && b.timestamp && b.timestamp.slice(0, 10) === today
  );
  const scope = settings.perAccountLimits && betAccount ? betAccount : 'Todas as contas';
  const scoped = settings.perAccountLimits && betAccount
    ? resolvedToday.filter((b) => b.account === betAccount)
    : resolvedToday;
  let totalProfit = 0;
  let totalLoss = 0;
  for (const b of scoped) {
    if (b.status === 'won' || b.status === 'cashout') totalProfit += (b.actualReturn ?? b.potentialReturn ?? 0) - b.stake;
    else if (b.status === 'lost') { totalProfit -= b.stake; totalLoss += b.stake; }
  }
  if (settings.notifyOnDailyGoal && settings.dailyGoal && totalProfit >= settings.dailyGoal) {
    const key = `zen365-goal-${today}-${scope}`;
    const data = await chrome.storage.local.get(key);
    if (!data[key]) {
      await chrome.storage.local.set({ [key]: true });
      notify('Meta diária atingida!', `${scope}: lucro R$ ${totalProfit.toFixed(2)} (meta: R$ ${settings.dailyGoal.toFixed(2)})`);
    }
  }
  if (settings.notifyOnLossLimit && settings.dailyLossLimit && totalLoss >= settings.dailyLossLimit) {
    const key = `zen365-loss-${today}-${scope}`;
    const data = await chrome.storage.local.get(key);
    if (!data[key]) {
      await chrome.storage.local.set({ [key]: true });
      notify('Limite de perda atingido!', `${scope}: perda R$ ${totalLoss.toFixed(2)} (limite: R$ ${settings.dailyLossLimit.toFixed(2)})`);
    }
  }
}

function isBet365Sender(sender) {
  try {
    const url = new URL(sender.tab?.url || '');
    return ['bet365.com', 'bet365.bet.br', 'bet365.net'].some((domain) =>
      url.hostname === domain || url.hostname.endsWith(`.${domain}`)
    );
  } catch {
    return false;
  }
}

async function captureEnabled() {
  const [{ active }, auth] = await Promise.all([chrome.storage.sync.get(['active']), getAuthState()]);
  return Boolean(active && auth.authenticated);
}

async function persistCheckTime(now, next) {
  await chrome.storage.local.set({ lastCheckTime: now, nextCheckTime: next });
}

async function queueAndSync(work) {
  const result = await work();
  if (result) void syncNow();
  return result;
}

// Fila de reconciliação: o background.js é a ÚNICA instância compartilhada
// por TODAS as abas (a aba de sincronização em segundo plano e qualquer aba
// que o usuário abra manualmente no bet365 rodam content.js em paralelo,
// cada uma sem saber da outra). Se cada aba decidisse "isso é novo" por
// conta própria, duas abas podiam ler a mesma contagem ao mesmo tempo e
// ambas criarem uma pendente pro mesmo card — foi exatamente isso que
// causou duplicatas mesmo com a trava por aba. Por isso a decisão de
// "quantas pendentes criar" agora acontece AQUI, numa fila que processa uma
// reconciliação por vez, venha ela de qual aba for.
let reconcileChain = Promise.resolve();

function reconcileOpenBets(candidates) {
  const run = reconcileChain.then(() => reconcileOpenBetsLocked(candidates));
  reconcileChain = run.then(() => undefined, () => undefined);
  return run;
}

async function reconcileOpenBetsLocked(candidates) {
  if (!(await captureEnabled())) return { ok: false, reason: 'capture_disabled' };
  if (!Array.isArray(candidates) || !candidates.length) return { ok: true, created: 0 };

  const bets = await getBets();

  // Dedup por sourceKey: se já temos um pendente com o mesmo sourceKey
  // (betID real do React fiber), não cria de novo. Duas apostas idênticas
  // (mesmo confronto, mesma odd, mesmo valor) têm o MESMO fingerprint mas
  // sourceKeys DIFERENTES — cada uma tem seu próprio betID no React.
  // Usar sourceKey como chave de dedup garante que AMBAS sejam criadas.
  const pendingSourceKeys = new Set(
    bets.filter((b) => b.status === 'pending' && b.sourceKey).map((b) => b.sourceKey)
  );

  const toCreate = [];
  for (const candidate of candidates) {
    // Pula se já existe pendente com mesmo sourceKey
    if (candidate.sourceKey && pendingSourceKeys.has(candidate.sourceKey)) continue;

    toCreate.push({
      ...candidate,
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      status: 'pending',
      profit: null,
    });

    // Marca como pendente pra não criar duplicata na mesma leva
    if (candidate.sourceKey) pendingSourceKeys.add(candidate.sourceKey);
  }

  for (const bet of toCreate) {
    await queueAndSync(() => enqueueUpsert({ ...bet, sourceKey: bet.sourceKey || bet.id }));
  }
  return { ok: true, created: toCreate.length };
}

async function handleNewBet(bet) {
  if (!(await captureEnabled())) return { ok: false, reason: 'capture_disabled' };
  const fingerprint = bet.fingerprint || `${bet.selection}|${bet.stake}|${bet.odds}`;
  await queueAndSync(() => enqueueUpsert({ ...bet, fingerprint, sourceKey: bet.sourceKey || bet.id }));
  const ns = await getNotificationSettings();
  console.log('[Zen365 Notify] handleNewBet - enabled:', ns.notificationsEnabled, 'betPlaced:', ns.notifyOnBetPlaced);
  if (ns.notificationsEnabled && ns.notifyOnBetPlaced) {
    const label = bet.isMultiple ? 'Múltipla' : (bet.selection || 'Aposta');
    const detail = bet.team1 && bet.team2 ? `${bet.team1} x ${bet.team2}` : (bet.event || '');
    notify('Nova aposta capturada', `${label}${detail ? ' — ' + detail : ''} | Odd: ${bet.odds} | R$ ${Number(bet.stake).toFixed(2)}`);
  }
  return { ok: true, duplicate: false };
}

async function handleSettledBet(message) {
  if (!(await captureEnabled())) return { ok: false, reason: 'capture_disabled' };
  const normalize = (value) => (value || '').toLowerCase().replace(/[^a-z0-9à-ú]/gi, '');
  const settledDescription = normalize(message.marketHint);
  const settledTeam1 = normalize(message.team1);
  const settledTeam2 = normalize(message.team2);
  const hasFixture = Boolean(settledTeam1 && settledTeam2);
  const settledOdds = Number(message.odds);
  const hasOdds = Number.isFinite(settledOdds);

  const allBets = await getBets();
  const sameStake = allBets.filter((bet) => bet.status === 'pending' && Math.abs(bet.stake - message.stake) < 0.01);

  // Nível 0 (mais forte): sourceKey direto. O sourceKey é o betID real do
  // React fiber — o mesmo ID aparece no card "Em Aberto" e no "Resolvidas".
  // Se o settled bet tem um sourceKey que bate com um pendente, é match
  // direto, sem precisar olhar confronto/odd/stake.
  if (message.sourceKey) {
    const directMatch = sameStake.find((bet) => bet.sourceKey === message.sourceKey);
    if (directMatch) {
      const actualReturn = message.actualReturn ?? (message.status === 'lost' ? 0 : message.status === 'void' ? directMatch.stake : directMatch.potentialReturn);
      await queueAndSync(() => enqueueUpsert({ ...directMatch, status: message.status, actualReturn }, { source: directMatch.source || 'extension', statusSource: 'scraped' }));
      return { ok: true };
    }
  }

  // Todas as pendentes que têm o mesmo confronto (em qualquer ordem), sem
  // olhar a odd ainda. Times que se enfrentam em rodadas seguidas (revanches,
  // comuns em ligas rápidas de e-sports) aparecem aqui mais de uma vez, cada
  // rodada com odd diferente — por isso a odd é obrigatória pra desempatar
  // quando isso acontece.
  const fixtureMatches = hasFixture
    ? sameStake.filter((bet) => {
        const t1 = normalize(bet.team1);
        const t2 = normalize(bet.team2);
        return (t1 === settledTeam1 && t2 === settledTeam2) || (t1 === settledTeam2 && t2 === settledTeam1);
      })
    : [];

  let candidates = [];

  // Nível 1 (mais forte): confronto bate (em qualquer ordem) + odd bate.
  if (hasFixture && hasOdds) {
    candidates = fixtureMatches.filter((bet) => {
      const betOdds = Number(bet.odds);
      return Number.isFinite(betOdds) && Math.abs(betOdds - settledOdds) < 0.005;
    });
  }

  // Nível 2: confronto bate mas a odd não veio ou não bateu com nenhuma
  // pendente. Só é seguro aplicar se existir EXATAMENTE UMA pendente com
  // esse confronto — havendo revanches (2+ pendentes do mesmo confronto),
  // não dá pra saber qual delas terminou sem a odd, então não arriscamos
  // (a aposta continua "Pendente" até resolver com dados mais claros).
  if (!candidates.length && hasFixture && fixtureMatches.length === 1) {
    candidates = fixtureMatches;
  }

  // Nível 3: sem dado de confronto no evento resolvido (falha pontual de
  // extração daquele card específico, ou aposta bem antiga salva antes de
  // capturarmos team1/team2) — cai no texto da seleção. MAS só é seguro se
  // a PRÓPRIA pendente também não tiver confronto salvo: se ela já tem
  // team1/team2 (praticamente todas, desde que passamos a capturar isso),
  // casar só pelo nome do jogador é arriscado — pode pegar o resultado de
  // OUTRO jogo do mesmo jogador. Nesse caso, melhor deixar Pendente do que
  // arriscar aplicar o resultado errado.
  if (!candidates.length && !hasFixture) {
    const textMatches = sameStake.filter((bet) => {
      if (bet.team1 || bet.team2) return false;
      const event = normalize(bet.event);
      return event && settledDescription && (event === settledDescription || event.includes(settledDescription) || settledDescription.includes(event));
    });
    if (textMatches.length === 1) candidates = textMatches;
  }

  if (!candidates.length) return { ok: false, reason: 'no_confident_match' };

  // Se ainda sobrar mais de uma (duplicata exata: mesmo confronto, mesma
  // odd, mesmo valor, ao mesmo tempo), desempata pela mais ANTIGA —
  // partidas contra o mesmo adversário rodam em sequência, não em
  // paralelo, então a capturada primeiro tende a terminar primeiro.
  const target = candidates.length === 1
    ? candidates[0]
    : [...candidates].sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp))[0];

  const actualReturn = message.actualReturn ?? (message.status === 'lost' ? 0 : message.status === 'void' ? target.stake : target.potentialReturn);
  await queueAndSync(() => enqueueUpsert({ ...target, status: message.status, actualReturn }, { source: target.source || 'extension', statusSource: 'scraped' }));
  await notifySettled(target, message.status, actualReturn);
  return { ok: true };
}

async function handleManualStatus({ id, status, actualReturn }) {
  const target = (await getBets()).find((bet) => bet.id === id);
  if (!target) return { ok: false, reason: 'not_found' };
  const resolvedReturn = actualReturn ?? (status === 'won' || status === 'cashout' ? target.potentialReturn : status === 'void' ? target.stake : status === 'lost' ? 0 : null);
  await queueAndSync(() => enqueueUpsert({ ...target, status, actualReturn: resolvedReturn }, { source: target.source || 'extension', statusSource: 'manual' }));
  await notifySettled(target, status, resolvedReturn);
  return { ok: true };
}

async function notifySettled(bet, status, actualReturn) {
  const ns = await getNotificationSettings();
  console.log('[Zen365 Notify] notifySettled - enabled:', ns.notificationsEnabled, 'status:', status, 'green:', ns.notifyOnGreen, 'loss:', ns.notifyOnLoss);
  if (!ns.notificationsEnabled) return;
  const label = bet.isMultiple ? 'Múltipla' : (bet.selection || 'Aposta');
  const detail = bet.team1 && bet.team2 ? `${bet.team1} x ${bet.team2}` : (bet.event || '');
  const profit = (actualReturn ?? 0) - bet.stake;
  if (status === 'won' || status === 'cashout') {
    if (ns.notifyOnGreen) {
      notify('GREEN!', `${label}${detail ? ' — ' + detail : ''} | Lucro: R$ ${profit.toFixed(2)}`);
    }
  } else if (status === 'lost') {
    if (ns.notifyOnLoss) {
      notify('Perdeu', `${label}${detail ? ' — ' + detail : ''} | Perda: R$ ${bet.stake.toFixed(2)}`);
    }
  }
  await checkDailyLimits(bet.account);
}

async function handleAccountBalance(message) {
  if (!(await captureEnabled())) return { ok: false, reason: 'capture_disabled' };
  if (!message?.account || !Number.isFinite(message.balance)) return { ok: false, reason: 'invalid_payload' };
  await queueAndSync(() => enqueueUpsertAccountBalance(message.account, Number(message.balance), message.capturedAt || new Date().toISOString()));
  return { ok: true };
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    try {
      const contentMessage = ['NEW_BET', 'UPDATE_BET_STATUS', 'GET_CAPTURE_STATE', 'REPORT_CHECK_TIME', 'RECONCILE_OPEN_BETS', 'UPDATE_ACCOUNT_BALANCE'].includes(message.type);
      if (contentMessage && !isBet365Sender(sender)) throw new Error('Origem não autorizada.');

      switch (message.type) {
        case 'GET_CAPTURE_STATE':
          sendResponse({ active: await captureEnabled() });
          break;
        case 'RECONCILE_OPEN_BETS':
          sendResponse(await reconcileOpenBets(message.candidates));
          break;
        case 'REPORT_CHECK_TIME':
          await persistCheckTime(message.now, message.next);
          sendResponse({ ok: true });
          break;
        case 'NEW_BET':
          sendResponse(await handleNewBet(message.bet));
          break;
        case 'UPDATE_BET_STATUS':
          sendResponse(await handleSettledBet(message));
          break;
        case 'MANUAL_SET_STATUS':
          sendResponse(await handleManualStatus(message));
          break;
        case 'UPDATE_ACCOUNT_BALANCE':
          sendResponse(await handleAccountBalance(message));
          break;
        case 'DELETE_BET':
          sendResponse({ ok: await queueAndSync(() => enqueueArchive(message.id)) });
          break;
        case 'CLEAR_ALL': {
          const bets = await getBets();
          await Promise.all(bets.map((bet) => enqueueArchive(bet.id)));
          void syncNow();
          sendResponse({ ok: true });
          break;
        }
        case 'CLEAR_BET_CACHE': {
          await clearAccountCache();
          sendResponse({ ok: true });
          break;
        }
        case 'GET_BETS':
          sendResponse({ bets: await getBets() });
          break;
        case 'GET_AUTH_STATE':
          sendResponse(await getAuthState());
          break;
        case 'AUTH_SIGN_UP':
          sendResponse(await signUp(message.email, message.password));
          break;
        case 'AUTH_SIGN_IN': {
          const result = await signIn(message.email, message.password);
          await importLegacyBets(result.userId);
          void syncNow();
          sendResponse({ ok: true, ...result });
          break;
        }
        case 'AUTH_SIGN_OUT':
          await clearAccountCache();
          await signOut();
          await chrome.storage.sync.set({ active: false });
          sendResponse({ ok: true });
          break;
        case 'GET_SYNC_STATE':
          sendResponse(await getSyncState());
          break;
        case 'SYNC_NOW':
          sendResponse(await syncNow());
          break;
        case 'OPEN_WEB_DASHBOARD':
          if (!WEB_APP_URL) throw new Error('A URL do dashboard web não foi configurada.');
          await chrome.tabs.create({ url: WEB_APP_URL, active: true });
          sendResponse({ ok: true });
          break;
        case 'OPEN_CONTROLLER_TAB':
          await openControllerTab({ active: true });
          sendResponse({ ok: true });
          break;
        case 'GET_CONTROLLER_STATUS':
          sendResponse({ ok: true, timestamp: lastControllerTabOpenedAt });
          break;
        default:
          throw new Error('Mensagem desconhecida.');
      }
    } catch (error) {
      sendResponse({ ok: false, error: error instanceof Error ? error.message : 'Erro inesperado.' });
    }
  })();
  return true;
});

// O clique no ícone agora abre popup.html (default_popup no manifest) em vez
// de disparar chrome.action.onClicked, então essa aba não é mais aberta
// automaticamente aqui — o botão "Abrir dashboard completo" dentro do
// popup.js é quem cuida disso.

async function initControllerTabId() {
  const stored = await chrome.storage.local.get(['controllerTabId']);
  if (stored.controllerTabId) {
    try {
      const tab = await chrome.tabs.get(stored.controllerTabId);
      if (tab) controllerTabId = stored.controllerTabId;
    } catch (_) {
      await chrome.storage.local.remove(['controllerTabId']);
    }
  }
}

async function ensurePersistentTabs({ active = false } = {}) {
  // NÃO checa captureEnabled aqui — a ação do usuário de ativar captura
  // precisa abrir/focar uma aba SEM depender do estado de auth.
  const { openBetsUrl } = await chrome.storage.sync.get(['openBetsUrl']);
  await openControllerTab({ active, url: openBetsUrl || DEFAULT_OPEN_BETS_URL });
}

async function openControllerTab(opts = {}) {
  if (controllerBootingAt) return;

  const targetUrl = opts.url || DEFAULT_OPEN_BETS_URL;
  const focusWindow = opts.active !== false;

  // 1) Se já temos um controllerTabId válido, reusa-o
  if (controllerTabId !== null) {
    try {
      const tab = await chrome.tabs.get(controllerTabId);
      if (tab && tab.url && /bet365\.(com|bet\.br|net)/.test(tab.url)) {
        if (!tab.url.includes('#/MB/')) {
          await chrome.tabs.update(tab.id, { url: targetUrl, active: focusWindow });
        } else if (focusWindow) {
          await chrome.tabs.update(tab.id, { active: true });
          if (tab.windowId) await chrome.windows.update(tab.windowId, { focused: true });
        }
        lastControllerTabOpenedAt = Date.now();
        void sendControllerFlag(controllerTabId);
        return tab;
      }
    } catch (_) {}
    controllerTabId = null;
    await chrome.storage.local.remove(['controllerTabId']);
  }

  // 2) Procura qualquer aba bet365 já aberta — usa a primeira encontrada
  try {
    const allBet365Tabs = await chrome.tabs.query({ url: BET365_URL_PATTERNS });
    if (allBet365Tabs.length > 0) {
      const existing = allBet365Tabs[0];
      controllerTabId = existing.id;
      await chrome.storage.local.set({ controllerTabId: existing.id });
      if (!existing.url?.includes('#/MB/')) {
        await chrome.tabs.update(existing.id, { url: targetUrl, active: focusWindow });
      } else if (focusWindow) {
        await chrome.tabs.update(existing.id, { active: true });
        if (existing.windowId) await chrome.windows.update(existing.windowId, { focused: true });
      }
      lastControllerTabOpenedAt = Date.now();
      void sendControllerFlag(existing.id);
      return existing;
    }
  } catch (_) {}

  // 3) Nenhuma aba bet365 aberta — cria uma nova (visível)
  controllerBootingAt = Date.now();
  try {
    const tab = await chrome.tabs.create({ url: targetUrl, active: focusWindow });
    controllerTabId = tab.id;
    await chrome.storage.local.set({ controllerTabId: tab.id });
    lastControllerTabOpenedAt = Date.now();
    void sendControllerFlag(tab.id);
    return tab;
  } catch (error) {
    console.error('[Zen365] Failed to create controller tab:', error);
    return null;
  } finally {
    controllerBootingAt = 0;
  }
}

async function stopControllerTabs() {
  // Envia UNSET_CONTROLLER_TAB para todas as abas bet365 (se houver)
  try {
    const tabs = await chrome.tabs.query({ url: BET365_URL_PATTERNS });
    for (const tab of tabs) {
      chrome.tabs.sendMessage(tab.id, { type: 'UNSET_CONTROLLER_TAB' }, () => void chrome.runtime.lastError);
    }
  } catch (_) {}
  controllerTabId = null;
  controllerBootingAt = 0;
  await chrome.storage.local.remove(['controllerTabId']);
  lastControllerTabOpenedAt = 0;
}

async function sendControllerFlag(tabId) {
  // O content.js do bet365 demora pra registrar o listener (a página MB/UB
  // é pesada e a hidratação React leva um tempo). Mandar uma única vez
  // falha com "Receiving end does not exist" durante o boot normal, então
  // ficamos reenviando com backoff até o content responder, ou até a aba
  // deixar de existir. O conteúdo é idempotente — várias chegadas do flag
  // só reforçam que ESTA aba continua sendo "the controller".
  const delays = [500, 1500, 2500, 3500, 5000, 5000, 5000]; // ~23s no total
  for (const delay of delays) {
    await new Promise((r) => setTimeout(r, delay));
    try {
      await chrome.tabs.get(tabId);
    } catch (_) {
      return;
    }
    const delivered = await new Promise((resolve) => {
      chrome.tabs.sendMessage(tabId, { type: 'SET_CONTROLLER_TAB' }, () => {
        resolve(!chrome.runtime.lastError);
      });
    });
    if (delivered) return;
  }
}

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === CLOUD_SYNC_ALARM) await syncNow();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'sync') return;
  if (changes.active) {
    if (changes.active.newValue === true) {
      // Ativação pelo usuário: sempre foca/cria uma aba visível
      void ensurePersistentTabs({ active: true });
    } else if (changes.active.newValue === false) {
      void stopControllerTabs();
    }
  }
  if (changes.openBetsUrl) void ensurePersistentTabs({ active: false });
});

chrome.tabs.onRemoved.addListener(async (tabId) => {
  if (tabId === controllerTabId) {
    controllerTabId = null;
    await chrome.storage.local.remove(['controllerTabId']);
  }
});

async function initialize() {
  await initControllerTabId();
  await chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
  chrome.alarms.create(CLOUD_SYNC_ALARM, { periodInMinutes: 1 });
  await ensurePersistentTabs();
  void syncNow();
}

chrome.runtime.onInstalled.addListener(() => { void initialize(); });
chrome.runtime.onStartup.addListener(() => { void initialize(); });

