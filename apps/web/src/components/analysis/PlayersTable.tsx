import { useMemo, useState } from 'react';
import type { PlayerStats, NormalizedBet } from '@zen365/domain';
import { formatMoney } from '../../lib/format';
import BetModal from './BetModal';

type PlayerSortField = 'profit' | 'roi' | 'winRate' | 'totalBets' | 'totalStaked' | 'eventCount';
type SortDir = 'asc' | 'desc';

interface PlayersTableProps {
  players: PlayerStats[];
  bets: NormalizedBet[];
}

const COLUMNS: Array<{ key: PlayerSortField; label: string }> = [
  { key: 'profit', label: 'Lucro' },
  { key: 'roi', label: 'ROI' },
  { key: 'winRate', label: 'Win%' },
  { key: 'totalBets', label: 'Apostas' },
  { key: 'totalStaked', label: 'Apostado' },
  { key: 'eventCount', label: 'Eventos' },
];

function sortPlayers(players: PlayerStats[], field: PlayerSortField, dir: SortDir): PlayerStats[] {
  const sorted = [...players].sort((a, b) => {
    const av = a[field];
    const bv = b[field];
    if (typeof av === 'number' && typeof bv === 'number') return av - bv;
    return String(av).localeCompare(String(bv));
  });
  return dir === 'desc' ? sorted.reverse() : sorted;
}

export default function PlayersTable({ players, bets }: PlayersTableProps) {
  const [field, setField] = useState<PlayerSortField>('profit');
  const [dir, setDir] = useState<SortDir>('desc');
  const sorted = useMemo(() => sortPlayers(players, field, dir), [players, field, dir]);
  const [modalPlayer, setModalPlayer] = useState<string | null>(null);

  const onSort = (f: PlayerSortField) => {
    if (f === field) setDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setField(f); setDir('desc'); }
  };

  const modalBets = useMemo(() => {
    if (!modalPlayer) return [];
    return bets.filter(b => b.player === modalPlayer);
  }, [bets, modalPlayer]);

  if (sorted.length === 0) return <div className="empty">Nenhum jogador encontrado.</div>;

  return (
    <>
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Jogador</th>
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
            {sorted.map(p => (
              <tr key={p.player} className="clickable-row" onClick={() => setModalPlayer(p.player)}>
                <td className="text-cell">{p.player}</td>
                <td className={p.profit < 0 ? 'negative' : p.profit > 0 ? 'positive' : ''}>{formatMoney(p.profit)}</td>
                <td>{p.roi.toFixed(1)}%</td>
                <td>{p.winRate.toFixed(1)}%</td>
                <td>{p.totalBets}</td>
                <td>{formatMoney(p.totalStaked)}</td>
                <td>{p.eventCount}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {modalPlayer && (
        <BetModal title={modalPlayer} bets={modalBets} onClose={() => setModalPlayer(null)} />
      )}
    </>
  );
}
