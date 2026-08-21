import type { NormalizedBet } from '@zen365/domain';
import { formatMoney, formatDate } from '../../lib/format';

interface BetModalProps {
  title: string;
  bets: NormalizedBet[];
  onClose: () => void;
}

export default function BetModal({ title, bets, onClose }: BetModalProps) {
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>{title}</h3>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>
        <div className="modal-body">
          <table className="data-table modal-table">
            <thead>
              <tr>
                <th>Data</th>
                <th>Confronto</th>
                <th>Mercado</th>
                <th>Odd</th>
                <th>Apostado</th>
                <th>Retorno</th>
                <th>Lucro</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {bets.map((b) => {
                const profit = b.profit ?? 0;
                return (
                  <tr key={b.id || b.fingerprint}>
                    <td className="muted">{formatDate(b.timestamp)}</td>
                    <td className="text-cell">{b.normalizedEvent || b.event || '—'}</td>
                    <td className="text-cell">{b.market || '—'}</td>
                    <td>{b.odds ? b.odds.toFixed(2) : '—'}</td>
                    <td>{formatMoney(b.stake)}</td>
                    <td>{formatMoney(b.actualReturn ?? b.potentialReturn)}</td>
                    <td className={profit > 0 ? 'positive' : profit < 0 ? 'negative' : ''}>
                      {formatMoney(profit)}
                    </td>
                    <td>
                      <span className={`status-badge status-${b.status}`}>
                        {b.status === 'won' ? 'Ganhou' : b.status === 'lost' ? 'Perdeu' : b.status === 'pending' ? 'Pendente' : b.status === 'void' ? 'Volta' : b.status}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
