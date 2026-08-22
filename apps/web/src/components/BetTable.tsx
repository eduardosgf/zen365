import { useRef, useState, useCallback, useEffect } from 'react';
import type { Bet, BetStatus } from '@zen365/domain';
import { formatDate, formatMoney, statusLabel } from '../lib/format';

const TERMINAL_STATUSES: BetStatus[] = ['won', 'lost', 'void', 'cashout'];

function looksLikeMatchup(text: string): boolean {
  return /\s+x\s+/i.test(text) || /\s+vs\.?\s+/i.test(text);
}

function deriveMulti(bet: Bet): { isMulti: boolean; isBetBuilder: boolean; selCount: number; selections: string[]; markets: string[]; matches: string[] } {
  const parsePipe = (val: string | null | undefined) =>
    val && val.includes('|') ? val.split('|').map(s => s.trim()).filter(Boolean) : [];

  const isBetBuilder = bet.isMultiple && bet.event === 'Criar Aposta';

  const rawMatches = parsePipe(bet.event ?? undefined);
  const validMatches = rawMatches.filter(looksLikeMatchup);

  if (bet.isMultiple && bet.multiSelections && bet.multiSelections.length > 1) {
    const selCount = bet.multiSelections.length;

    if (isBetBuilder) {
      const match = bet.team1 && bet.team2 ? `${bet.team1} x ${bet.team2}` : (bet.team1 || bet.event || 'Confronto 1');
      return {
        isMulti: true,
        isBetBuilder: true,
        selCount,
        selections: bet.multiSelections,
        markets: (bet.multiMarkets && bet.multiMarkets.length === selCount) ? bet.multiMarkets : parsePipe(bet.market ?? undefined),
        matches: [match],
      };
    }

    const filledMatches = validMatches.length > 0
      ? [...validMatches, ...Array.from({ length: Math.max(0, selCount - validMatches.length) }, (_, i) => `Confronto ${validMatches.length + i + 1}`)]
      : Array.from({ length: selCount }, (_, i) => `Confronto ${i + 1}`);
    const fallbackMarkets = parsePipe(bet.market ?? undefined);
    return {
      isMulti: true,
      isBetBuilder: false,
      selCount,
      selections: bet.multiSelections,
      markets: (bet.multiMarkets && bet.multiMarkets.length === selCount) ? bet.multiMarkets : fallbackMarkets,
      matches: filledMatches,
    };
  }
  if (bet.selection && bet.selection.includes('|')) {
    const selections = parsePipe(bet.selection);
    const markets = parsePipe(bet.market ?? undefined);
    if (selections.length > 1) {
      const filledMatches = validMatches.length > 0
        ? [...validMatches, ...Array.from({ length: Math.max(0, selections.length - validMatches.length) }, (_, i) => `Confronto ${validMatches.length + i + 1}`)]
        : Array.from({ length: selections.length }, (_, i) => `Confronto ${i + 1}`);
      return {
        isMulti: true,
        isBetBuilder: false,
        selCount: selections.length,
        selections,
        markets,
        matches: filledMatches,
      };
    }
  }
  return { isMulti: false, isBetBuilder: false, selCount: 0, selections: [], markets: [], matches: [] };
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

            const { isMulti, isBetBuilder, selCount, selections, markets, matches } = deriveMulti(bet);

            const eventDisplay = isBetBuilder
              ? 'Criar Aposta'
              : isMulti
                ? multipleLabel(selCount)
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
                  {isBetBuilder ? (
                    matches[0] || '—'
                  ) : isMulti ? (
                    <MultiTooltip
                      label="Times"
                      items={matches}
                      renderLine={(item) => <>{item}</>}
                    />
                  ) : (
                    bet.team1 && bet.team2 ? `${bet.team1} x ${bet.team2}` : '—'
                  )}
                </td>
                <td>
                  {isBetBuilder ? (
                    <MultiTooltip
                      label="Mercados"
                      items={selections}
                      renderLine={(item, i) => (
                        <>{item}<br/><span className="multi-market">{markets[i] ?? '—'}</span></>
                      )}
                    />
                  ) : isMulti ? (
                    <MultiTooltip
                      label="Mercados"
                      items={matches}
                      renderLine={(item, i) => (
                        <>{item}<br/><span className="multi-market">{markets[i] ?? '—'}</span></>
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
                    <button className="btn-icon btn-edit" disabled={busy} onClick={() => onEdit(bet)} title="Editar">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>
                        <path d="m15 5 4 4"/>
                      </svg>
                    </button>
                    <button className="btn-icon btn-delete" disabled={busy} onClick={() => onDelete(bet)} title="Excluir">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M3 6h18"/>
                        <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/>
                        <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>
                        <line x1="10" y1="11" x2="10" y2="17"/>
                        <line x1="14" y1="11" x2="14" y2="17"/>
                      </svg>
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
