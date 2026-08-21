import { useMemo, useState } from 'react';
import type { MatchMarketStats, NormalizedBet } from '@zen365/domain';
import { formatMoney } from '../../lib/format';
import BetModal from './BetModal';

type SortField = 'profit' | 'roi' | 'winRate' | 'totalBets' | 'totalStaked' | 'eventCount';
type SortDir = 'asc' | 'desc';

interface MatchMarketTableProps {
  matchMarkets: MatchMarketStats[];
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

function sortData(items: MatchMarketStats[], field: SortField, dir: SortDir): MatchMarketStats[] {
  const sorted = [...items].sort((a, b) => {
    const av = a[field];
    const bv = b[field];
    if (typeof av === 'number' && typeof bv === 'number') return av - bv;
    return String(av).localeCompare(String(bv));
  });
  return dir === 'desc' ? sorted.reverse() : sorted;
}

export default function MatchMarketTable({ matchMarkets, bets }: MatchMarketTableProps) {
  const [field, setField] = useState<SortField>('profit');
  const [dir, setDir] = useState<SortDir>('desc');
  const sorted = useMemo(() => sortData(matchMarkets, field, dir), [matchMarkets, field, dir]);
  const [modalMarket, setModalMarket] = useState<string | null>(null);

  const onSort = (f: SortField) => {
    if (f === field) setDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setField(f); setDir('desc'); }
  };

  const modalBets = useMemo(() => {
    if (!modalMarket) return [];
    return bets.filter(b => b.marketCategory === modalMarket);
  }, [bets, modalMarket]);

  if (sorted.length === 0) return <div className="empty">Nenhum mercado de partida encontrado.</div>;

  return (
    <>
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Mercado da Partida</th>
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
            {sorted.map(m => (
              <tr key={m.market} className="clickable-row" onClick={() => setModalMarket(m.market)}>
                <td className="text-cell">{m.market}</td>
                <td className={m.profit < 0 ? 'negative' : m.profit > 0 ? 'positive' : ''}>{formatMoney(m.profit)}</td>
                <td>{m.roi.toFixed(1)}%</td>
                <td>{m.winRate.toFixed(1)}%</td>
                <td>{m.totalBets}</td>
                <td>{formatMoney(m.totalStaked)}</td>
                <td>{m.eventCount}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {modalMarket && (
        <BetModal title={modalMarket} bets={modalBets} onClose={() => setModalMarket(null)} />
      )}
    </>
  );
}
