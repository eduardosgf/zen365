import { useState } from 'react';
import type { Bet, BetStatus } from '@zen365/domain';
import { formatDate, formatMoney, statusLabel } from '../lib/format';

const TERMINAL_STATUSES: BetStatus[] = ['won', 'lost', 'void', 'cashout'];

const MULTI_HEADER_RE = /^(dupla|tripla|múltiplas seleções|multipla)/i;

function deriveMulti(bet: Bet): { isMulti: boolean; selCount: number; selections: string[]; markets: string[] } {
  // Source 1: stored fields (future-proof)
  if (bet.isMultiple && bet.multiSelections && bet.multiSelections.length > 1) {
    return { isMulti: true, selCount: bet.multiSelections.length, selections: bet.multiSelections, markets: bet.multiMarkets ?? [] };
  }
  // Source 2: market text is "Dupla"/"Tripla"/etc. — derive from selection pipe-split
  if (bet.market && MULTI_HEADER_RE.test(bet.market)) {
    const selections = (bet.selection || '').split('|').map(s => s.trim()).filter(Boolean);
    const markets = bet.multiMarkets ?? selections.map(() => bet.market!);
    if (selections.length > 1) {
      return { isMulti: true, selCount: selections.length, selections, markets };
    }
  }
  // Source 3: selection contains pipe separators (from content.js multi extraction)
  if (bet.selection && bet.selection.includes('|')) {
    const selections = bet.selection.split('|').map(s => s.trim()).filter(Boolean);
    const markets = bet.multiMarkets ?? [];
    if (selections.length > 1) {
      return { isMulti: true, selCount: selections.length, selections, markets };
    }
  }
  return { isMulti: false, selCount: 0, selections: [], markets: [] };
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
  const [show, setShow] = useState(false);
  return (
    <span className="multi-cell" onMouseEnter={() => setShow(true)} onMouseLeave={() => setShow(false)}>
      <span className="multi-label">{label}</span>
      {show && (
        <span className="multi-tooltip">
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

            const { isMulti, selCount, selections, markets } = deriveMulti(bet);

            const eventDisplay = isMulti
              ? multipleLabel(selCount)
              : (bet.selection ?? bet.event ?? '—');

            const allSameMarket = isMulti && markets.length > 0 && markets.every(m => m === markets[0]);
            const marketDisplay = isMulti
              ? (allSameMarket ? markets[0] : (bet.market ?? '—'))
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
                      items={selections}
                      renderLine={(sel, i) => (
                        <>{sel}{markets[i] && !allSameMarket ? <span className="multi-market"> — {markets[i]}</span> : null}</>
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
                      items={selections}
                      renderLine={(sel, i) => (
                        <>{sel}<br/><span className="multi-market">{markets[i] ?? bet.market ?? '—'}</span></>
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
