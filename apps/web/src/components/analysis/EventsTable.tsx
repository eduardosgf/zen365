import { useMemo, useState } from 'react';
import type { EventStats, NormalizedBet } from '@zen365/domain';
import { formatMoney } from '../../lib/format';
import BetModal from './BetModal';

type EventSortField = 'profit' | 'roi' | 'winRate' | 'totalBets' | 'totalStaked' | 'avgOdds' | 'maxProfit' | 'maxLoss';
type SortDir = 'asc' | 'desc';

interface EventsTableProps {
  events: EventStats[];
  bets: NormalizedBet[];
}

const COLUMNS: Array<{ key: EventSortField; label: string }> = [
  { key: 'profit', label: 'Lucro' },
  { key: 'roi', label: 'ROI' },
  { key: 'winRate', label: 'Win%' },
  { key: 'totalBets', label: 'Apostas' },
  { key: 'totalStaked', label: 'Apostado' },
  { key: 'avgOdds', label: 'Odd média' },
  { key: 'maxProfit', label: 'Maior ganho' },
  { key: 'maxLoss', label: 'Maior perda' },
];

function sortEvents(events: EventStats[], field: EventSortField, dir: SortDir): EventStats[] {
  const sorted = [...events].sort((a, b) => {
    const av = a[field];
    const bv = b[field];
    if (typeof av === 'number' && typeof bv === 'number') return av - bv;
    return String(av).localeCompare(String(bv));
  });
  return dir === 'desc' ? sorted.reverse() : sorted;
}

export default function EventsTable({ events, bets }: EventsTableProps) {
  const [field, setField] = useState<EventSortField>('profit');
  const [dir, setDir] = useState<SortDir>('desc');
  const sorted = useMemo(() => sortEvents(events, field, dir), [events, field, dir]);
  const [modalEvent, setModalEvent] = useState<string | null>(null);

  const onSort = (f: EventSortField) => {
    if (f === field) setDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setField(f); setDir('desc'); }
  };

  const modalBets = useMemo(() => {
    if (!modalEvent) return [];
    return bets.filter(b => b.normalizedEvent === modalEvent);
  }, [bets, modalEvent]);

  if (sorted.length === 0) return <div className="empty">Nenhum evento encontrado.</div>;

  return (
    <>
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Evento / Confronto</th>
              <th>Liga</th>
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
            {sorted.map(ev => (
              <tr key={ev.event} className="clickable-row" onClick={() => setModalEvent(ev.event)}>
                <td className="text-cell">{ev.event}</td>
                <td className="text-cell muted">{ev.league}</td>
                <td className={ev.profit < 0 ? 'negative' : ev.profit > 0 ? 'positive' : ''}>{formatMoney(ev.profit)}</td>
                <td>{ev.roi.toFixed(1)}%</td>
                <td>{ev.winRate.toFixed(1)}%</td>
                <td>{ev.totalBets}</td>
                <td>{formatMoney(ev.totalStaked)}</td>
                <td>{ev.avgOdds > 0 ? ev.avgOdds.toFixed(2) : '—'}</td>
                <td className="positive">{ev.maxProfit > 0 ? formatMoney(ev.maxProfit) : '—'}</td>
                <td className="negative">{ev.maxLoss < 0 ? formatMoney(ev.maxLoss) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {modalEvent && (
        <BetModal title={modalEvent} bets={modalBets} onClose={() => setModalEvent(null)} />
      )}
    </>
  );
}
