import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import type { Bet, BetStatus, ManagementSettings } from '@zen365/domain';
import { DEFAULT_MANAGEMENT_SETTINGS, calculateProfitForBets, calculateTotalStaked, calculateROI } from '@zen365/domain';
import BetTable from '../components/BetTable';
import Charts from '../components/Charts';
import ConfirmModal from '../components/ConfirmModal';
import EditBetModal from '../components/EditBetModal';
import GearIcon from '../components/GearIcon';
import ManualBetModal from '../components/ManualBetModal';
import SiteSettings from '../components/SiteSettings';
import ThemeToggle from '../components/ThemeToggle';
import { applyMutations, applyThenRefresh, buildDeleteMutation, buildStatusMutation, fetchAccountBalances, fetchBets } from '../lib/api';
import { formatMoney } from '../lib/format';
import { APP_NAME, supabase } from '../supabase';

type FilterType = 'all' | 'today' | 'today_yesterday' | 'last7' | 'current_month' | 'specific_month';

interface RowSet {
  bets: Bet[];
  statusFilter: BetStatus | 'all';
  filterType: FilterType;
  monthFilter: string; // MM (01-12) when filterType === 'specific_month'
  yearFilter: string; // YYYY when filterType === 'specific_month'
  accountFilter: string; // '' = all, otherwise account name
}

export default function DashboardPage({ session }: { session: Session | null }) {
  const [state, setState] = useState<RowSet>({
    bets: [],
    statusFilter: 'all',
    filterType: 'all',
    monthFilter: '',
    yearFilter: '',
    accountFilter: '',
  });
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState<Set<string>>(new Set());
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [accountBalances, setAccountBalances] = useState<{ account: string; balance: number; captured_at: string }[]>([]);
  const [showManualModal, setShowManualModal] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<{ bet: Bet } | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [editBet, setEditBet] = useState<Bet | null>(null);
  const [showSiteSettings, setShowSiteSettings] = useState(false);
  const [mgmtSettings, setMgmtSettings] = useState<ManagementSettings>(DEFAULT_MANAGEMENT_SETTINGS);

  useEffect(() => {
    try {
      const raw = localStorage.getItem('zen365-management-settings');
      if (raw) setMgmtSettings({ ...DEFAULT_MANAGEMENT_SETTINGS, ...JSON.parse(raw) });
    } catch {}
  }, []);

  // Helper: same local day (ignoring time)
  const isSameLocalDay = (first: Date, second: Date): boolean =>
    first.getFullYear() === second.getFullYear() &&
    first.getMonth() === second.getMonth() &&
    first.getDate() === second.getDate();

  // Apply filter based on filterType and month/year selections
  const applyFilter = (bets: Bet[]): Bet[] => {
    const now = new Date();
    switch (state.filterType) {
      case 'all':
        return bets;
      case 'today':
        return bets.filter(bet => isSameLocalDay(new Date(bet.timestamp), now));
      case 'today_yesterday': {
        const yesterday = new Date(now);
        yesterday.setDate(now.getDate() - 1);
        return bets.filter(bet =>
          isSameLocalDay(new Date(bet.timestamp), now) ||
          isSameLocalDay(new Date(bet.timestamp), yesterday)
        );
      }
      case 'last7': {
        const limit = new Date(now);
        limit.setDate(now.getDate() - 6); // inclusive today + 6 days back = 7 days
        limit.setHours(0, 0, 0, 0);
        return bets.filter(bet => new Date(bet.timestamp) >= limit);
      }
      case 'current_month':
        return bets.filter(bet => {
          const d = new Date(bet.timestamp);
          return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
        });
      case 'specific_month': {
        const month = parseInt(state.monthFilter, 10);
        const year = parseInt(state.yearFilter, 10);
        if (isNaN(month) || isNaN(year)) return bets;
        return bets.filter(bet => {
          const d = new Date(bet.timestamp);
          return d.getMonth() === month - 1 && d.getFullYear() === year;
        });
      }
      default:
        return bets;
    }
  };

  const load = useCallback(async () => {
    try {
      const [bets, balances] = await Promise.all([fetchBets(), fetchAccountBalances()]);
      setState(s => ({ ...s, bets }));
      setAccountBalances(balances);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível carregar as apostas.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const onFocus = () => void load();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [load]);

  // Memoized filtered bets based on all filters
  const filtered = useMemo(() => {
    return applyFilter(state.bets).filter(bet => {
      if (state.statusFilter !== 'all' && bet.status !== state.statusFilter) return false;
      if (state.accountFilter && bet.account !== state.accountFilter) return false;
      return true;
    });
  }, [state.bets, state.statusFilter, state.filterType, state.monthFilter, state.yearFilter, state.accountFilter]);

  const summary = useMemo(() => {
    const pending = filtered.filter(b => b.status === 'pending');
    const won = filtered.filter(b => b.status === 'won');
    const lost = filtered.filter(b => b.status === 'lost');
    const totalStaked = calculateTotalStaked(filtered);
    const profit = calculateProfitForBets(filtered);
    const roi = calculateROI(filtered);
    const unitSize = mgmtSettings.defaultStake || 50;
    const profitInStakes = unitSize > 0 ? profit / unitSize : 0;
    return {
      totalStaked,
      pendingCount: pending.length,
      pendingStake: pending.reduce((a, b) => a + b.stake, 0),
      wonCount: won.length,
      lostCount: lost.length,
      profit,
      roi,
      profitInStakes,
      unitSize,
    };
  }, [filtered, mgmtSettings]);

  // Month options (fixed list)
  const monthOptions = useMemo(() => {
    return Array.from({ length: 12 }, (_, i) => {
      const monthNum = i + 1;
      const label = new Date(2024, i, 1).toLocaleDateString('pt-BR', { month: 'long' });
      return { value: String(monthNum).padStart(2, '0'), label };
    });
  }, []);

  // Year options (distinct years from bets + current year)
  const yearOptions = useMemo(() => {
    const years = new Set(state.bets.map(b => new Date(b.timestamp).getFullYear()));
    years.add(new Date().getFullYear());
    return [...years].sort((a, b) => b - a).map(year => ({
      value: String(year),
      label: String(year),
    }));
  }, [state.bets]);

  const accounts = useMemo(() => {
    const set = new Set(state.bets.map(b => b.account).filter((a): a is string => Boolean(a)));
    return [...set].sort();
  }, [state.bets]);

  const setStatus = useCallback(
    async (bet: Bet, status: BetStatus) => {
      if (bet.status === status) return;
      let actualReturn: number | null = null;
      if (status === 'won' || status === 'cashout') {
        const raw = window.prompt('Informe o retorno real recebido (vazio para usar o retorno potencial):', String(bet.potentialReturn ?? ''));
        if (raw === null) return; // cancelled
        const parsed = raw.trim() === '' ? null : Number(raw.replace(',', '.'));
        if (parsed !== null && !Number.isFinite(parsed)) {
          setNotice('');
          setError('Valor inválido para o retorno.');
          return;
        }
        actualReturn = parsed;
      } else if (status === 'lost') {
        actualReturn = 0;
      } else if (status === 'void') {
        actualReturn = bet.stake;
      }

      setWorking(w => new Set(w).add(bet.id));
      setError('');
      try {
        const mutation = buildStatusMutation(bet, status, actualReturn);
        const results = await applyMutations([mutation]);
        const conflicting = results.some(r => r.status === 'conflict');
        const bets = await fetchBets();
        setState(s => ({ ...s, bets }));
        setNotice(conflicting ? 'Houve um conflito de versão; o registro do servidor foi carregado acima.' : 'Status atualizado.');
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Não foi possível atualizar o status.');
      } finally {
        setWorking(w => {
          const next = new Set(w);
          next.delete(bet.id);
          return next;
        });
      }
    },
    [],
  );

  const removeBet = useCallback(async (bet: Bet) => {
    setConfirmDelete({ bet });
  }, []);

  const confirmRemoveBet = useCallback(async () => {
    if (!confirmDelete) return;
    const bet = confirmDelete.bet;
    setConfirmDelete(null);
    setWorking(w => new Set(w).add(bet.id));
    setError('');
    try {
      await applyMutations([buildDeleteMutation(bet)]);
      const bets = await fetchBets();
      setState(s => ({ ...s, bets }));
      setNotice('Aposta excluída.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível excluir a aposta.');
    } finally {
      setWorking(w => {
        const next = new Set(w);
        next.delete(bet.id);
        return next;
      });
    }
  }, [confirmDelete]);

  const clearAll = useCallback(() => {
    setConfirmClearAll(true);
  }, []);

  const confirmClearAllBets = useCallback(async () => {
    setConfirmClearAll(false);
    setError('');
    setWorking(new Set(state.bets.map(b => b.id)));
    try {
      const mutations = state.bets.map(buildDeleteMutation);
      const { bets, conflicts } = await applyThenRefresh(() => mutations, state.bets);
      setState(s => ({ ...s, bets }));
      setNotice(conflicts ? 'Alguns registros entraram em conflito e foram preservados.' : 'Histórico limpo.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível limpar o histórico.');
    } finally {
      setWorking(new Set());
    }
  }, [state.bets]);

  return (
    <div className="container">
      <header className="topbar">
        <div className="brand">
          <img src="/logo.png" alt="Zen365" className="brand-logo" />
          {APP_NAME}
        </div>
        <nav className="topbar-nav">
          <a href="/dashboard" className="topbar-nav-link active">Dashboard</a>
          <a href="/analysis" className="topbar-nav-link">Análise</a>
          <a href="/gestao" className="topbar-nav-link">Gestão</a>
        </nav>
        <div className="topbar-actions">
          <button className="btn-settings" onClick={() => setShowSiteSettings(true)} title="Configurações"><GearIcon /></button>
          <ThemeToggle />
          <span className="user-email">{session?.user.email}</span>
          <button className="btn btn-ghost btn-sm" onClick={() => supabase.auth.signOut()}>
            Sair
          </button>
        </div>
      </header>

      {error && <div className="msg error">{error}</div>}
      {notice && <div className="msg ok">{notice}</div>}

      <button className="btn btn-ghost" onClick={() => void clearAll()} style={{ marginBottom: 16 }}>
        Limpar histórico
      </button>

      {accountBalances.length > 0 && (
        <section className="accounts-summary">
          {accountBalances
            .filter(ab => !/recompensas?|ao[- ]vivo|registre[- ]se|login|logout|depositar|saldo|bônus|bonus|freebet|free[- ]bet|cashout|meu[^\w]|conta[^\w]|pagina|página|inicio|início|ajuda|configura|notifica|mensagem|chat|promo|oferta|cassino|esportes|resultados|minha conta|meus dados/i.test(ab.account))
            .map(ab => (
            <div className="account-card" key={ab.account}>
              <span className="account-name">{ab.account}</span>
              <span className="account-balance">{formatMoney(ab.balance)}</span>
              <span className="account-updated">Atualizado {new Date(ab.captured_at).toLocaleDateString('pt-BR')}</span>
            </div>
          ))}
        </section>
      )}

      <section className="summary">
        <div className="card">
          <div className="label">Total apostado</div>
          <div className="value">{formatMoney(summary.totalStaked)}</div>
        </div>
        <div className="card">
          <div className="label">Pendentes</div>
          <div className="value">
            {summary.pendingCount} · {formatMoney(summary.pendingStake)}
          </div>
        </div>
        <div className="card">
          <div className="label">Ganhas</div>
          <div className="value">{summary.wonCount}</div>
        </div>
        <div className="card">
          <div className="label">Perdidas</div>
          <div className="value">{summary.lostCount}</div>
        </div>
        <div className="card">
          <div className="label">Lucro</div>
          <div className="value" style={{ color: summary.profit < 0 ? 'var(--lost)' : summary.profit > 0 ? 'var(--won)' : 'inherit' }}>
            {formatMoney(summary.profit)}
          </div>
        </div>
        <div className="card">
          <div className="label">ROI</div>
          <div className="value" style={{ color: summary.roi < 0 ? 'var(--lost)' : summary.roi > 0 ? 'var(--won)' : 'inherit' }}>
            {summary.roi >= 0 ? '+' : ''}{summary.roi.toFixed(1)}%
          </div>
        </div>
        <div className="card">
          <div className="label">Lucro (stakes)</div>
          <div className="value" style={{ color: summary.profitInStakes < 0 ? 'var(--lost)' : summary.profitInStakes > 0 ? 'var(--won)' : 'inherit' }}>
            {summary.profitInStakes >= 0 ? '+' : ''}{summary.profitInStakes.toFixed(2)}
          </div>
          <div className="sub">unidade: {formatMoney(summary.unitSize)}</div>
        </div>
      </section>

      <Charts bets={filtered} />

      <div className="filter-bar">
        <label>Filtrar por status:</label>
        <select
          aria-label="Filtrar por status"
          value={state.statusFilter}
          onChange={e => setState(s => ({ ...s, statusFilter: e.target.value as BetStatus | 'all' }))}
        >
          <option value="all">Todos os status</option>
          <option value="pending">Pendentes</option>
          <option value="won">Ganhas</option>
          <option value="lost">Perdidas</option>
          <option value="void">Volta</option>
          <option value="cashout">Cash Out</option>
        </select>

        <label>Filtrar por período:</label>
        <select
          aria-label="Filtrar por período"
          value={state.filterType}
          onChange={e => {
            const value = e.target.value as FilterType;
            setState(s => ({
              ...s,
              filterType: value,
              // reset month/year when leaving specific_month
              monthFilter: value === 'specific_month' ? s.monthFilter : '',
              yearFilter: value === 'specific_month' ? s.yearFilter : '',
            }));
          }}
        >
          <option value="all">Todas</option>
          <option value="today">Hoje</option>
          <option value="today_yesterday">Hoje e ontem</option>
          <option value="last7">Últimos 7 dias</option>
          <option value="current_month">Mês atual</option>
          <option value="specific_month">Escolher mês</option>
        </select>

        {state.filterType === 'specific_month' && (
          <>
            <label>Mês:</label>
            <select
              aria-label="Filtrar por mês"
              value={state.monthFilter}
              onChange={e => setState(s => ({ ...s, monthFilter: e.target.value }))}
            >
              <option value="">--</option>
              {monthOptions.map(opt => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <label>Ano:</label>
            <select
              aria-label="Filtrar por ano"
              value={state.yearFilter}
              onChange={e => setState(s => ({ ...s, yearFilter: e.target.value }))}
            >
              <option value="">--</option>
              {yearOptions.map(opt => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </>
        )}

        <label>Filtrar por conta:</label>
        <select aria-label="Filtrar por conta" value={state.accountFilter} onChange={e => setState(s => ({ ...s, accountFilter: e.target.value }))}>
          <option value="">Todas as contas</option>
          {accounts.map(acc => (
            <option key={acc} value={acc}>
              {acc}
            </option>
          ))}
        </select>

        <button className="btn-add-bet" onClick={() => setShowManualModal(true)} title="Adicionar aposta manual">
          <span className="btn-add-icon">+</span> Aposta Manual
        </button>
      </div>

      {loading ? (
        <div className="table-wrap">
          <div className="empty">Carregando apostas…</div>
        </div>
      ) : (
        <BetTable bets={filtered} working={working} onSetStatus={setStatus} onDelete={removeBet} onEdit={setEditBet} />
      )}

      {showManualModal && (
        <ManualBetModal
          onClose={() => setShowManualModal(false)}
          onSaved={() => { setShowManualModal(false); void load(); }}
        />
      )}

      {confirmDelete && (
        <ConfirmModal
          title="Excluir aposta"
          message={`Tem certeza que deseja excluir esta aposta?`}
          confirmLabel="Excluir"
          onConfirm={() => void confirmRemoveBet()}
          onCancel={() => setConfirmDelete(null)}
        />
      )}

      {confirmClearAll && (
        <ConfirmModal
          title="Limpar histórico"
          message={`Tem certeza que deseja excluir todas as ${state.bets.length} apostas? Esta ação não pode ser desfeita.`}
          confirmLabel="Limpar tudo"
          onConfirm={() => void confirmClearAllBets()}
          onCancel={() => setConfirmClearAll(false)}
        />
      )}

      {showSiteSettings && <SiteSettings onClose={() => { setShowSiteSettings(false); void load(); }} />}

      {editBet && <EditBetModal bet={editBet} onClose={() => setEditBet(null)} onSaved={() => { setEditBet(null); void load(); }} />}
    </div>
  );
}