import { useMemo, useState } from 'react';
import type { LeagueStats, NormalizedBet } from '@zen365/domain';
import { formatMoney } from '../../lib/format';
import BetModal from './BetModal';

type SortField = 'profit' | 'roi' | 'winRate' | 'totalBets' | 'totalStaked' | 'eventCount';
type SortDir = 'asc' | 'desc';

interface LeaguesTableProps {
  leagues: LeagueStats[];
  bets: NormalizedBet[];
}

const COLUMNS: Array<{ key: SortField; label: string }> = [
  { key: 'profit', label: 'Lucro' },
  { key: 'roi', label: 'ROI' },
  { key: 'winRate', label: 'Win%' },
  { key: 'totalBets', label: 'Apostas' },
  { key: 'totalStaked', label: 'Apostado' },
  { key: 'eventCount', label: 'Eventos' },
];

function sortLeagues(leagues: LeagueStats[], field: SortField, dir: SortDir): LeagueStats[] {
  const sorted = [...leagues].sort((a, b) => {
    const av = a[field];
    const bv = b[field];
    if (typeof av === 'number' && typeof bv === 'number') return av - bv;
    return String(av).localeCompare(String(bv));
  });
  return dir === 'desc' ? sorted.reverse() : sorted;
}

export default function LeaguesTable({ leagues, bets }: LeaguesTableProps) {
  const [field, setField] = useState<SortField>('profit');
  const [dir, setDir] = useState<SortDir>('desc');
  const sorted = useMemo(() => sortLeagues(leagues, field, dir), [leagues, field, dir]);
  const [modalLeague, setModalLeague] = useState<string | null>(null);

  const onSort = (f: SortField) => {
    if (f === field) setDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setField(f); setDir('desc'); }
  };

  const modalBets = useMemo(() => {
    if (!modalLeague) return [];
    return bets.filter(b => b.league === modalLeague);
  }, [bets, modalLeague]);

  if (sorted.length === 0) return <div className="empty">Nenhuma liga encontrada.</div>;

  return (
    <>
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Liga / Competição</th>
              {COLUMNS.map(c => {
                const active = field === c.key;
                const arrow = active ? (dir === 'asc' ? ' ↑' : ' ↓') : '';
                return (
                  <th key={c.key}>
                    <button className={`sort-toggle${active ? ' active' : ''}`} onClick={() => onSort(c.key)}>
                      {c.label}{arrow}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {sorted.map(lg => (
              <tr key={lg.league} className="clickable-row" onClick={() => setModalLeague(lg.league)}>
                <td className="text-cell">{lg.league}</td>
                <td className={lg.profit < 0 ? 'negative' : lg.profit > 0 ? 'positive' : ''}>{formatMoney(lg.profit)}</td>
                <td>{lg.roi.toFixed(1)}%</td>
                <td>{lg.winRate.toFixed(1)}%</td>
                <td>{lg.totalBets}</td>
                <td>{formatMoney(lg.totalStaked)}</td>
                <td>{lg.eventCount}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {modalLeague && (
        <BetModal title={modalLeague} bets={modalBets} onClose={() => setModalLeague(null)} />
      )}
    </>
  );
}
