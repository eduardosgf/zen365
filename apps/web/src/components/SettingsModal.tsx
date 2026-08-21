import { useState } from 'react';
import type { ManagementSettings } from '@zen365/domain';
import { DEFAULT_MANAGEMENT_SETTINGS } from '@zen365/domain';

const SETTINGS_KEY = 'zen365-management-settings';

function loadSettings(): ManagementSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) return { ...DEFAULT_MANAGEMENT_SETTINGS, ...JSON.parse(raw) };
  } catch {}
  return DEFAULT_MANAGEMENT_SETTINGS;
}

function saveSettings(s: ManagementSettings) {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch {}
}

interface Props {
  onClose: () => void;
}

export default function SettingsModal({ onClose }: Props) {
  const [form, setForm] = useState<ManagementSettings>(loadSettings);
  const [saved, setSaved] = useState(false);

  const handleSave = () => {
    saveSettings(form);
    setSaved(true);
    setTimeout(() => { setSaved(false); onClose(); }, 600);
  };

  const update = (patch: Partial<ManagementSettings>) => {
    setForm(f => ({ ...f, ...patch }));
    setSaved(false);
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 480 }}>
        <div className="modal-header">
          <h3>⚙️ Configurações</h3>
          <button className="btn-close" onClick={onClose}>✕</button>
        </div>
        <div className="settings-form">
          <div className="form-row">
            <label>Banca inicial</label>
            <input
              type="number"
              className="form-input"
              value={form.initialBankroll || ''}
              onChange={e => update({ initialBankroll: Number(e.target.value) })}
              placeholder="R$ 0,00"
            />
            <span className="form-hint">Valor de referência para curva de banca e drawdown. Se 0, usa saldo da conta.</span>
          </div>
          <div className="form-row">
            <label>Stake padrão</label>
            <input
              type="number"
              className="form-input"
              value={form.defaultStake}
              onChange={e => update({ defaultStake: Number(e.target.value) })}
              placeholder="R$ 50,00"
            />
          </div>
          <div className="form-row">
            <label>Método</label>
            <select
              className="form-input"
              value={form.stakeMethod}
              onChange={e => update({ stakeMethod: e.target.value as any })}
            >
              <option value="fixed">Valor fixo</option>
              <option value="percent">Percentual da banca</option>
            </select>
          </div>
          {form.stakeMethod === 'percent' && (
            <div className="form-row">
              <label>Percentual</label>
              <input
                type="number"
                className="form-input"
                value={form.defaultStakePercent}
                onChange={e => update({ defaultStakePercent: Number(e.target.value) })}
                step="0.1"
                placeholder="1,00%"
              />
            </div>
          )}
          <div className="form-row">
            <label>Limite de perda diária</label>
            <input
              type="number"
              className="form-input"
              value={form.dailyLossLimit ?? ''}
              onChange={e => update({ dailyLossLimit: e.target.value ? Number(e.target.value) : null })}
              placeholder="R$ 200,00"
            />
          </div>
          <div className="form-row">
            <label>Limite de perda semanal</label>
            <input
              type="number"
              className="form-input"
              value={form.weeklyLossLimit ?? ''}
              onChange={e => update({ weeklyLossLimit: e.target.value ? Number(e.target.value) : null })}
              placeholder="R$ 500,00"
            />
          </div>
          <div className="form-row">
            <label>Stake máxima</label>
            <input
              type="number"
              className="form-input"
              value={form.maxStake ?? ''}
              onChange={e => update({ maxStake: e.target.value ? Number(e.target.value) : null })}
              placeholder="R$ 200,00"
            />
          </div>
          <div className="form-row">
            <label>Exposição máxima (%)</label>
            <input
              type="number"
              className="form-input"
              value={form.maxExposurePercent ?? ''}
              onChange={e => update({ maxExposurePercent: e.target.value ? Number(e.target.value) : null })}
              step="0.1"
              placeholder="10%"
            />
          </div>
          <div className="form-row">
            <label>Drawdown máximo (%)</label>
            <input
              type="number"
              className="form-input"
              value={form.maxDrawdownPercent ?? ''}
              onChange={e => update({ maxDrawdownPercent: e.target.value ? Number(e.target.value) : null })}
              step="0.1"
              placeholder="15%"
            />
          </div>
          <div className="form-actions">
            <button className="btn btn-ghost" onClick={onClose}>Cancelar</button>
            <button className="btn btn-primary" onClick={handleSave}>
              {saved ? '✓ Salvo' : 'Salvar'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
