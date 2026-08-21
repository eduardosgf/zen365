import { useCallback, useEffect, useMemo, useState, Component, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import type { Bet, AnalysisFilters } from '@zen365/domain';
import { normalizeBetForAnalysis } from '@zen365/domain';
import FilterBar from '../components/analysis/FilterBar';
import SummaryCards from '../components/analysis/SummaryCards';
import EventsTable from '../components/analysis/EventsTable';
import LeaguesTable from '../components/analysis/LeaguesTable';
import PlayersTable from '../components/analysis/PlayersTable';
import PlayerMarketTable from '../components/analysis/PlayerMarketTable';
import MatchMarketTable from '../components/analysis/MatchMarketTable';
import EventProfitChart from '../components/analysis/EventProfitChart';
import LeagueProfitChart from '../components/analysis/LeagueProfitChart';
import GearIcon from '../components/GearIcon';
import SiteSettings from '../components/SiteSettings';
import ThemeToggle from '../components/ThemeToggle';
import { fetchBets } from '../lib/api';
import { useAnalysis, type AnalysisResult } from '../hooks/useAnalysis';
import { APP_NAME, supabase } from '../supabase';

type Tab = 'events' | 'players' | 'playerMarkets' | 'matchMarkets' | 'leagues';

const DEFAULT_FILTERS: AnalysisFilters = {
  period: 'all',
  sport: 'all',
  league: '',
  market: '',
  minBets: 1,
};

class ErrorBoundary extends Component<{ children: ReactNode; onReset?: () => void }, { error: string | null }> {
  state = { error: null as string | null };
  static getDerivedStateFromError(err: unknown) { return { error: err instanceof Error ? err.message : 'Erro inesperado.' }; }
  render() {
    if (this.state.error) {
      return (
        <div className="msg error" style={{ margin: 16 }}>
          {this.state.error}
          <button className="btn btn-ghost btn-sm" style={{ marginLeft: 8 }} onClick={() => { this.setState({ error: null }); this.props.onReset?.(); }}>
            Tentar novamente
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function AnalysisPage({ session }: { session: Session | null }) {
  const [bets, setBets] = useState<Bet[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<Tab>('events');
  const [filters, setFilters] = useState<AnalysisFilters>(DEFAULT_FILTERS);
  const [showSiteSettings, setShowSiteSettings] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await fetchBets();
      setBets(data);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro ao carregar apostas.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const normalizedBets = useMemo(() => bets.map(b => normalizeBetForAnalysis(b)), [bets]);

  const analysis: AnalysisResult = useAnalysis(normalizedBets, filters);

  const handleFilterChange = useCallback((partial: Partial<AnalysisFilters>) => {
    setFilters(f => ({ ...f, ...partial }));
  }, []);

  const tabContent = useMemo(() => {
    switch (tab) {
      case 'events':
        return <EventsTable events={analysis.events} bets={normalizedBets} />;
      case 'players':
        return <PlayersTable players={analysis.players} bets={normalizedBets} />;
      case 'playerMarkets':
        return <PlayerMarketTable playerMarkets={analysis.playerMarkets} bets={normalizedBets} />;
      case 'matchMarkets':
        return <MatchMarketTable matchMarkets={analysis.matchMarkets} bets={normalizedBets} />;
      case 'leagues':
        return <LeaguesTable leagues={analysis.leagues} bets={normalizedBets} />;
    }
  }, [tab, analysis, normalizedBets]);

  return (
    <div className="container">
      <header className="topbar">
        <div className="brand">
          <img src="/logo.png" alt="Zen365" className="brand-logo" />
          {APP_NAME}
        </div>
        <nav className="topbar-nav">
          <a href="/dashboard" className="topbar-nav-link">Dashboard</a>
          <a href="/analysis" className="topbar-nav-link active">Análise</a>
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

      <FilterBar
        filters={filters}
        leagues={analysis.leagueOptions}
        markets={analysis.marketOptions}
        onChange={handleFilterChange}
      />

      {loading ? (
        <div className="empty">Carregando…</div>
      ) : (
        <ErrorBoundary>
          <SummaryCards stats={analysis.summary} totalFiltered={analysis.summary.totalBets} />

          <section className="analysis-charts">
            <EventProfitChart events={analysis.events} />
            <LeagueProfitChart leagues={analysis.leagues} />
          </section>

          <div className="analysis-tabs">
            <button className={`tab-btn${tab === 'events' ? ' active' : ''}`} onClick={() => setTab('events')}>
              Eventos ({analysis.events.length})
            </button>
            <button className={`tab-btn${tab === 'players' ? ' active' : ''}`} onClick={() => setTab('players')}>
              Jogadores ({analysis.players.length})
            </button>
            <button className={`tab-btn${tab === 'playerMarkets' ? ' active' : ''}`} onClick={() => setTab('playerMarkets')}>
              Jogador + Mercado ({analysis.playerMarkets.length})
            </button>
            <button className={`tab-btn${tab === 'matchMarkets' ? ' active' : ''}`} onClick={() => setTab('matchMarkets')}>
              Mercados da Partida ({analysis.matchMarkets.length})
            </button>
            <button className={`tab-btn${tab === 'leagues' ? ' active' : ''}`} onClick={() => setTab('leagues')}>
              Ligas ({analysis.leagues.length})
            </button>
          </div>

          {tabContent}
        </ErrorBoundary>
      )}

      {showSiteSettings && <SiteSettings onClose={() => setShowSiteSettings(false)} />}
    </div>
  );
}
