import { useMemo, useState } from 'react';
import type { PlayerMarketStats, NormalizedBet } from '@zen365/domain';
import { formatMoney } from '../../lib/format';
import BetModal from './BetModal';

type SortField = 'profit' | 'roi' | 'winRate' | 'totalBets' | 'totalStaked' | 'eventCount';
type SortDir = 'asc' | 'desc';

interface PlayerMarketTableProps {
  playerMarkets: PlayerMarketStats[];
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

function sortData(items: PlayerMarketStats[], field: SortField, dir: SortDir): PlayerMarketStats[] {
  const sorted = [...items].sort((a, b) => {
    const av = a[field];
    const bv = b[field];
    if (typeof av === 'number' && typeof bv === 'number') return av - bv;
    return String(av).localeCompare(String(bv));
  });
  return dir === 'desc' ? sorted.reverse() : sorted;
}

export default function PlayerMarketTable({ playerMarkets, bets }: PlayerMarketTableProps) {
  const [field, setField] = useState<SortField>('profit');
  const [dir, setDir] = useState<SortDir>('desc');
  const sorted = useMemo(() => sortData(playerMarkets, field, dir), [playerMarkets, field, dir]);
  const [modalKey, setModalKey] = useState<string | null>(null);

  const onSort = (f: SortField) => {
    if (f === field) setDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setField(f); setDir('desc'); }
  };

  const modalBets = useMemo(() => {
    if (!modalKey) return [];
    const [player, market] = modalKey.split('|||');
    return bets.filter(b => b.player === player && b.marketCategory === market);
  }, [bets, modalKey]);

  if (sorted.length === 0) return <div className="empty">Nenhum mercado de jogador encontrado.</div>;

  return (
    <>
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Jogador</th>
              <th>Mercado</th>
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
            {sorted.map(pm => (
              <tr key={`${pm.player}|||${pm.market}`} className="clickable-row" onClick={() => setModalKey(`${pm.player}|||${pm.market}`)}>
                <td className="text-cell">{pm.player}</td>
                <td className="text-cell">{pm.market}</td>
                <td className={pm.profit < 0 ? 'negative' : pm.profit > 0 ? 'positive' : ''}>{formatMoney(pm.profit)}</td>
                <td>{pm.roi.toFixed(1)}%</td>
                <td>{pm.winRate.toFixed(1)}%</td>
                <td>{pm.totalBets}</td>
                <td>{formatMoney(pm.totalStaked)}</td>
                <td>{pm.eventCount}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {modalKey && (
        <BetModal title={modalKey.split('|||').join(' — ')} bets={modalBets} onClose={() => setModalKey(null)} />
      )}
    </>
  );
}
