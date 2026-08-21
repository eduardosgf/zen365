function sendMessage(message) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(message, (response) => {
      if (chrome.runtime.lastError) {
        resolve({ ok: false, error: chrome.runtime.lastError.message });
        return;
      }
      resolve(response);
    });
  });
}

function timeAgo(iso) {
  if (!iso) return null;
  const diffMs = Date.now() - new Date(iso).getTime();
  const min = Math.round(diffMs / 60000);
  if (min < 1) return 'agora mesmo';
  if (min === 1) return 'há 1 min';
  if (min < 60) return `há ${min} min`;
  const hr = Math.round(min / 60);
  if (hr === 1) return 'há 1h';
  return `há ${hr}h`;
}

function setDot(id, state) {
  const el = document.getElementById(id);
  el.className = 'dot ' + state;
}

async function render() {
  const accountValue = document.getElementById('account-value');
  const captureText = document.getElementById('capture-text');
  const syncText = document.getElementById('sync-text');
  const hint = document.getElementById('hint');

  // GET_CAPTURE_STATE é restrita a mensagens vindas da aba do bet365 (por
  // segurança, no background.js), então o popup não pode usá-la — ela
  // responde "Origem não autorizada." quando chamada daqui. Em vez disso,
  // o popup reproduz a mesma regra (login + toggle 'active' no storage.sync)
  // localmente.
  const [auth, { active: activeToggle }, sync] = await Promise.all([
    sendMessage({ type: 'GET_AUTH_STATE' }),
    chrome.storage.sync.get(['active']),
    sendMessage({ type: 'GET_SYNC_STATE' }),
  ]);
  const capture = { active: Boolean(activeToggle && auth?.authenticated) };

  // Conta
  if (auth?.authenticated) {
    accountValue.textContent = auth.email || 'Conectado';
    accountValue.title = auth.email || '';
  } else {
    accountValue.textContent = 'Não conectado';
  }

  // Captura
  if (!auth?.authenticated) {
    setDot('capture-dot', 'off');
    captureText.textContent = 'Inativa';
    hint.textContent = 'Faça login no dashboard para ativar a captura.';
  } else if (capture?.active) {
    setDot('capture-dot', 'on');
    try {
      const response = await sendMessage({ type: 'GET_CONTROLLER_STATUS' });
      if (response?.ok && response?.timestamp) {
        const openedAt = new Date(response.timestamp);
        const now = new Date();
        const diffMs = now - openedAt;
        const diffMin = Math.round(diffMs / 60000);
        if (diffMin < 1) {
          captureText.textContent = 'Ativa (agora)';
        } else if (diffMin < 60) {
          captureText.textContent = `Ativa (há ${diffMin} min)`;
        } else {
          const diffHr = Math.round(diffMin / 60);
          captureText.textContent = `Ativa (há ${diffHr} h)`;
        }
      } else {
        captureText.textContent = 'Ativa';
      }
    } catch (error) {
      console.log('[Zen365 DEBUG] Error getting controller status:', error);
      captureText.textContent = 'Ativa';
    }
  } else {
    setDot('capture-dot', 'off');
    captureText.textContent = 'Desligada';
    hint.textContent = 'A captura está desligada. Ative no dashboard.';
  }

  // Sincronização
  const pending = sync?.pendingCount || 0;
  if (sync?.status === 'error' || sync?.lastError) {
    setDot('sync-dot', 'off');
    syncText.textContent = 'Erro ao sincronizar';
    hint.textContent = sync.lastError || 'Verifique o dashboard para mais detalhes.';
  } else if (sync?.status === 'syncing') {
    setDot('sync-dot', 'warn');
    syncText.textContent = 'Sincronizando…';
  } else if (pending > 0) {
    setDot('sync-dot', 'warn');
    syncText.textContent = `${pending} pendente${pending > 1 ? 's' : ''}`;
  } else if (sync?.lastSyncedAt) {
    setDot('sync-dot', 'on');
    syncText.textContent = `OK · ${timeAgo(sync.lastSyncedAt)}`;
  } else {
    setDot('sync-dot', 'off');
    syncText.textContent = 'Ainda não sincronizou';
  }
}

document.getElementById('open-dashboard').addEventListener('click', async () => {
  const dashboardUrl = chrome.runtime.getURL('dashboard.html');
  const tabs = await chrome.tabs.query({ url: dashboardUrl });
  if (tabs.length) {
    await chrome.tabs.update(tabs[0].id, { active: true });
    await chrome.windows.update(tabs[0].windowId, { focused: true });
  } else {
    await chrome.tabs.create({ url: dashboardUrl });
  }
  window.close();
});

render();
