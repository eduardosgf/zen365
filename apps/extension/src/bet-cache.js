import { createMutation, normalizeBet } from '@zen365/domain';

export const STORAGE_KEY = 'bets';
export const OUTBOX_KEY = 'betSyncOutbox';
export const SYNC_STATE_KEY = 'betSyncState';
export const INSTALLATION_ID_KEY = 'extensionInstallationId';
export const LEGACY_MIGRATION_KEY = 'legacyMigrationState';
export const CACHE_OWNER_KEY = 'betCacheOwnerId';
export const CONFLICTS_KEY = 'betSyncConflicts';
export const ACCOUNT_BALANCE_KEY = 'accountBalances';
export const ACCOUNT_BALANCE_OUTBOX_KEY = 'accountBalanceOutbox';

export async function getBets() {
  const result = await chrome.storage.local.get([STORAGE_KEY]);
  return result[STORAGE_KEY] || [];
}

export async function saveBets(bets) {
  await chrome.storage.local.set({ [STORAGE_KEY]: bets });
}

export async function getOutbox() {
  const result = await chrome.storage.local.get([OUTBOX_KEY]);
  return result[OUTBOX_KEY] || [];
}

export async function getSyncState() {
  const result = await chrome.storage.local.get([SYNC_STATE_KEY]);
  return result[SYNC_STATE_KEY] || { status: 'idle', pendingCount: 0, lastSyncedAt: null, lastError: null };
}

export async function saveSyncState(state) {
  await chrome.storage.local.set({ [SYNC_STATE_KEY]: state });
}

export async function getInstallationId() {
  const stored = await chrome.storage.local.get([INSTALLATION_ID_KEY]);
  if (stored[INSTALLATION_ID_KEY]) return stored[INSTALLATION_ID_KEY];
  const id = crypto.randomUUID();
  await chrome.storage.local.set({ [INSTALLATION_ID_KEY]: id });
  return id;
}

export async function enqueueUpsert(input, { source = 'extension', statusSource = 'scraped' } = {}) {
  const installationId = await getInstallationId();
  const bet = normalizeBet({ ...input, statusSource });
  const bets = await getBets();
  const index = bets.findIndex((item) => item.id === bet.id);
  const next = { ...bet, source, sourceInstallationId: installationId };
  if (index >= 0) bets[index] = next;
  else bets.unshift(next);
  await saveBets(bets);

  const outbox = await getOutbox();
  outbox.push(createMutation('upsert', next));
  await chrome.storage.local.set({ [OUTBOX_KEY]: outbox });
  await saveSyncState({ ...(await getSyncState()), status: 'pending', pendingCount: outbox.length, lastError: null });
  return next;
}

export async function enqueueArchive(id) {
  const bets = await getBets();
  const target = bets.find((bet) => bet.id === id);
  if (!target) return false;
  await saveBets(bets.filter((bet) => bet.id !== id));
  const outbox = await getOutbox();
  outbox.push(createMutation('archive', target));
  await chrome.storage.local.set({ [OUTBOX_KEY]: outbox });
  await saveSyncState({ ...(await getSyncState()), status: 'pending', pendingCount: outbox.length, lastError: null });
  return true;
}

// A conta mudou: limpa o cache, a fila offline e o estado de sincronização
// para que o próximo usuário no mesmo navegador nunca veja ou herde apostas
// de outra conta. O número de instalação e o marcador de migração legada são
// do dispositivo e permanecem.
export async function clearAccountCache() {
  await chrome.storage.local.remove([STORAGE_KEY, OUTBOX_KEY, SYNC_STATE_KEY, CONFLICTS_KEY]);
  await saveSyncState({ status: 'idle', pendingCount: 0, lastSyncedAt: null, lastError: null });
}

export async function importLegacyBets(ownerId) {
  const state = await chrome.storage.local.get([LEGACY_MIGRATION_KEY]);
  if (state[LEGACY_MIGRATION_KEY]?.ownerId === ownerId) return;
  const bets = await getBets();
  const legacy = bets.filter((bet) => !bet.sourceKey);
  if (legacy.length) {
    const normalized = [];
    for (const bet of legacy) normalized.push(await enqueueUpsert({ ...bet, sourceKey: bet.fingerprint || bet.id }, { source: 'legacy_import', statusSource: bet.statusSource || 'scraped' }));
    await saveBets([...bets.filter((bet) => bet.sourceKey), ...normalized]);
  }
  await chrome.storage.local.set({ [LEGACY_MIGRATION_KEY]: { ownerId, importedAt: new Date().toISOString() } });
}

// ── Saldos por conta bet365 ─────────────────────────────────────────────
// Salva o saldo mais recente de cada conta localmente E enfileira um sync
// separado (o upsert de saldo é um upsert simples, sem versionamento —
// não passa pelo apply_bet_mutations de apostas).

export async function getAccountBalances() {
  const result = await chrome.storage.local.get([ACCOUNT_BALANCE_KEY]);
  return result[ACCOUNT_BALANCE_KEY] || {};
}

export async function getBalanceOutbox() {
  const result = await chrome.storage.local.get([ACCOUNT_BALANCE_OUTBOX_KEY]);
  return result[ACCOUNT_BALANCE_OUTBOX_KEY] || [];
}

export async function enqueueUpsertAccountBalance(account, balance, capturedAt) {
  const balances = await getAccountBalances();
  balances[account] = { balance, capturedAt: capturedAt || new Date().toISOString() };
  await chrome.storage.local.set({ [ACCOUNT_BALANCE_KEY]: balances });

  // Outbox: só mantém a linha pendente mais recente por conta (nada de fila
  // acumulada — o valor que importa sync é o último).
  const outbox = await getBalanceOutbox();
  const idx = outbox.findIndex((item) => item.account === account);
  const entry = { account, balance: Number(balance), capturedAt: balances[account].capturedAt };
  if (idx >= 0) outbox[idx] = entry;
  else outbox.push(entry);
  await chrome.storage.local.set({ [ACCOUNT_BALANCE_OUTBOX_KEY]: outbox });
  await saveSyncState({ ...(await getSyncState()), status: 'pending', lastError: null });
  return entry;
}

export async function clearAccountBalances() {
  await chrome.storage.local.remove([ACCOUNT_BALANCE_KEY, ACCOUNT_BALANCE_OUTBOX_KEY]);
}
