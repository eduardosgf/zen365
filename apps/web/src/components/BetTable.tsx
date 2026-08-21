import { useRef, useState, useCallback, useEffect } from 'react';
import type { Bet, BetStatus } from '@zen365/domain';
import { formatDate, formatMoney, statusLabel } from '../lib/format';

const TERMINAL_STATUSES: BetStatus[] = ['won', 'lost', 'void', 'cashout'];

const MULTI_HEADER_RE = /^(dupla|tripla|múltiplas seleções|multipla)/i;

function deriveMulti(bet: Bet): { isMulti: boolean; selCount: number; selections: string[]; markets: string[]; matches: string[] } {
  if (bet.isMultiple && bet.multiSelections && bet.multiSelections.length > 1) {
    const matches = bet.event && bet.event.includes('|') ? bet.event.split('|').map(s => s.trim()).filter(Boolean) : [];
    return { isMulti: true, selCount: bet.multiSelections.length, selections: bet.multiSelections, markets: bet.multiMarkets ?? [], matches };
  }
  if (bet.selection && bet.selection.includes('|')) {
    const selections = bet.selection.split('|').map(s => s.trim()).filter(Boolean);
    const markets = bet.market && bet.market.includes('|')
      ? bet.market.split('|').map(s => s.trim()).filter(Boolean)
      : [];
    // event field stores matches "team1 x team2 | team1 x team2" for multiples
    const matches = bet.event && bet.event.includes('|') ? bet.event.split('|').map(s => s.trim()).filter(Boolean) : [];
    if (selections.length > 1) {
      return { isMulti: true, selCount: selections.length, selections, markets, matches };
    }
  }
  return { isMulti: false, selCount: 0, selections: [], markets: [], matches: [] };
}

function multipleLabel(count: number) {
  if (count === 2) return 'Dupla';
  if (count === 3) return 'Tripla';
  return 'Múltiplas Seleções';
}

interface Props {
  bets: Bet[];
  working: Set<string>;
  onSetStatus: (bet: Bet, status: BetStatus) => void;
  onDelete: (bet: Bet) => void;
  onEdit: (bet: Bet) => void;
}

function StatusBadge({ status }: { status: BetStatus }) {
  return <span className={`badge ${status}`}>{statusLabel(status)}</span>;
}

function MultiTooltip({ label, items, renderLine }: { label: string; items: string[]; renderLine: (item: string, i: number) => React.ReactNode }) {
  const triggerRef = useRef<HTMLSpanElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const [show, setShow] = useState(false);

  const updatePos = useCallback(() => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const tooltipW = 260;
    let left = rect.left + rect.width / 2 - tooltipW / 2;
    let top = rect.top - 8;
    if (left < 8) left = 8;
    if (left + tooltipW > window.innerWidth - 8) left = window.innerWidth - tooltipW - 8;
    setPos({ top, left });
  }, []);

  useEffect(() => {
    if (show) {
      updatePos();
      const onScroll = () => updatePos();
      window.addEventListener('scroll', onScroll, true);
      window.addEventListener('resize', onScroll);
      return () => {
        window.removeEventListener('scroll', onScroll, true);
        window.removeEventListener('resize', onScroll);
      };
    }
  }, [show, updatePos]);

  return (
    <span
      ref={triggerRef}
      className="multi-cell"
      onMouseEnter={() => setShow(true)}
      onMouseLeave={() => setShow(false)}
    >
      <span className="multi-label">{label}</span>
      {show && pos && (
        <span
          className="multi-tooltip"
          style={{ position: 'fixed', top: pos.top, left: pos.left, transform: 'translateY(-100%)' }}
        >
          {items.map((item, i) => <span key={i} className="multi-tooltip-line">{renderLine(item, i)}</span>)}
        </span>
      )}
    </span>
  );
}

export default function BetTable({ bets, working, onSetStatus, onDelete, onEdit }: Props) {
  if (!bets.length) {
    return (
      <div className="table-wrap">
        <div className="empty">Nenhuma aposta registrada ainda</div>
      </div>
    );
  }

  return (
    <div className="table-wrap" role="region" aria-label="Histórico de apostas">
      <table>
        <thead>
          <tr>
            <th scope="col">Data</th>
            <th scope="col">Conta</th>
            <th scope="col">Evento</th>
            <th scope="col">Times</th>
            <th scope="col">Mercado</th>
            <th scope="col" className="col-num">Odd</th>
            <th scope="col" className="col-num">Aposta</th>
            <th scope="col" className="col-num">Retorno</th>
            <th scope="col" className="col-status">Status</th>
            <th scope="col" className="col-num">Lucro</th>
            <th scope="col" className="col-actions">Ações</th>
          </tr>
        </thead>
        <tbody>
          {bets.map((bet) => {
            const busy = working.has(bet.id);
            const profitPos = bet.profit !== null && bet.profit > 0;
            const profitNeg = bet.profit !== null && bet.profit < 0;

            const { isMulti, selCount, selections, markets, matches } = deriveMulti(bet);

            const eventDisplay = isMulti
              ? (bet.event && !MULTI_HEADER_RE.test(bet.event) && bet.event.includes('|') ? multipleLabel(selCount) : (bet.event || multipleLabel(selCount)))
              : (bet.selection ?? bet.event ?? '—');

            const allSameMarket = isMulti && markets.length > 0 && markets.every(m => m === markets[0]);
            const marketDisplay = isMulti
              ? (allSameMarket ? markets[0] : 'Mercados')
              : (bet.market ?? '—');

            return (
              <tr key={bet.id}>
                <td className="col-secondary tnum">{formatDate(bet.timestamp)}</td>
                <td className="col-secondary">{bet.account ?? '—'}</td>
                <td>{eventDisplay}</td>
                <td>
                  {isMulti ? (
                    <MultiTooltip
                      label="Times"
                      items={matches.length ? matches : selections}
                      renderLine={(item, i) => (
                        <>{item}{markets[i] && !allSameMarket ? <span className="multi-market"> — {markets[i]}</span> : null}</>
                      )}
                    />
                  ) : (
                    bet.team1 && bet.team2 ? `${bet.team1} x ${bet.team2}` : '—'
                  )}
                </td>
                <td>
                  {isMulti && !allSameMarket ? (
                    <MultiTooltip
                      label="Mercados"
                      items={matches.length ? matches : selections}
                      renderLine={(item, i) => (
                        <>{item}<br/><span className="multi-market">{markets[i] ?? bet.market ?? '—'}</span></>
                      )}
                    />
                  ) : (
                    marketDisplay
                  )}
                </td>
                <td className="col-num">{bet.odds === null ? '—' : bet.odds.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</td>
                <td className="col-num">{formatMoney(bet.stake)}</td>
                <td className="col-num">{formatMoney(bet.actualReturn ?? bet.potentialReturn)}</td>
                <td className="col-status">
                  <StatusBadge status={bet.status} />
                </td>
                <td
                  className="col-num"
                  style={{
                    color: profitPos ? 'var(--won)' : profitNeg ? 'var(--lost)' : 'var(--text)',
                    fontWeight: 600,
                  }}
                >
                  {formatMoney(bet.profit)}
                </td>
                <td className="col-actions">
                  <div className="row-actions">
                    <select
                      className="status-select"
                      value={bet.status}
                      disabled={busy}
                      aria-label="Alterar status"
                      onChange={(e) => onSetStatus(bet, e.target.value as BetStatus)}
                    >
                      {bet.status === 'pending' ? <option value="pending">Pendente</option> : <option value={bet.status}>{statusLabel(bet.status)}</option>}
                      {TERMINAL_STATUSES.filter((s) => s !== bet.status).map((s) => (
                        <option key={s} value={s}>
                          {statusLabel(s)}
                        </option>
                      ))}
                    </select>
                    <button className="btn btn-sm" disabled={busy} onClick={() => onEdit(bet)}>
                      Editar
                    </button>
                    <button className="btn btn-sm" disabled={busy} onClick={() => onDelete(bet)}>
                      Excluir
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
