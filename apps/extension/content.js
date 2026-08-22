/**
 * Executa dentro de "Minhas Apostas" do bet365. Este script não acessa
 * sessão, armazenamento local protegido ou Supabase: toda comunicação passa
 * pelo service worker da extensão.
 */
// ATENÇÃO: O bet365 regenera nomes de classes CSS a cada deploy.
// Última atualização dos seletores: layout myb-* (verificado na captura em
// produção agora). Antes era rmb-/ruc-/mmb- e não bate mais nada — o
// `extractOpenBets` ficava retornando visibleByFingerprint.size === 0 e a
// captura parava silenciosamente. Quando voltar a parar, inspecionar UM
// card de "Em Aberto" e UM de "Resolvidas" e atualizar as classes.
const SELECTORS = {
  // --- Containers raiz de cada item ---
  // Abertas: cada aposta é um .myb-OpenBetItem dentro do .myb-BetItemsContainer_Container.
  // Resolvidas: .myb-SettledBetItem dentro do mesmo container.
  openBetItem: '.myb-OpenBetItem',
  settledBetItem: '.myb-SettledBetItem',

  // --- Containers do participante (sub-bloco com seleção + odd + mercado) ---
  openParticipantContainer: '.myb-OpenBetParticipantBetBuilder, .myb-OpenBetParticipant',
  settledParticipantContainer: '.myb-SettledBetParticipant, .myb-SettledBetParticipantBetBuilder',

  // --- Topo, comum a aberto e resolvido ---
  topContainer: '.myb-BetParticipant_TopContainer',
  oddsLabel: '.myb-OpenBetParticipantBetBuilder_HeaderOdds, .myb-BetParticipant_HeaderOdds',
  selectionLabel: '.myb-BetParticipant_ParticipantSpan',
  marketLabel: '.myb-BetParticipant_MarketDescription',

  // --- Times via módulo ao vivo (abertas) ---
  // O mini-match live module continua igual.
  team1Label: '.m1-MiniMatchLiveSoccerModule_Team1Name',
  team2Label: '.m1-MiniMatchLiveSoccerModule_Team2Name',

  // --- Times via fixture container (resolvidas) ---
  // Diferente do aberto: ao invés do módulo ao vivo, as resolvidas têm
  // .myb-BetParticipant_FixtureContainer com .myb-BetParticipant_Team1Name/Team2Name.
  fixtureTeam1Label: '.myb-BetParticipant_Team1Name',
  fixtureTeam2Label: '.myb-BetParticipant_Team2Name',

  // --- Bloco de informações financeiras (apostas abertas) ---
  openBetInfoContainer: '.myb-OpenBetItemInnerView_BetInformation',
  openStakeDisplay: '.myb-StakeDisplay_StakeWrapper',     // "R$1,00"
  openReturnDisplay: '.myb-OpenBetItemInnerView_BetInformationText', // "R$1,44"

  // --- Bloco de informações financeiras (resolvidas) ---
  settledFooterContainer: '.myb-SettledBetItemFooter_BetInformation',
  settledStakeValue: '.myb-StakeDisplay_StakeWrapper',
  settledReturnText: '.myb-SettledBetItemFooter_BetInformationText', // "1,40" (sem R$)

  // --- Indicador de status (resolvidas) ---
  // Classes modificadoras: -won, -lost, -void, -cashout. -torun/-inplay
  // em abertas, que não nos interessam aqui.
  winLossIndicator: '.myb-WinLossIndicator',

  // --- Saldo no header ---
  headerBalance: '.hrm-b3',

  // --- Navegação ---
  tabBar: '[data-testid="MyBets-list"]',

  // --- Conta do usuário bet365 ---
  accountLabel: '.zsa-c7',
};

const TAB_SWITCH_INTERVAL_MS = 45_000;

const TAB_HASH = {
  'Em Aberto': '#/MB/UB',
  'Resolvidas': '#/MB/SB',
};

// Identidade por TEXTO (não por elemento do DOM) pra decidir SE já vimos esse
// tipo de aposta antes (o bet365 recria os elementos HTML do zero a cada
// troca de aba, então rastrear por nó de DOM perde a contagem e reenvia
// tudo). Mas texto sozinho também não basta: duas apostas genuinamente
// idênticas (mesma seleção/valor/odd, feitas de propósito) têm o mesmo
// fingerprint — por isso não usamos mais "já vi esse fingerprint, ignora"
// (isso colapsava as duas em uma só). Em vez disso, extractOpenBets faz
// reconciliação por CONTAGEM: conta quantos cards com esse fingerprint estão
// visíveis agora vs. quantos já estão salvos como pendentes, e manda só a
// diferença. `sentOpenBetNodes` só evita reprocessar o MESMO nó de DOM
// dentro da mesma leva de mutações (não substitui a contagem).
const sentOpenBetNodes = new WeakSet();
const sentSettledCounts = new Map();
// Rastreamento de apostas resolvidas por sourceKey (não por DOM node),
// pra evitar reprocessamento após re-renders da página.
const sentSettledSourceKeys = new Set();
let extensionActive = false;
let currentTabLabel = 'Em Aberto';

// Check if this tab should be the controller (does auto-tab switching)
// Using sessionStorage so each tab has its own isolated state
// To set a tab as controller: open console and run:
//   sessionStorage.setItem('zen365Controller', 'true')
// To unset: sessionStorage.removeItem('zen365Controller')
const IS_CONTROLLER_TAB = sessionStorage.getItem('zen365Controller') === 'true';

// If controller tab, modify title and enable auto-switch
if (IS_CONTROLLER_TAB) {
  document.title = "Captura";
  console.log('[Zen365 DEBUG] Controller tab enabled - will auto-switch between Em Aberto and Resolvidas');
} else {
  console.log('[Zen365 DEBUG] Non-controller tab - capturing only when viewed, no auto-switching');
}

// DEBUG: Log the actual value for troubleshooting
console.log('[Zen365 DEBUG] Controller check: sessionStorage.zen365Controller = "',
  sessionStorage.getItem('zen365Controller') === null ? 'null' : sessionStorage.getItem('zen365Controller'),
  '" -> IS_CONTROLLER_TAB =', IS_CONTROLLER_TAB);

function sendMessage(message) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(message, (response) => resolve(response));
  });
}

async function refreshCaptureState() {
  const response = await sendMessage({ type: 'GET_CAPTURE_STATE' });
  extensionActive = Boolean(response?.active);
}

function getTabButton(label) {
  // Tenta o seletor antigo primeiro, depois busca por texto nos botões de aba
  const result =
    document.querySelector(`.myb-HeaderButton[data-content="${label}"]`) ||
    Array.from(document.querySelectorAll('[data-testid="MyBets-list"] ~ * [role="tab"], .rmb-e [role="button"], button'))
      .find((el) => el.textContent.trim() === label) ||
    Array.from(document.querySelectorAll('[role="tab"], button'))
      .find((el) => el.textContent.trim() === label) ||
    null;
  console.log('[Zen365 DEBUG] getTabButton:', label, '->', result);
  return result;
}

// Nome/usuário da conta bet365 logada. Não aparece direto na página — só
// dentro da mini janela que abre ao clicar no ícone de perfil (canto
// superior direito). Por isso a extensão precisa abrir essa janela, ler o
// nome, e fechar de novo. Isso só roda UMA vez por carregamento da aba (o
// resultado fica em cache em `cachedAccountName`), não a cada scan de 45s.
let cachedAccountName = null;
let accountCapturePromise = null;

function findAccountButton() {
  // Tentativa 1: SVG com id do ícone de perfil
  const icon = Array.from(document.querySelectorAll('svg g[id]')).find((g) =>
    /Icons-\/-Account-\/-Generic-Person/i.test(g.id)
  );
  const byIcon = icon?.closest('button');
  if (byIcon) return byIcon;

  // Tentativa 2: botão que contenha um SVG com path (ícone genérico de pessoa)
  const buttons = Array.from(document.querySelectorAll('header button, nav button, [class*="header"] button, [class*="Header"] button'));
  for (const btn of buttons) {
    if (btn.querySelector('svg') && btn.getBoundingClientRect().right > window.innerWidth * 0.7) {
      return btn;
    }
  }

  // Tentativa 3: qualquer botão no canto superior direito (último botão do header)
  const headerBtns = Array.from(document.querySelectorAll('button')).filter((b) => {
    const r = b.getBoundingClientRect();
    return r.top < 80 && r.right > window.innerWidth * 0.6;
  });
  if (headerBtns.length) return headerBtns[headerBtns.length - 1];

  return null;
}

function waitFor(getValue, timeoutMs) {
  return new Promise((resolve) => {
    const start = Date.now();
    const tick = () => {
      const value = getValue();
      if (value || Date.now() - start > timeoutMs) { resolve(value); return; }
      setTimeout(tick, 100);
    };
    tick();
  });
}

function closeAnyOpenPopup() {
  document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
  document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
}

async function ensureAccountName() {
  if (cachedAccountName) return cachedAccountName;
  if (accountCapturePromise) return accountCapturePromise;

  accountCapturePromise = (async () => {
    const button = findAccountButton();
    if (!button) {
      console.log('[Zen365 DEBUG] ensureAccountName: account button not found');
      return null;
    }
    button.click();
    const label = await waitFor(() => {
      // Tentativa 1: seletor primário
      const primary = document.querySelector(SELECTORS.accountLabel)?.textContent?.trim();
      if (primary) return primary;
      // Tentativa 2: buscar elemento de texto perto do popup de perfil
      const popup = document.querySelector('[class*="profile"], [class*="Profile"], [class*="account"], [class*="Account"], [class*="user"], [class*="User"]');
      if (popup) {
        const text = popup.textContent?.trim();
        if (text && text.length < 60) return text.split('\n')[0].trim();
      }
      // Tentativa 3: qualquer texto que pareça nome de usuário (sem espaços, 3-30 chars)
      // Exclui labels de UI conhecidos do bet365
      const UI_LABELS = /recompensas?|ao[- ]vivo|registre[- ]se|login|logout|sair|depositar|saldo|bônus|bonus|freebet|free[- ]bet|cashout|meu[^\w]|conta[^\w]|pagina|página|inicio|início|ajuda|configura|notifica|mensagem|chat|promo|oferta|cassino|ao vivo|esportes|resultados|minha conta|meus dados/i;
      const candidates = Array.from(document.querySelectorAll('span, div, p')).filter((el) => {
        const t = el.textContent?.trim();
        if (!t || t.length < 3 || t.length > 30) return false;
        if (/\d{3,}/.test(t)) return false;
        if (/R\$/.test(t)) return false;
        if (UI_LABELS.test(t)) return false;
        const r = el.getBoundingClientRect();
        return r.top < 200 && r.width > 0;
      });
      for (const c of candidates) {
        const t = (c.textContent || '').trim();
        if (/^[a-zA-Z0-9._-]+$/.test(t)) return t;
      }
      return null;
    }, 2000);
    closeAnyOpenPopup();
    if (label) {
      cachedAccountName = label;
      console.log('[Zen365 DEBUG] ensureAccountName: captured:', label);
    } else {
      console.log('[Zen365 DEBUG] ensureAccountName: no label found');
    }
    return label;
  })();

  const result = await accountCapturePromise;
  accountCapturePromise = null;
  return result;
}

function parseMoney(text) {
  if (!text) return null;
  const match = text.match(/R\$\s*([\d.,]+)/i);
  const raw = match ? match[1] : text;
  const value = Number.parseFloat(raw.replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(value) ? value : null;
}

function extractParticipantInfo(participantEl) {
  if (!participantEl) return { selection: null, odds: null, market: null, team1: null, team2: null, overUnder: null, thresholdValue: null, playerFromTeams: null };
  const topEl = participantEl.querySelector(SELECTORS.topContainer) || participantEl;
  const oddsText = topEl.querySelector(SELECTORS.oddsLabel)?.textContent.trim();
  const odds = oddsText ? Number.parseFloat(oddsText.replace(',', '.')) : null;
  const selection = topEl.querySelector(SELECTORS.selectionLabel)?.textContent.trim() || null;
  const market = participantEl.querySelector(SELECTORS.marketLabel)?.textContent.trim() || null;

  // Estratégia 1 (apostas abertas): times vêm do módulo ao vivo
  // .m1-MiniMatchLiveSoccerModule_Team1Name / Team2Name
  let team1 = participantEl.querySelector(SELECTORS.team1Label)?.textContent.trim() || null;
  let team2 = participantEl.querySelector(SELECTORS.team2Label)?.textContent.trim() || null;

  // Estratégia 2 (apostas resolvidas): fixture container com .myb-BetParticipant_Team1Name/Team2Name.
  // Substitui o antigo .ruc-ff0143 que não bate mais no layout novo.
  if (!team1 && !team2 && SELECTORS.fixtureTeam1Label) {
    team1 = participantEl.querySelector(SELECTORS.fixtureTeam1Label)?.textContent.trim() || null;
    team2 = participantEl.querySelector(SELECTORS.fixtureTeam2Label)?.textContent.trim() || null;
  }

  // Extrai over/under + player names do .myb-BetParticipant_ProgressBarContainer
  // via React fiber props: indicatortype, thresholdvalue, teamnames
  let overUnder = null;
  let thresholdValue = null;
  let playerFromTeams = null;
  const progressBar = participantEl.querySelector('.myb-BetParticipant_ProgressBarContainer');
  if (progressBar) {
    try {
      const fiberKey = Object.keys(progressBar).find(
        (k) => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$')
      );
      if (fiberKey) {
        let fiber = progressBar[fiberKey];
        // Limite: não subir além do card da aposta atual (.myb-OpenBetItem ou .myb-SettledBetItem).
        // Sem isso, o fiber walk alcança componentes PAI que gerenciam várias apostas
        // e captura teamnames/overUnder de OUTRA aposta.
        const betCard = progressBar.closest('.myb-OpenBetItem, .myb-SettledBetItem');
        for (let i = 0; i < 10 && fiber; i++, fiber = fiber.return) {
          // Para se o fiber já saiu do card da aposta
          if (betCard && fiber.stateNode && fiber.stateNode !== betCard && !betCard.contains(fiber.stateNode)) break;
          const props = fiber.memoizedProps || fiber.pendingProps;
          if (!props) continue;
          if (props.indicatortype || props.thresholdvalue || props.teamnames) {
            overUnder = props.indicatortype || null;
            thresholdValue = props.thresholdvalue ?? null;
            if (Array.isArray(props.teamnames)) {
              for (const tn of props.teamnames) {
                const match = tn.match(/\(([^)]+)\)/);
                if (match) { playerFromTeams = match[1].trim(); break; }
              }
            }
            break;
          }
          if (props.wrapper?.indicatortype || props.wrapper?.thresholdvalue) {
            overUnder = props.wrapper.indicatortype || null;
            thresholdValue = props.wrapper.thresholdvalue ?? null;
            if (Array.isArray(props.wrapper.teamnames)) {
              for (const tn of props.wrapper.teamnames) {
                const match = tn.match(/\(([^)]+)\)/);
                if (match) { playerFromTeams = match[1].trim(); break; }
              }
            }
            break;
          }
        }
      }
    } catch (_) { /* fiber reading failed — skip */ }
  }

  return {
    selection: selection ? selection.replace(/\s+$/, '') : null,
    odds: Number.isFinite(odds) ? odds : null,
    market,
    team1,
    team2,
    overUnder,
    thresholdValue,
    playerFromTeams,
  };
}

// Fingerprint por TEXTO + EVENTO. Antes usávamos só selection|stake|odds,
// mas duas apostas idênticas (mesmo confronto, mesma odd, mesmo valor) tinham
// o mesmo fingerprint e o background deduplicava criando apenas 1 aposta.
// Ao adicionar o evento (confronto), apostas em jogos diferentes ficam
// distintas mesmo com mesma odd/stake. Ainda assim, apostas genuinamente
// idênticas no MESMO confronto continuam com o mesmo fingerprint — nesse
// caso o background deve criar AMBAS (usando sourceKey do fiber pra distinguir).
function makeFingerprint(selectionText, stake, odds, eventText) {
  const ev = (eventText || '').toLowerCase().replace(/\s+/g, ' ').trim();
  return `${selectionText}|${stake}|${odds}|${ev}`.toLowerCase().replace(/\s+/g, ' ').trim();
}

// Lê o betID real a partir da React fiber anexada ao DOM node. Cada card
// .myb-OpenBetItem / .myb-SettledBetItem é renderizado por um componente
// React cujo `model.betID` (ou `model.betId`) é o identificador estável da
// aposta — o mesmo ID aparece no card em "Em Aberto" e em "Resolvidas", o
// que permite reconciliar a transição open → settled sem ambiguidade. O
// caminho exato no React DevTools é Properties → Wrapper → model → betID,
// mas na prática o nome pode estar em qualquer um dos dois casings
// (betID vs betId) e o `Wrapper` tanto pode ser um objeto simples quanto
// um sub-componente React (cujas próprias props ficam em .props). Para
// cobrir todas as variações, subimos a árvore de fibers (fiber.return) e,
// em cada nível, testamos todos os caminhos plausíveis.
function pickBetId(modelObj) {
  if (!modelObj || typeof modelObj !== 'object') return null;
  // Cobre ambos os casings — o bet365 mudou essa chave pelo menos uma vez
  // entre deploys, então tratar como sensível a capitalização virou fonte
  // recorrente de "fiber OK mas betID veio vazio".
  const id = modelObj.betID ?? modelObj.betId ?? modelObj.bet_id ?? null;
  if (typeof id === 'string' || typeof id === 'number') {
    const str = String(id);
    if (str.length) return str;
  }
  return null;
}

function readBetIdFromReactFiber(el) {
  try {
    const fiberKey = Object.keys(el).find(
      (k) => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$')
    );
    if (!fiberKey) {
      readBetIdFromReactFiber._noFiberLogged = true;
      return null;
    }
    let fiber = el[fiberKey];
    // Sobe até 15 níveis na árvore de fibers (era 10, mas o bet365 pode
    // ter componentes mais profundos dependendo do layout).
    for (let i = 0; i < 15 && fiber; i++, fiber = fiber.return) {
      const props = fiber.memoizedProps || fiber.pendingProps;
      if (!props) continue;
      // Cada tentativa é um objeto candidato a ser o `model` (o container
      // que guarda betId/betID). Testamos todas as variações de caminho
      // que aparecem no React DevTools.
      const modelCandidates = [
        props.Wrapper?.props?.model,
        props.Wrapper?.model,
        props.model,
        props.bet?.model,
        props.bet?.props?.model,
        props.children?.props?.model,
        props.data?.model,
        props.Wrapper?.props,
        props.Wrapper,
        props,
      ];
      for (const candidate of modelCandidates) {
        const id = pickBetId(candidate);
        if (id) return id;
      }
      // Também pode estar no stateNode (componente class)
      if (fiber.stateNode && fiber.stateNode !== el && typeof fiber.stateNode === 'object') {
        const stateNode = fiber.stateNode;
        const stateCandidates = [
          stateNode.props?.model,
          stateNode.props?.Wrapper?.model,
          stateNode.state?.model,
          stateNode.props,
        ];
        for (const candidate of stateCandidates) {
          const id = pickBetId(candidate);
          if (id) return id;
        }
      }
    }
  } catch (_) {
    /* leitura do fiber falhou — fallback abaixo cuida disso */
  }
  return null;
}

function extractSourceKey(item) {
  // Tentativa 1: data-bet-id (estava presente em versões antigas do HTML).
  const ticket = item.getAttribute('data-bet-id') || item.getAttribute('data-betid') || item.getAttribute('data-id');
  if (ticket) return `bet365:${ticket}`;

  // Tentativa 2: betID real vindo da React fiber (model.betID/betId do
  // componente que renderiza o card). É o melhor sourceKey possível: é o
  // mesmo ID na view de "Em Aberto" e na de "Resolvidas", e nunca muda
  // entre rerenders.
  const reactBetId = readBetIdFromReactFiber(item);
  if (reactBetId) {
    // Log pontual pra confirmar publicamente que o caminho da fiber bateu.
    // Aparece uma vez por aposta nova — útil pra confirmar deploys.
    console.log('[Zen365 DEBUG] betID via React fiber:', reactBetId);
    return `bet365:${reactBetId}`;
  }

  // Tentativa 3: fingerprint do conteúdo do card. Usado só se a fiber não
  // estiver acessível (ex.: usuário desabilitou algum override do React no
  // build do bet365, ou rodando uma versão que não expõe __reactFiber$).
  const stakeEl = item.querySelector('.myb-StakeDisplay_StakeWrapper');
  const selectionEl = item.querySelector('.myb-BetParticipant_ParticipantSpan');
  const oddsEl = item.querySelector('.myb-BetParticipant_HeaderOdds');
  const stake = stakeEl?.textContent?.trim() || '';
  const selection = selectionEl?.textContent?.trim() || '';
  const odds = oddsEl?.textContent?.trim() || '';
  if (!stake && !selection && !odds) return null;
  return `bet365:fp:${stake}|${selection}|${odds}`;
}

function captureBalance() {
  // Lê o saldo da conta bet365 no header. O saldo está sempre visível no
  // topo da página (usuário confirmou) num formato como "R$432,92".
  // Seletor primário: .hrm-b3 (mas bet365 rotaciona classes).
  // Fallback: varre o header por texto no formato R$ X,XX.
  try {
    // 1. Seletor primário
    let el = document.querySelector(SELECTORS.headerBalance);
    let text = el?.textContent?.trim();

    // 2. Fallback heurístico: procura span/div no header cujo texto
    //    case o formato "R$ X.XXX,XX" e esteja perto do ícone de conta
    if (!text || !/^R\$\s*[\d.,]+$/i.test(text)) {
      const all = document.querySelectorAll('span, div');
      for (const candidate of all) {
        const t = candidate.textContent?.trim();
        if (/^R\$\s*[\d.,]+$/i.test(t)) {
          // Prefere elementos perto do topo da página (header region)
          const rect = candidate.getBoundingClientRect();
          if (rect.top < 80 && rect.top >= 0) {
            text = t;
            el = candidate;
            console.log('[Zen365 DEBUG] captureBalance: found via heuristic:', t);
            break;
          }
        }
      }
    }

    if (!text) {
      console.log('[Zen365 DEBUG] captureBalance: no balance element found');
      return null;
    }

    const balance = parseMoney(text);
    if (balance === null || !Number.isFinite(balance)) {
      console.log('[Zen365 DEBUG] captureBalance: failed to parse:', text);
      return null;
    }
    return balance;
  } catch (err) {
    console.log('[Zen365 DEBUG] captureBalance: error:', err);
    return null;
  }
}

let extractOpenBetsBusy = false;
let extractOpenBetsQueued = false;
let extractSettledBetsBusy = false;

// Rastreamento por sourceKey (não por DOM node): quando a página re-renderiza,
// os DOM nodes são substituídos e o WeakSet perde referência. Mas o sourceKey
// (betID do React fiber) é o mesmo — então rastrear por sourceKey evita
// re-extração duplicada mesmo após re-renders.
const sentOpenBetSourceKeys = new Set();

// Ponto de entrada chamado pelo MutationObserver. O bet365 atualiza odds/
// placares ao vivo com muita frequência, disparando o observer várias vezes
// seguidas — sem essa trava, duas execuções podiam se sobrepor: ambas
// perguntavam ao background "quantas já estão salvas" AO MESMO TEMPO, viam
// a mesma contagem (porque nenhuma tinha salvo ainda) e as duas decidiam
// criar uma pendente nova, duplicando a mesma aposta. Por isso só deixamos
// UMA execução rodar por vez; qualquer gatilho que chegar nesse meio tempo
// só marca "rodar de novo depois", não dispara uma execução paralela.
async function extractOpenBets() {
  if (extractOpenBetsBusy) {
    extractOpenBetsQueued = true;
    return;
  }
  extractOpenBetsBusy = true;
  try {
    await extractOpenBetsOnce();
  } finally {
    extractOpenBetsBusy = false;
    if (extractOpenBetsQueued) {
      extractOpenBetsQueued = false;
      void extractOpenBets();
    }
  }
}

// Throttle do envio de saldo: o MutationObserver dispara em cada tick de odd
// ao vivo (dezenas por minuto). Se atualizássemos o saldo + enfileirássemos
// um syncNow a cada mutação, o sync ficaria alternando "Sincronizando… ↔
// Sincronizado" o tempo todo no dashboard — e pior, o saldo remoto seria
// reescrito dezenas de vezes por minuto com o MESMO valor. Por isso só
// reenviamos se o valor MUDOU desde o último envio (o número de conta não
// muda, então o handshake acontece com ele em mãos). Atualizações de HEADER
// sem mudança de saldo viram no-op silencioso.
let lastBalanceSnapshotKey = null; // `${account}|${balance.toFixed(2)}`

async function maybeAnnounceBalance(account) {
  if (!account) return;
  // Rejeitar nomes que são claramente labels de UI, não contas reais
  if (/recompensas?|ao[- ]vivo|registre[- ]se|login|logout|depositar|saldo|bônus|bonus|freebet|free[- ]bet|cashout|meu[^\w]|conta[^\w]|pagina|página|inicio|início|ajuda|configura|notifica|mensagem|chat|promo|oferta|cassino|esportes|resultados|minha conta|meus dados/i.test(account)) return;
  const balance = captureBalance();
  if (balance === null) return;
  const key = `${account}|${balance.toFixed(2)}`;
  if (key === lastBalanceSnapshotKey) return;
  lastBalanceSnapshotKey = key;
  void sendMessage({ type: 'UPDATE_ACCOUNT_BALANCE', account, balance, capturedAt: new Date().toISOString() });
}

async function extractOpenBetsOnce() {
  if (!extensionActive) return;
  const account = await ensureAccountName();

  // Captura saldo do header e envia pro background sync (só quando muda)
  await maybeAnnounceBalance(account);

  // Layout novo do bet365 (myb-*): cada aposta aberta é um .myb-OpenBetItem.
  // Stake vem de .myb-StakeDisplay_StakeWrapper (texto "R$1,00"); retorno
  // potencial de .myb-OpenBetItemInnerView_BetInformationText ("R$1,44");
  // participante com seleção/odd/mercado vem de .myb-OpenBetParticipant.
  const visibleByFingerprint = new Map();
  const betItems = document.querySelectorAll(SELECTORS.openBetItem);
  console.log('[Zen365 DEBUG] openBetItems found:', betItems.length, 'selector:', SELECTORS.openBetItem);

  betItems.forEach((item) => {
    const participantEls = item.querySelectorAll(SELECTORS.openParticipantContainer);
    const infoEl = item.querySelector(SELECTORS.openBetInfoContainer);
    if (!participantEls.length || !infoEl) {
      console.log('[Zen365 DEBUG] skipping item - participants:', participantEls.length, 'infoEl:', !!infoEl);
      // Dump primeiras 20 classes filhas pra descobrir o seletor certo
      if (participantEls.length === 0) {
        const childClasses = [];
        item.querySelectorAll('*').forEach((el) => {
          if (el.className && typeof el.className === 'string' && childClasses.length < 30) {
            childClasses.push(el.className.substring(0, 120));
          }
        });
        console.log('[Zen365 DEBUG] item children classes:', childClasses);
      }
      return;
    }

    // Detecção robusta de múltipla: participantes > 1 OU header "Dupla"/"Tripla"/etc.
    const headerText = item.querySelector('.myb-OpenBetItem_HeaderText')?.textContent?.trim() || '';
    const isMultipleByHeader = /dupla|tripla|multipla|múltipla|criar aposta|4-multiplas|5-multiplas|6-multiplas|7-multiplas|8-multiplas|9-multiplas|10-multiplas/i.test(headerText);

    // Bet Builder (Criar Aposta): 1 participant com múltiplas .myb-OpenBetBetBuilderSelection
    const bbSelections = participantEls.length === 1
      ? participantEls[0].querySelectorAll('.myb-OpenBetBetBuilderSelection')
      : [];
    const isBetBuilder = bbSelections.length > 1;
    const isMultiple = participantEls.length > 1 || isMultipleByHeader || isBetBuilder;

    if (isMultiple) {
      console.log('[Zen365 Multi] detected multi-bet:', { headerText, participantCount: participantEls.length, isBetBuilder, bbSelectionCount: bbSelections.length });
      // Múltipla: extrair dados de todas as seleções
      const selections = [];
      const teams = [];
      const markets = [];
      let combinedOdds = 1;

      if (isBetBuilder) {
        // === Bet Builder (Criar Aposta): seleções dentro do mesmo participant ===
        bbSelections.forEach((sel) => {
          const text = sel.querySelector('.myb-OpenBetBetBuilderSelection_SentenceText')?.textContent?.trim();
          if (text) selections.push(text);
          const market = sel.querySelector('.myb-OpenBetBetBuilderSelection_MarketDesc')?.textContent?.trim();
          if (market) markets.push(market);
        });
        // Times: subheader tem "Time1 x Time2" — parsear em team1/team2
        const subHeader = item.querySelector('.myb-OpenBetItem_SubHeaderText')?.textContent?.trim() || '';
        const matchParts = subHeader.split(/\s+x\s+/i);
        if (matchParts.length >= 2) {
          teams.push(matchParts[0].trim());
          teams.push(matchParts[1].trim());
        }
        // Odd combinada: pegar do participant header (Bet Builder tem odd única combinada)
        const oddsEl = participantEls[0].querySelector(SELECTORS.oddsLabel);
        if (oddsEl) {
          combinedOdds = Number.parseFloat((oddsEl.textContent || '').replace(',', '.')) || 1;
        }
      } else {
        // === Múltipla normal (Dupla/Tripla/etc): vários participants ===
        // Sempre usar subheader para nomes das seleções (mais confiável)
        const subHeader = item.querySelector('.myb-OpenBetItem_SubHeaderText')?.textContent?.trim() || '';
        if (subHeader) {
          console.log('[Zen365 Multi] subHeader:', subHeader);
          subHeader.split(',').forEach(s => {
            const trimmed = s.trim();
            if (trimmed) selections.push(trimmed);
          });
        }

        // Para times: extrair direto do DOM de cada participante (sem fiber walk)
        participantEls.forEach((pEl) => {
          // Busca flexível: qualquer elemento cuja classe contenha "Team1Name" / "Team2Name"
          const miniMatch = pEl.querySelector('.mml-MiniMatchLiveModule, .m1-MiniMatchLiveSoccerModule');
          let t1 = null;
          let t2 = null;
          if (miniMatch) {
            t1 = miniMatch.querySelector('[class*="Team1Name"]')?.textContent.trim() || null;
            t2 = miniMatch.querySelector('[class*="Team2Name"]')?.textContent.trim() || null;
          }
          // Fallback: buscar no participante inteiro
          if (!t1 || !t2) {
            t1 = t1 || pEl.querySelector('[class*="Team1Name"]')?.textContent.trim() || null;
            t2 = t2 || pEl.querySelector('[class*="Team2Name"]')?.textContent.trim() || null;
          }
          if (t1 && t2) teams.push(`${t1} x ${t2}`);
          const market = pEl.querySelector(SELECTORS.marketLabel)?.textContent.trim() || null;
          if (market) markets.push(market);
          const oddsEl = pEl.querySelector(SELECTORS.oddsLabel);
          if (oddsEl) {
            const o = Number.parseFloat((oddsEl.textContent || '').replace(',', '.'));
            if (o) combinedOdds *= o;
          }
        });
      }

      // Fallback: se subheader não trouxe seleções, usar participant spans
      // (filtrando textos óbvios de mercado)
      if (!selections.length) {
        const MARKET_TEXT_RE = /^(mais de|menos de|over|under|dupla chance|empate|vitoria|vitória|resultado|handicap|correct score|draw|win)\b/i;
        participantEls.forEach((pEl) => {
          const info = extractParticipantInfo(pEl);
          if (info.selection && !MARKET_TEXT_RE.test(info.selection)) selections.push(info.selection);
        });
      }

      if (!selections.length) return;

      console.log('[Zen365 Multi] extracted:', { selections, teams, markets });

      const stake = parseMoney(infoEl.querySelector(SELECTORS.openStakeDisplay)?.textContent || '');
      const potentialReturn = parseMoney(infoEl.querySelector(SELECTORS.openReturnDisplay)?.textContent || '');
      if (!stake) return;

      const sourceKey = extractSourceKey(item);
      if (sourceKey && sentOpenBetSourceKeys.has(sourceKey)) return;

      // Odd combinada: pegar do retorno / stake (mais preciso que multiplicar)
      const odds = potentialReturn && stake ? Number((potentialReturn / stake).toFixed(2)) : combinedOdds;

      const eventText = isBetBuilder
        ? (headerText || 'Criar Aposta')
        : teams.join(' | ');
      const selectionText = selections.join(' | ');
      const fingerprint = makeFingerprint(selectionText, stake, odds, eventText);
      const list = visibleByFingerprint.get(fingerprint) || [];
      list.push({
        item, sourceKey,
        selection: selectionText,
        odds,
        market: markets.length ? markets.join(' | ') : (headerText || 'Múltipla'),
        team1: isBetBuilder ? (teams[0] || null) : (teams[0] || null),
        team2: isBetBuilder ? (teams[1] || null) : null,
        stake,
        potentialReturn,
        overUnder: null,
        thresholdValue: null,
        playerFromTeams: null,
        isMultiple: true,
        multiSelections: selections,
        multiMarkets: markets,
        event: eventText || headerText || 'Múltipla',
      });
      visibleByFingerprint.set(fingerprint, list);
    } else {
      // Aposta simples: lógica original
      const participantEl = participantEls[0];
      const { selection, odds, market, team1, team2, overUnder, thresholdValue, playerFromTeams } = extractParticipantInfo(participantEl);
      const stake = parseMoney(infoEl.querySelector(SELECTORS.openStakeDisplay)?.textContent || '');
      const potentialReturn = parseMoney(infoEl.querySelector(SELECTORS.openReturnDisplay)?.textContent || '');
      if (!stake || !selection) return;

      const sourceKey = extractSourceKey(item);
      if (sourceKey && sentOpenBetSourceKeys.has(sourceKey)) return;

      const eventText = team1 && team2 ? `${team1} x ${team2}` : (market || selection);
      const fingerprint = makeFingerprint(selection, stake, odds, eventText);
      const list = visibleByFingerprint.get(fingerprint) || [];
      list.push({ item, sourceKey, selection, odds, market, team1, team2, stake, potentialReturn, overUnder, thresholdValue, playerFromTeams });
      visibleByFingerprint.set(fingerprint, list);
    }
  });

  if (!visibleByFingerprint.size) {
    if (betItems.length === 0) {
      console.log('[Zen365 DEBUG] no .myb-OpenBetItem found. URL:', location.href);
      const classes = new Set();
      document.querySelectorAll('div[class], section[class]').forEach((el) => {
        const cls = el.className;
        if (typeof cls === 'string' && /bet|ticket|open|aberto|multip/i.test(cls)) {
          classes.add(cls.substring(0, 100));
        }
      });
      if (classes.size) console.log('[Zen365 DEBUG] candidate classes:', [...classes].slice(0, 15));
    } else {
      console.log('[Zen365 DEBUG] found', betItems.length, 'bet items but 0 passed filter (no participant or no info)');
    }
    return;
  }

  const candidates = [];
  visibleByFingerprint.forEach((cards, fingerprint) => {
    cards.forEach(({ item, sourceKey, selection, odds, market, team1, team2, stake, potentialReturn, overUnder, thresholdValue, playerFromTeams, isMultiple, multiSelections, multiMarkets, event }) => {
      const resolvedEvent = isMultiple
        ? (event || (multiSelections ? multiSelections.join(' | ') : selection))
        : (team1 && team2 ? `${team1} x ${team2}` : (market || selection));

      candidates.push({
        fingerprint,
        sourceKey: sourceKey || crypto.randomUUID(),
        event: resolvedEvent,
        selection,
        market,
        team1,
        team2,
        odds,
        stake,
        potentialReturn,
        account,
        overUnder,
        thresholdValue,
        playerFromTeams,
        isMultiple,
        multiSelections,
        multiMarkets,
      });
    });
    // Marca como enviado por sourceKey (não por DOM node)
    cards.forEach(({ sourceKey }) => {
      if (sourceKey) sentOpenBetSourceKeys.add(sourceKey);
    });
  });

  await sendMessage({ type: 'RECONCILE_OPEN_BETS', candidates });
}

function extractSettledBets() {
  if (!extensionActive) return;
  if (extractSettledBetsBusy) return;
  extractSettledBetsBusy = true;

  try {
    const visibleByKey = new Map();

    document.querySelectorAll(SELECTORS.settledBetItem).forEach((item) => {
      const participantEls = Array.from(item.querySelectorAll(SELECTORS.settledParticipantContainer));
      if (!participantEls.length) return;

      const headerText = item.querySelector('.myb-SettledBetItem_HeaderText')?.textContent?.trim() || '';
      const isMultipleByHeader = /dupla|tripla|multipla|múltipla|4-multiplas|5-multiplas|6-multiplas|7-multiplas|8-multiplas|9-multiplas|10-multiplas/i.test(headerText);
      const isMultiple = participantEls.length > 1 || isMultipleByHeader;

      const firstParticipant = participantEls[0];
      const { selection, odds, team1, team2, overUnder, thresholdValue, playerFromTeams } = extractParticipantInfo(firstParticipant);

      const footerEl = item.querySelector(SELECTORS.settledFooterContainer);
      const stake = parseMoney(footerEl?.querySelector(SELECTORS.settledStakeValue)?.textContent || '');
      if (!stake) return;

      let indicatorEl = firstParticipant.querySelector(SELECTORS.winLossIndicator);
      if (!indicatorEl) indicatorEl = item.querySelector(SELECTORS.winLossIndicator);
      const indicatorClass = indicatorEl?.className || '';

      let status = null;
      let actualReturn = null;

      if (/(?:^|\s)myb-WinLossIndicator-cashout(?:\s|$)/i.test(indicatorClass)) {
        status = 'cashout';
      } else if (/(?:^|\s)myb-WinLossIndicator-won(?:\s|$)/i.test(indicatorClass)) {
        status = 'won';
      } else if (/(?:^|\s)myb-WinLossIndicator-lost(?:\s|$)/i.test(indicatorClass)) {
        status = 'lost';
        actualReturn = 0;
      } else if (/(?:^|\s)myb-WinLossIndicator-void(?:\s|$)/i.test(indicatorClass)) {
        status = 'void';
        actualReturn = stake;
      }

      const returnEl = footerEl?.querySelector(SELECTORS.settledReturnText);
      const parsedReturn = parseMoney(returnEl?.textContent || '');

      if ((status === 'won' || status === 'cashout') && parsedReturn !== null) {
        actualReturn = parsedReturn;
      }
      if (status === 'void' && parsedReturn !== null) {
        actualReturn = parsedReturn;
      }

      if (!status && parsedReturn !== null) {
        if (parsedReturn <= 0) status = 'lost';
        else if (Math.abs(parsedReturn - stake) < 0.01) status = 'void';
        else status = 'won';
        if (status === 'lost') actualReturn = 0;
        if (status === 'void') actualReturn = stake;
        if (status === 'won' || status === 'cashout') actualReturn = parsedReturn;
      }

      if (!status) return;

      const sourceKey = extractSourceKey(item);
      if (!sourceKey) return;

      if (sentSettledSourceKeys.has(sourceKey)) return;

      const marketHint = isMultiple
        ? (headerText || selection || 'Múltipla')
        : (selection || null);
      const eventText = isMultiple
        ? participantEls.map((p) => {
            const info = extractParticipantInfo(p);
            return info.team1 && info.team2 ? `${info.team1} x ${info.team2}` : null;
          }).filter(Boolean).join(' | ')
        : (team1 && team2 ? `${team1} x ${team2}` : null);

      console.log('[Zen365 DEBUG] settled bet:', {marketHint, stake, status, actualReturn, team1, team2, odds, sourceKey, isMultiple});

      const dedupKey = `${sourceKey}|${marketHint}|${stake}|${status}|${actualReturn}`.toLowerCase();
      const list = visibleByKey.get(dedupKey) || [];
      list.push({ sourceKey, marketHint, stake, status, actualReturn, team1, team2, odds, event: eventText, overUnder, thresholdValue, playerFromTeams });
      visibleByKey.set(dedupKey, list);
    });

    visibleByKey.forEach((cards, dedupKey) => {
      const alreadySent = sentSettledCounts.get(dedupKey) || 0;
      const delta = cards.length - alreadySent;
      if (delta > 0) {
        for (let i = 0; i < delta; i++) {
          const { marketHint: mh, stake: stk, status: st, actualReturn: ret, team1: t1, team2: t2, odds: od, sourceKey: sk, event: ev, overUnder: ou, thresholdValue: tv, playerFromTeams: pt } = cards[i];
          console.log('[Zen365 DEBUG] sending UPDATE_BET_STATUS:', {stake: stk, status: st, actualReturn: ret, team1: t1, team2: t2, odds: od, sourceKey: sk, overUnder: ou, thresholdValue: tv, playerFromTeams: pt});
          void sendMessage({ type: 'UPDATE_BET_STATUS', stake: stk, status: st, actualReturn: ret, marketHint: mh, team1: t1, team2: t2, odds: od, sourceKey: sk, overUnder: ou, thresholdValue: tv, playerFromTeams: pt, event: ev });
        }
        sentSettledCounts.set(dedupKey, alreadySent + delta);
      }
      cards.forEach(({ sourceKey }) => sentSettledSourceKeys.add(sourceKey));
    });
  } finally {
    extractSettledBetsBusy = false;
  }
}


function reportCheckTime() {
  const now = Date.now();
  void sendMessage({ type: 'REPORT_CHECK_TIME', now, next: now + TAB_SWITCH_INTERVAL_MS });
}

function switchMyBetsTab() {
  reportCheckTime();
  if (!extensionActive) {
    console.log('[Zen365 DEBUG] switchMyBetsTab: extension inactive - abort');
    return;
  }
  const currentHash = location.hash;
  const targetLabel = currentTabLabel === 'Em Aberto' ? 'Resolvidas' : 'Em Aberto';
  const targetHash = TAB_HASH[targetLabel];
  console.log(
    '[Zen365 DEBUG] switchMyBetsTab:',
    'currentHash=', currentHash,
    '→ targetLabel=', targetLabel,
    'targetHash=', targetHash
  );
  if (currentHash === targetHash) {
    console.log('[Zen365 DEBUG] switchMyBetsTab: already on target tab');
    return;
  }
  location.hash = targetHash;
  try {
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } catch (_) {
    const evt = document.createEvent('HTMLEvents');
    evt.initEvent('hashchange', false, true);
    window.dispatchEvent(evt);
  }
  currentTabLabel = targetLabel;
}

const observer = new MutationObserver(() => {
  if (!location.hash.startsWith('#/MB/')) return;
  void extractOpenBets();
  extractSettledBets();
});

observer.observe(document.body, { childList: true, subtree: true });
void refreshCaptureState().then(() => {
  if (!location.hash.startsWith('#/MB/')) return;
  reportCheckTime();
  void extractOpenBets();
  extractSettledBets();
});

// Idempotência do setInterval de auto-switch: SET_CONTROLLER_TAB pode chegar
// várias vezes (init + retry do background, re-attach do SW após dormir).
// Antes cada chamada empilhava um setInterval novo, fazendo a aba trocar de
// "Em Aberto ↔ Resolvidas" cada vez mais rápido (45s sem flag, 22.5s com
// 2 setIntervals, 15s com 3…). E pior: REPORT_CHECK_TIME era emitido
// várias vezes por ciclo, gerando o flicker do "Próxima em".
let controllerIntervalId = null;
let controllerIntervalStarted = false;
let originalTitle = document.title;

async function makeThisTheController() {
  await refreshCaptureState();
  if (controllerIntervalStarted) return;
  sessionStorage.setItem('zen365Controller', 'true');
  originalTitle = document.title;
  document.title = "Captura";
  controllerIntervalStarted = true;
  controllerIntervalId = setInterval(switchMyBetsTab, TAB_SWITCH_INTERVAL_MS);
  console.log('[Zen365 DEBUG] Auto-tab switching started (single interval)');

  // Se já está em Minhas Apostas, executa a primeira verificação imediatamente
  if (location.hash.startsWith('#/MB/')) {
    reportCheckTime();
    void extractOpenBets();
    extractSettledBets();
  }
}

function stopController() {
  extensionActive = false;
  sessionStorage.removeItem('zen365Controller');
  if (controllerIntervalId) clearInterval(controllerIntervalId);
  controllerIntervalId = null;
  controllerIntervalStarted = false;
  document.title = originalTitle || "bet365 - Apostas Desportivas";
  console.log('[Zen365 DEBUG] Auto-tab switching stopped');
}

// Listen for messages to set/unset this tab as controller
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'SET_CONTROLLER_TAB') {
    void makeThisTheController();
    sendResponse({ ok: true });
    return true;
  }
  if (message.type === 'UNSET_CONTROLLER_TAB') {
    stopController();
    sendResponse({ ok: true });
    return true;
  }
});

// Enable auto-tab switching only in the designated controller tab
// AND only when on a My Bets page (#/MB/). sessionStorage persists across
// navigations within the same tab, so a controller tab that navigates away
// from My Bets must NOT auto-switch on other pages.
if (sessionStorage.getItem('zen365Controller') === 'true' && location.hash.startsWith('#/MB/')) {
  void makeThisTheController();
} else {
  // Clear stale controller flag if we're not on My Bets
  if (sessionStorage.getItem('zen365Controller') === 'true') {
    sessionStorage.removeItem('zen365Controller');
  }
  console.log('[Zen365 DEBUG] Auto-tab switching disabled for non-controller tab');
}
