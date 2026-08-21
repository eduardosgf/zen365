import { useState } from 'react';
import type { Bet, BetStatus } from '@zen365/domain';
import { normalizeBet, createMutation } from '@zen365/domain';
import { applyMutations } from '../lib/api';

interface Props {
  bet: Bet;
  onClose: () => void;
  onSaved: () => void;
}

interface EditForm {
  timestamp: string;
  account: string;
  event: string;
  team1: string;
  team2: string;
  market: string;
  odds: string;
  stake: string;
  potentialReturn: string;
  actualReturn: string;
  status: BetStatus;
}

export default function EditBetModal({ bet, onClose, onSaved }: Props) {
  const toLocal = (iso: string) => {
    try {
      const d = new Date(iso);
      const pad = (n: number) => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    } catch { return ''; }
  };

  const [form, setForm] = useState<EditForm>({
    timestamp: toLocal(bet.timestamp),
    account: bet.account ?? '',
    event: bet.event ?? '',
    team1: bet.team1 ?? '',
    team2: bet.team2 ?? '',
    market: bet.market ?? '',
    odds: bet.odds != null ? String(bet.odds) : '',
    stake: String(bet.stake),
    potentialReturn: bet.potentialReturn != null ? String(bet.potentialReturn) : '',
    actualReturn: bet.actualReturn != null ? String(bet.actualReturn) : '',
    status: bet.status,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const set = (field: keyof EditForm, value: string) =>
    setForm(f => ({ ...f, [field]: value }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const stake = Number(form.stake.replace(',', '.'));
    if (!stake || stake <= 0) { setError('Informe o valor apostado.'); return; }

    const odds = form.odds ? Number(form.odds.replace(',', '.')) : null;
    const potentialReturn = form.potentialReturn
      ? Number(form.potentialReturn.replace(',', '.'))
      : odds !== null ? Number((stake * odds).toFixed(2)) : null;

    const actualReturn = form.actualReturn
      ? Number(form.actualReturn.replace(',', '.'))
      : null;

    const eventText = form.event || (form.team1 && form.team2 ? `${form.team1} x ${form.team2}` : form.team1 || form.team2 || null);

    const updated = normalizeBet({
      ...bet,
      timestamp: new Date(form.timestamp).toISOString(),
      event: eventText,
      selection: form.team1 || form.event || null,
      market: form.market || null,
      team1: form.team1 || null,
      team2: form.team2 || null,
      account: form.account || null,
      odds,
      stake,
      potentialReturn,
      actualReturn,
      status: form.status,
      statusSource: 'manual',
    });

    setSaving(true);
    setError('');
    try {
      const mutation = createMutation('upsert', { ...updated, version: bet.version });
      const results = await applyMutations([mutation]);
      const hasConflict = results.some(r => r.status === 'conflict');
      if (hasConflict) setError('Conflito de versão; tente novamente.');
      else onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 520 }}>
        <div className="modal-header">
          <h3>Editar Aposta</h3>
          <button className="btn-close" onClick={onClose}>✕</button>
        </div>
        <div style={{ padding: 20 }}>
          <form onSubmit={e => void handleSubmit(e)} className="manual-form">
            <div className="form-row">
              <label>
                <span className="form-label">Data</span>
                <input
                  type="datetime-local"
                  value={form.timestamp}
                  onChange={e => set('timestamp', e.target.value)}
                />
              </label>
              <label>
                <span className="form-label">Conta</span>
                <input
                  type="text"
                  placeholder="Ex: geanytnascimento"
                  value={form.account}
                  onChange={e => set('account', e.target.value)}
                />
              </label>
            </div>

            <label>
              <span className="form-label">Evento</span>
              <input
                type="text"
                placeholder="Ex: Inter (William) x AC Milan (Shelby)"
                value={form.event}
                onChange={e => set('event', e.target.value)}
              />
            </label>

            <div className="form-row">
              <label>
                <span className="form-label">Time 1</span>
                <input
                  type="text"
                  placeholder="Ex: Inter (William)"
                  value={form.team1}
                  onChange={e => set('team1', e.target.value)}
                />
              </label>
              <label>
                <span className="form-label">Time 2</span>
                <input
                  type="text"
                  placeholder="Ex: AC Milan (Shelby)"
                  value={form.team2}
                  onChange={e => set('team2', e.target.value)}
                />
              </label>
            </div>

            <label>
              <span className="form-label">Mercado</span>
              <input
                type="text"
                placeholder="Ex: Resultado Final, Over 2.5, Vitória"
                value={form.market}
                onChange={e => set('market', e.target.value)}
              />
            </label>

            <div className="form-row form-row-3">
              <label>
                <span className="form-label">Odd</span>
                <input
                  type="text"
                  placeholder="Ex: 2.10"
                  value={form.odds}
                  onChange={e => set('odds', e.target.value)}
                />
              </label>
              <label>
                <span className="form-label">Apostado (R$)</span>
                <input
                  type="text"
                  placeholder="Ex: 10.00"
                  value={form.stake}
                  onChange={e => set('stake', e.target.value)}
                  required
                />
              </label>
              <label>
                <span className="form-label">Retorno (R$)</span>
                <input
                  type="text"
                  placeholder="Automático se preencher a odd"
                  value={form.potentialReturn}
                  onChange={e => set('potentialReturn', e.target.value)}
                />
              </label>
            </div>

            {(form.status === 'won' || form.status === 'cashout') && (
              <label>
                <span className="form-label">Retorno real (R$)</span>
                <input
                  type="text"
                  placeholder="Se diferente do retorno potencial"
                  value={form.actualReturn}
                  onChange={e => set('actualReturn', e.target.value)}
                />
              </label>
            )}

            <label>
              <span className="form-label">Status</span>
              <select value={form.status} onChange={e => set('status', e.target.value)}>
                <option value="pending">Pendente</option>
                <option value="won">Ganhou</option>
                <option value="lost">Perdeu</option>
                <option value="void">Volta</option>
                <option value="cashout">Cash Out</option>
              </select>
            </label>

            {error && <div className="form-error">{error}</div>}

            <div className="form-actions">
              <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? 'Salvando…' : 'Salvar'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
