import type { AnalysisFilters, Sport } from '@zen365/domain';

interface FilterBarProps {
  filters: AnalysisFilters;
  leagues: string[];
  markets: string[];
  onChange: (f: Partial<AnalysisFilters>) => void;
}

export default function FilterBar({ filters, leagues, markets, onChange }: FilterBarProps) {
  return (
    <div className="analysis-filters">
      <div className="filter-group">
        <label>Período</label>
        <select value={filters.period} onChange={e => onChange({ period: e.target.value as AnalysisFilters['period'] })}>
          <option value="all">Todos</option>
          <option value="today">Hoje</option>
          <option value="7days">Últimos 7 dias</option>
          <option value="month">Mês atual</option>
          <option value="year">Ano atual</option>
          <option value="custom">Personalizado</option>
        </select>
      </div>

      {filters.period === 'custom' && (
        <>
          <div className="filter-group">
            <label>De</label>
            <input type="date" value={filters.dateFrom ?? ''} onChange={e => onChange({ dateFrom: e.target.value })} />
          </div>
          <div className="filter-group">
            <label>Até</label>
            <input type="date" value={filters.dateTo ?? ''} onChange={e => onChange({ dateTo: e.target.value })} />
          </div>
        </>
      )}

      <div className="filter-group">
        <label>Esporte</label>
        <select value={filters.sport} onChange={e => onChange({ sport: e.target.value as Sport | 'all' })}>
          <option value="all">Todos</option>
          <option value="esoccer">e-Soccer</option>
          <option value="futebol">Futebol</option>
          <option value="outro">Outro</option>
        </select>
      </div>

      <div className="filter-group">
        <label>Liga</label>
        <select value={filters.league} onChange={e => onChange({ league: e.target.value })}>
          <option value="">Todas</option>
          {leagues.map(l => <option key={l} value={l}>{l}</option>)}
        </select>
      </div>

      <div className="filter-group">
        <label>Mercado</label>
        <select value={filters.market} onChange={e => onChange({ market: e.target.value })}>
          <option value="">Todos</option>
          {markets.map(m => <option key={m} value={m}>{m}</option>)}
        </select>
      </div>

      <div className="filter-group">
        <label>Mín. apostas</label>
        <input type="number" min={1} max={100} value={filters.minBets} onChange={e => onChange({ minBets: Math.max(1, Number(e.target.value) || 1) })} />
      </div>
    </div>
  );
}
