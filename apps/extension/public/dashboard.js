const $ = (id) => document.getElementById(id);
const tableBody = $('betsTableBody');
const authView = $('authView');
const dashboardView = $('dashboardView');
const authForm = $('authForm');
const authTitle = $('authTitle');
const authModeBtn = $('authModeBtn');
const authSubmitBtn = $('authSubmitBtn');
const authMessage = $('authMessage');
const filterTypeSelect = $('filterType');
const filterMonthSelect = $('filterMonthSelect');
const filterYearSelect = $('filterYearSelect');

let isSignUp = false;
let allBets = [];
let lastCheckTime = null;
let nextCheckTime = null;

function sendMessage(message) {
  return new Promise((resolve) => chrome.runtime.sendMessage(message, (response) => resolve(response)));
}

function formatMoney(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '-';
  return Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatDate(iso) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '-' : date.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function statusLabel(status) {
  const labels = {
    won: { text: 'Ganhou', cls: 'status-won' },
    lost: { text: 'Perdeu', cls: 'status-lost' },
    void: { text: 'Volta', cls: 'status-void' },
    cashout: { text: 'Cash', cls: 'status-cashout' },
  };
  return labels[status] || { text: 'Pendente', cls: 'status-pending' };
}

function createCell(text, className = '') {
  const cell = document.createElement('td');
  cell.textContent = text;
  if (className) cell.className = className;
  return cell;
}

function createButton(text, className, title, onClick) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.title = title;
  button.textContent = text;
  button.addEventListener('click', onClick);
  return button;
}

function renderSummary(bets) {
  const totalStaked = bets.reduce((sum, bet) => sum + (Number(bet.stake) || 0), 0);
  const won = bets.filter((bet) => bet.status === 'won' || bet.status === 'cashout').length;
  const lost = bets.filter((bet) => bet.status === 'lost').length;
  const pending = bets.filter((bet) => bet.status === 'pending').length;
  const profit = bets.reduce((sum, bet) => sum + (Number(bet.profit) || 0), 0);
  $('totalStaked').textContent = formatMoney(totalStaked);
  $('totalWon').textContent = String(won);
  $('totalLost').textContent = String(lost);
  $('totalPending').textContent = String(pending);
  const profitEl = $('totalProfit');
  profitEl.textContent = formatMoney(profit);
  profitEl.style.color = profit > 0 ? 'var(--green)' : profit < 0 ? 'var(--red)' : 'var(--text)';
}

async function setManualStatus(bet, status) {
  let actualReturn;
  if (status === 'won') {
    const entered = prompt('Informe o retorno real recebido (deixe vazio para usar o retorno potencial).', String(bet.potentialReturn ?? ''));
    if (entered === null) return;
    if (entered.trim()) {
      const parsed = Number(entered.replace('.', '').replace(',', '.'));
      if (!Number.isFinite(parsed) || parsed < 0) {
        alert('Informe um valor de retorno válido.');
        return;
      }
      actualReturn = parsed;
    }
  }
  const response = await sendMessage({ type: 'MANUAL_SET_STATUS', id: bet.id, status, actualReturn });
  if (!response?.ok) alert(response?.error || 'Não foi possível atualizar a aposta.');
  await loadAndRender();
}

function renderTable(bets) {
  tableBody.replaceChildren();
  if (!bets.length) {
    const row = document.createElement('tr');
    row.className = 'empty-row';
    const cell = createCell('Nenhuma aposta registrada ainda.');
    cell.colSpan = 10;
    row.append(cell);
    tableBody.append(row);
    return;
  }

  bets.forEach((bet) => {
    const row = document.createElement('tr');
    const eventText = bet.market ? `${bet.market} (${bet.selection || bet.event || '-'})` : (bet.selection || bet.event || '-');
    const teamsText = bet.team1 && bet.team2 ? `${bet.team1} x ${bet.team2}` : '-';
    row.append(createCell(formatDate(bet.timestamp)), createCell(bet.account || '-'), createCell(eventText), createCell(teamsText), createCell(bet.odds ?? '-'), createCell(formatMoney(bet.stake)), createCell(formatMoney(bet.potentialReturn)));

    const status = statusLabel(bet.status);
    const statusCell = document.createElement('td');
    const statusPill = document.createElement('span');
    statusPill.className = `status-pill ${status.cls}`;
    statusPill.textContent = status.text;
    statusCell.append(statusPill);
    if (bet.status === 'pending') {
      const actions = document.createElement('div');
      actions.className = 'manual-actions';
      actions.append(
        createButton('✓ Ganhou', 'manual-btn won', 'Registrar resultado vencedor', () => void setManualStatus(bet, 'won')),
        createButton('✕ Perdeu', 'manual-btn lost', 'Registrar resultado perdedor', () => void setManualStatus(bet, 'lost'))
      );
      statusCell.append(actions);
    }
    row.append(statusCell);

    const profit = Number(bet.profit);
    row.append(createCell(bet.profit === null || bet.profit === undefined ? '-' : formatMoney(profit), profit > 0 ? 'profit-positive' : profit < 0 ? 'profit-negative' : ''));
    const deleteCell = document.createElement('td');
    deleteCell.append(createButton('✕', 'delete-btn', 'Excluir aposta', async () => {
      const response = await sendMessage({ type: 'DELETE_BET', id: bet.id });
      if (!response?.ok) alert(response?.error || 'Não foi possível excluir a aposta.');
      await loadAndRender();
    }));
    row.append(deleteCell);
    tableBody.append(row);
  });
}

function isSameLocalDay(first, second) {
  return first.getFullYear() === second.getFullYear() && first.getMonth() === second.getMonth() && first.getDate() === second.getDate();
}

function applyFilter(bets) {
  const type = filterTypeSelect.value;
  const now = new Date();
  if (type === 'today') return bets.filter((bet) => isSameLocalDay(new Date(bet.timestamp), now));
  if (type === 'today_yesterday') {
    const yesterday = new Date(now); yesterday.setDate(now.getDate() - 1);
    return bets.filter((bet) => isSameLocalDay(new Date(bet.timestamp), now) || isSameLocalDay(new Date(bet.timestamp), yesterday));
  }
  if (type === 'last7') {
    const limit = new Date(now); limit.setDate(now.getDate() - 6); limit.setHours(0, 0, 0, 0);
    return bets.filter((bet) => new Date(bet.timestamp) >= limit);
  }
  if (type === 'current_month') return bets.filter((bet) => { const date = new Date(bet.timestamp); return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth(); });
  if (type === 'specific_month') {
    const month = Number(filterMonthSelect.value); const year = Number(filterYearSelect.value);
    return bets.filter((bet) => { const date = new Date(bet.timestamp); return date.getMonth() === month && date.getFullYear() === year; });
  }
  return bets;
}

function populateYearOptions() {
  const years = new Set(allBets.map((bet) => new Date(bet.timestamp).getFullYear()).filter(Number.isFinite));
  years.add(new Date().getFullYear());
  const selected = filterYearSelect.value;
  filterYearSelect.replaceChildren(...[...years].sort((a, b) => b - a).map((year) => {
    const option = document.createElement('option'); option.value = String(year); option.textContent = String(year); return option;
  }));
  filterYearSelect.value = selected || String(new Date().getFullYear());
}

async function loadAndRender() {
  const response = await sendMessage({ type: 'GET_BETS' });
  allBets = response?.bets || [];
  populateYearOptions();
  const filtered = applyFilter(allBets);
  renderSummary(filtered);
  renderTable(filtered);
}

// Formata segundos restantes como "M:SS" (sem flicker). Math.floor garante
// que Ao chegar em 45000ms exatos, o display mostra "0:45" e SÓ passa pra
// "0:44" quando o relógio passar dos 44000ms — não oscila entre "0:45" e
// "0:44" no mesmo segundo por arredondamento. Quando não há próximo check
// registrado ainda (extensão acabou de ser ligada ou não tem controller
// ativo), mostra "—" igual à "Última verificação" — assim a linha não
// "salta" de largura conforme o estado muda.
function formatCountdown(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return '—';
  const totalSec = Math.floor(ms / 1000);
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${min}:${String(sec).padStart(2, '0')}`;
}

function renderCheckTimer() {
  const lastEl = $('lastCheckValue');
  const nextEl = $('nextCheckValue');
  lastEl.textContent = lastCheckTime ? new Date(lastCheckTime).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—';
  if (!nextCheckTime) {
    nextEl.textContent = '—';
  } else {
    nextEl.textContent = formatCountdown(nextCheckTime - Date.now());
  }
}

async function renderSyncState() {
  const state = await sendMessage({ type: 'GET_SYNC_STATE' });
  const status = $('syncStatus');
  const labels = { idle: 'Aguardando sincronização', pending: `${state.pendingCount || 0} alteração(ões) pendente(s)`, syncing: 'Sincronizando…', synced: state.lastSyncedAt ? `Sincronizado às ${new Date(state.lastSyncedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : 'Sincronizado', reauthentication_required: 'Entre novamente para sincronizar.', error: state.lastError || 'Falha na sincronização.' };
  status.textContent = labels[state.status] || 'Aguardando sincronização';
  status.className = `sync-status ${state.status === 'error' || state.status === 'reauthentication_required' ? 'error' : state.status === 'synced' ? 'success' : ''}`;
}

async function loadPreferences() {
  const preferences = await chrome.storage.sync.get(['active', 'autoRefresh', 'autoRefreshInterval', 'openBetsUrl']);
  $('activeToggle').checked = Boolean(preferences.active);
  $('toggleLabel').textContent = preferences.active ? 'Ativado' : 'Desativado';
  $('autoRefreshToggle').checked = Boolean(preferences.autoRefresh);
  $('intervalSelect').value = String(preferences.autoRefreshInterval || 3);
  $('intervalSelect').disabled = !preferences.autoRefresh;
  $('openBetsUrlInput').value = preferences.openBetsUrl || 'https://www.bet365.bet.br/#/MB/UB';
}

function renderAuthenticated(auth) {
  authView.hidden = true; dashboardView.hidden = false; $('accountActions').hidden = false; $('accountEmail').textContent = auth.email || '';
  void loadPreferences(); void loadAndRender(); void renderSyncState();
}

function renderAnonymous() {
  authView.hidden = false; dashboardView.hidden = true; $('accountActions').hidden = true;
}

function setAuthMode(signUp) {
  isSignUp = signUp;
  authTitle.textContent = signUp ? 'Criar conta' : 'Entrar';
  authSubmitBtn.textContent = signUp ? 'Criar conta' : 'Entrar';
  authModeBtn.textContent = signUp ? 'Já tenho uma conta' : 'Criar uma conta';
  $('passwordInput').autocomplete = signUp ? 'new-password' : 'current-password';
  authMessage.textContent = ''; authMessage.className = 'form-message';
}

authForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  authSubmitBtn.disabled = true; authMessage.textContent = 'Aguarde…'; authMessage.className = 'form-message';
  const type = isSignUp ? 'AUTH_SIGN_UP' : 'AUTH_SIGN_IN';
  const response = await sendMessage({ type, email: $('emailInput').value.trim(), password: $('passwordInput').value });
  authSubmitBtn.disabled = false;
  if (response?.ok === false || response?.error) { authMessage.textContent = response.error || 'Não foi possível continuar.'; authMessage.className = 'form-message error'; return; }
  if (isSignUp) { authMessage.textContent = response.needsEmailConfirmation ? 'Confira seu e-mail para confirmar a conta e depois entre.' : 'Conta criada. Você já pode entrar.'; authMessage.className = 'form-message success'; if (!response.needsEmailConfirmation) setAuthMode(false); return; }
  renderAuthenticated(response);
});

authModeBtn.addEventListener('click', () => setAuthMode(!isSignUp));
$('signOutBtn').addEventListener('click', async () => { await sendMessage({ type: 'AUTH_SIGN_OUT' }); $('passwordInput').value = ''; renderAnonymous(); });
$('openWebDashboardBtn').addEventListener('click', async () => { const response = await sendMessage({ type: 'OPEN_WEB_DASHBOARD' }); if (!response?.ok) alert(response?.error || 'Não foi possível abrir o dashboard.'); });
$('syncNowBtn').addEventListener('click', async () => { $('syncNowBtn').disabled = true; await sendMessage({ type: 'SYNC_NOW' }); $('syncNowBtn').disabled = false; await loadAndRender(); await renderSyncState(); });
$('activeToggle').addEventListener('change', async () => { await chrome.storage.sync.set({ active: $('activeToggle').checked }); $('toggleLabel').textContent = $('activeToggle').checked ? 'Ativado' : 'Desativado'; });
$('autoRefreshToggle').addEventListener('change', async () => { await chrome.storage.sync.set({ autoRefresh: $('autoRefreshToggle').checked }); $('intervalSelect').disabled = !$('autoRefreshToggle').checked; });
$('intervalSelect').addEventListener('change', () => chrome.storage.sync.set({ autoRefreshInterval: Number($('intervalSelect').value) }));
$('openBetsUrlInput').addEventListener('change', () => chrome.storage.sync.set({ openBetsUrl: $('openBetsUrlInput').value.trim() || 'https://www.bet365.bet.br/#/MB/UB' }));
$('clearBtn').addEventListener('click', async () => { if (confirm('Tem certeza que quer arquivar todo o histórico de apostas?')) { await sendMessage({ type: 'CLEAR_ALL' }); await loadAndRender(); } });
filterTypeSelect.addEventListener('change', () => { const show = filterTypeSelect.value === 'specific_month'; filterMonthSelect.hidden = !show; filterYearSelect.hidden = !show; if (show) filterMonthSelect.value = String(new Date().getMonth()); renderSummary(applyFilter(allBets)); renderTable(applyFilter(allBets)); });
filterMonthSelect.addEventListener('change', () => { renderSummary(applyFilter(allBets)); renderTable(applyFilter(allBets)); });
filterYearSelect.addEventListener('change', () => { renderSummary(applyFilter(allBets)); renderTable(applyFilter(allBets)); });

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local') {
    if (changes.lastCheckTime) lastCheckTime = changes.lastCheckTime.newValue;
    if (changes.nextCheckTime) nextCheckTime = changes.nextCheckTime.newValue;
    if (changes.bets && !dashboardView.hidden) void loadAndRender();
    if (changes.betSyncState && !dashboardView.hidden) void renderSyncState();
  }
});

(async () => {
  const checks = await chrome.storage.local.get(['lastCheckTime', 'nextCheckTime']);
  lastCheckTime = checks.lastCheckTime || null; nextCheckTime = checks.nextCheckTime || null; renderCheckTimer();
  setInterval(renderCheckTimer, 1000);
  const auth = await sendMessage({ type: 'GET_AUTH_STATE' });
  if (auth?.authenticated) renderAuthenticated(auth); else renderAnonymous();
})();
