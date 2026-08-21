import { useState } from 'react';
import type { BetStatus } from '@zen365/domain';
import { createMutation, normalizeBet } from '@zen365/domain';
import { applyMutations } from '../lib/api';

interface ManualBetModalProps {
  onClose: () => void;
  onSaved: () => void;
}

interface ManualBetForm {
  timestamp: string;
  account: string;
  event: string;
  team1: string;
  team2: string;
  market: string;
  odds: string;
  stake: string;
  potentialReturn: string;
  status: BetStatus;
}

const nowLocal = () => {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const INITIAL: ManualBetForm = {
  timestamp: nowLocal(),
  account: '',
  event: '',
  team1: '',
  team2: '',
  market: '',
  odds: '',
  stake: '',
  potentialReturn: '',
  status: 'pending',
};

export default function ManualBetModal({ onClose, onSaved }: ManualBetModalProps) {
  const [form, setForm] = useState<ManualBetForm>(INITIAL);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const set = (field: keyof ManualBetForm, value: string) =>
    setForm(f => ({ ...f, [field]: value }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const stake = Number(form.stake.replace(',', '.'));
    if (!stake || stake <= 0) { setError('Informe o valor apostado.'); return; }

    const odds = form.odds ? Number(form.odds.replace(',', '.')) : null;
    const potentialReturn = form.potentialReturn
      ? Number(form.potentialReturn.replace(',', '.'))
      : odds !== null ? Number((stake * odds).toFixed(2)) : null;

    const eventText = form.event || (form.team1 && form.team2 ? `${form.team1} x ${form.team2}` : form.team1 || form.team2 || null);

    const bet = normalizeBet({
      id: crypto.randomUUID(),
      fingerprint: `manual:${crypto.randomUUID()}`,
      sourceKey: `manual:${crypto.randomUUID()}`,
      source: 'manual',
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
      actualReturn: null,
      status: form.status,
      statusSource: 'manual',
      profit: null,
      version: 1,
      overUnder: null,
      thresholdValue: null,
      playerFromTeams: null,
    });

    setSaving(true);
    setError('');
    try {
      const mutation = createMutation('upsert', bet);
      const results = await applyMutations([mutation]);
      const hasConflict = results.some(r => r.status === 'conflict');
      if (hasConflict) setError('Conflito de versão; tente novamente.');
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-overlay">
      <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 520 }}>
        <div className="modal-header">
          <h3>Aposta Manual</h3>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>
        <div className="modal-body" style={{ padding: 20 }}>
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
                {saving ? 'Salvando…' : 'Adicionar'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
