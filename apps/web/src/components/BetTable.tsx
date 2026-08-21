import type { Bet, BetStatus } from '@zen365/domain';
import { formatDate, formatMoney, statusLabel } from '../lib/format';

const TERMINAL_STATUSES: BetStatus[] = ['won', 'lost', 'void', 'cashout'];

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
            return (
              <tr key={bet.id}>
                <td className="col-secondary tnum">{formatDate(bet.timestamp)}</td>
                <td className="col-secondary">{bet.account ?? '—'}</td>
                <td>{bet.selection ?? bet.event ?? '—'}</td>
                <td className="col-secondary">
                  {bet.isMultiple ? 'Múltipla' : (bet.team1 && bet.team2 ? `${bet.team1} x ${bet.team2}` : '—')}
                </td>
                <td>{bet.market ?? '—'}</td>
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
