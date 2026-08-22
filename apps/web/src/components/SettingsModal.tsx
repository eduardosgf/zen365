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
  onSave?: (settings: ManagementSettings) => void;
}

export default function SettingsModal({ onClose, onSave }: Props) {
  const [form, setForm] = useState<ManagementSettings>(loadSettings);
  const [saved, setSaved] = useState(false);

  const handleSave = () => {
    saveSettings(form);
    onSave?.(form);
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
          <div className="settings-divider" />
          <h4 style={{ margin: '0 0 12px', fontSize: 14, fontWeight: 600 }}>Notificações</h4>
          <div className="form-row" style={{ alignItems: 'center' }}>
            <label>Ativar notificações</label>
            <label className="toggle-switch" style={{ cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={form.notificationsEnabled}
                onChange={e => update({ notificationsEnabled: e.target.checked })}
              />
              <span className="toggle-slider" />
            </label>
          </div>
          {form.notificationsEnabled && (
            <>
              <div className="form-row" style={{ alignItems: 'center' }}>
                <label>Notificar ao ganhar (green)</label>
                <label className="toggle-switch" style={{ cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={form.notifyOnGreen}
                    onChange={e => update({ notifyOnGreen: e.target.checked })}
                  />
                  <span className="toggle-slider" />
                </label>
              </div>
              <div className="form-row" style={{ alignItems: 'center' }}>
                <label>Notificar ao perder</label>
                <label className="toggle-switch" style={{ cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={form.notifyOnLoss}
                    onChange={e => update({ notifyOnLoss: e.target.checked })}
                  />
                  <span className="toggle-slider" />
                </label>
              </div>
              <div className="form-row" style={{ alignItems: 'center' }}>
                <label>Notificar ao apostar</label>
                <label className="toggle-switch" style={{ cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={form.notifyOnBetPlaced}
                    onChange={e => update({ notifyOnBetPlaced: e.target.checked })}
                  />
                  <span className="toggle-slider" />
                </label>
              </div>
              <div className="form-row" style={{ alignItems: 'center' }}>
                <label>Limites por conta</label>
                <label className="toggle-switch" style={{ cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={form.perAccountLimits}
                    onChange={e => update({ perAccountLimits: e.target.checked })}
                  />
                  <span className="toggle-slider" />
                </label>
                <span className="form-hint">{form.perAccountLimits ? 'Meta/limite individual por conta bet365' : 'Meta/limite somando todas as contas'}</span>
              </div>
              <div className="form-row">
                <label>Meta diária</label>
                <input
                  type="number"
                  className="form-input"
                  value={form.dailyGoal ?? ''}
                  onChange={e => update({ dailyGoal: e.target.value ? Number(e.target.value) : null })}
                  placeholder="R$ 500,00"
                />
                <span className="form-hint">Lucro alvo no dia. Notifica quando atingir.</span>
              </div>
              <div className="form-row" style={{ alignItems: 'center' }}>
                <label>Notificar meta diária</label>
                <label className="toggle-switch" style={{ cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={form.notifyOnDailyGoal}
                    onChange={e => update({ notifyOnDailyGoal: e.target.checked })}
                  />
                  <span className="toggle-slider" />
                </label>
              </div>
              <div className="form-row" style={{ alignItems: 'center' }}>
                <label>Notificar limite de perda</label>
                <label className="toggle-switch" style={{ cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={form.notifyOnLossLimit}
                    onChange={e => update({ notifyOnLossLimit: e.target.checked })}
                  />
                  <span className="toggle-slider" />
                </label>
                <span className="form-hint">Usa o "Limite de perda diária" definido acima</span>
              </div>
            </>
          )}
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
