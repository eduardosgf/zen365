import { useState } from 'react';
import {
  formatMoney,
  formatDate,
} from '../lib/format';
import { useManagement } from '../hooks/useManagement';
import type { ManagementPeriod, ManagementSettings } from '@zen365/domain';
import ThemeToggle from '../components/ThemeToggle';
import BetModal from '../components/analysis/BetModal';

const APP_NAME = import.meta.env.VITE_APP_NAME || 'Zen365';

const PERIOD_OPTIONS: { value: ManagementPeriod; label: string }[] = [
  { value: 'today', label: 'Hoje' },
  { value: '7days', label: '7 dias' },
  { value: '30days', label: '30 dias' },
  { value: 'month', label: 'Este mês' },
  { value: 'all', label: 'Tudo' },
];

export default function ManagementPage() {
  const m = useManagement();
  const [settingsTab, setSettingsTab] = useState(false);
  const [modalBet, setModalBet] = useState<any>(null);
  const [chartFilter, setChartFilter] = useState<'year' | 'month' | 'week'>('year');
  const [hoveredDot, setHoveredDot] = useState<{ idx: number; x: number; y: number } | null>(null);

  if (m.loading) {
    return (
      <div className="container">
        <header className="topbar">
          <div className="brand"><img src="/logo.png" alt="Zen365" className="brand-logo" />{APP_NAME}</div>
          <nav className="topbar-nav">
            <a href="/dashboard" className="topbar-nav-link">Dashboard</a>
            <a href="/analysis" className="topbar-nav-link">Análise</a>
            <a href="/gestao" className="topbar-nav-link active">Gestão</a>
          </nav>
          <div className="topbar-actions"><ThemeToggle /></div>
        </header>
        <div className="management-loading">
          <div className="card-skeleton" /><div className="card-skeleton" /><div className="card-skeleton" /><div className="card-skeleton" />
          <div className="chart-skeleton" />
        </div>
      </div>
    );
  }

  if (m.error && !m.bets.length) {
    return (
      <div className="container">
        <header className="topbar">
          <div className="brand"><img src="/logo.png" alt="Zen365" className="brand-logo" />{APP_NAME}</div>
          <nav className="topbar-nav">
            <a href="/dashboard" className="topbar-nav-link">Dashboard</a>
            <a href="/analysis" className="topbar-nav-link">Análise</a>
            <a href="/gestao" className="topbar-nav-link active">Gestão</a>
          </nav>
          <div className="topbar-actions"><ThemeToggle /></div>
        </header>
        <div className="empty">{m.error}</div>
      </div>
    );
  }

  if (!m.bets.length) {
    return (
      <div className="container">
        <header className="topbar">
          <div className="brand"><img src="/logo.png" alt="Zen365" className="brand-logo" />{APP_NAME}</div>
          <nav className="topbar-nav">
            <a href="/dashboard" className="topbar-nav-link">Dashboard</a>
            <a href="/analysis" className="topbar-nav-link">Análise</a>
            <a href="/gestao" className="topbar-nav-link active">Gestão</a>
          </nav>
          <div className="topbar-actions"><ThemeToggle /></div>
        </header>
        <div className="empty">Ainda não há dados suficientes para mostrar sua gestão de banca.</div>
      </div>
    );
  }

  const previousPeriodProfit = m.period !== 'all'
    ? (() => {
        const allResolved = m.bets.filter(b => b.status !== 'pending');
        const now = new Date();
        let prevFrom: Date | undefined;
        let prevTo: Date | undefined;
        if (m.period === 'today') {
          prevTo = new Date(now.getFullYear(), now.getMonth(), now.getDate());
          prevFrom = new Date(prevTo.getTime() - 24 * 60 * 60 * 1000);
        } else if (m.period === '7days') {
          prevTo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
          prevFrom = new Date(prevTo.getTime() - 7 * 24 * 60 * 60 * 1000);
        } else if (m.period === '30days') {
          prevTo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
          prevFrom = new Date(prevTo.getTime() - 30 * 24 * 60 * 60 * 1000);
        } else if (m.period === 'month') {
          prevTo = new Date(now.getFullYear(), now.getMonth(), 1);
          prevFrom = new Date(prevTo.getFullYear(), prevTo.getMonth(), 1);
        }
        if (!prevFrom || !prevTo) return null;
        const prev = allResolved.filter(b => {
          const d = new Date(b.timestamp);
          return d >= prevFrom! && d < prevTo!;
        });
        return prev.reduce((s, b) => s + (b.profit ?? 0), 0);
      })()
    : null;

  const profitChangePct = previousPeriodProfit != null && previousPeriodProfit !== 0
    ? ((m.periodPerformance.profit - previousPeriodProfit) / Math.abs(previousPeriodProfit)) * 100
    : null;

  const healthLabel = m.riskStatus.status === 'normal' ? 'Normal' : m.riskStatus.status === 'attention' ? 'Atenção' : 'Crítico';
  const healthEmoji = m.riskStatus.status === 'normal' ? '🟢' : m.riskStatus.status === 'attention' ? '🟡' : '🔴';

  return (
    <div className="container">
      <header className="topbar">
        <div className="brand"><img src="/logo.png" alt="Zen365" className="brand-logo" />{APP_NAME}</div>
        <nav className="topbar-nav">
          <a href="/dashboard" className="topbar-nav-link">Dashboard</a>
          <a href="/analysis" className="topbar-nav-link">Análise</a>
          <a href="/gestao" className="topbar-nav-link active">Gestão</a>
        </nav>
        <div className="topbar-actions">
          <ThemeToggle />
        </div>
      </header>

      <div className="management-header">
        <div>
          <h1 className="management-title">Gestão</h1>
          <p className="management-subtitle">Controle sua banca, exposição e risco.</p>
        </div>
        <div className="management-header-right">
          <button className="btn-settings" onClick={() => setSettingsTab(true)} title="Configurações de gestão">
            ⚙️
          </button>
          <div className="management-period">
            <span className="period-label">Período</span>
            <div className="period-buttons">
              {PERIOD_OPTIONS.map(opt => (
                <button
                  key={opt.value}
                  className={`period-btn${m.period === opt.value ? ' active' : ''}`}
                  onClick={() => m.setPeriod(opt.value)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {m.riskStatus.alerts.length > 0 && (
        <div className="management-alerts">
          {m.riskStatus.alerts.map((alert, i) => (
            <div key={i} className={`alert alert-${m.riskStatus.status}`}>⚠️ {alert}</div>
          ))}
        </div>
      )}

      <div className="management-cards">
        <div className="mgmt-card">
          <div className="mgmt-card-label">Banca atual</div>
          <div className="mgmt-card-value">{formatMoney(m.bankroll || m.currentBalance)}</div>
          <div className="mgmt-card-sub">
            {m.profit >= 0 ? '+' : ''}{formatMoney(m.profit)} desde o início
          </div>
        </div>
        <div className="mgmt-card">
          <div className="mgmt-card-label">Lucro</div>
          <div className="mgmt-card-value" style={{ color: m.profit > 0 ? 'var(--won)' : m.profit < 0 ? 'var(--lost)' : 'var(--text)' }}>
            {m.profit >= 0 ? '+' : ''}{formatMoney(m.profit)}
          </div>
          {profitChangePct != null && (
            <div className="mgmt-card-sub" style={{ color: profitChangePct >= 0 ? 'var(--won)' : 'var(--lost)' }}>
              {profitChangePct >= 0 ? '↑' : '↓'} {Math.abs(profitChangePct).toFixed(1)}% vs período anterior
            </div>
          )}
        </div>
        <div className="mgmt-card">
          <div className="mgmt-card-label">ROI</div>
          <div className="mgmt-card-value" style={{ color: m.roi > 0 ? 'var(--won)' : m.roi < 0 ? 'var(--lost)' : 'var(--text)' }}>
            {m.roi >= 0 ? '+' : ''}{m.roi.toFixed(1)}%
          </div>
          <div className="mgmt-card-sub">{formatMoney(m.totalStaked)} apostados</div>
        </div>
        <div className="mgmt-card">
          <div className="mgmt-card-label">Drawdown</div>
          <div className="mgmt-card-value" style={{ color: 'var(--lost)' }}>
            {m.drawdown.current.toFixed(1)}%
          </div>
          <div className="mgmt-card-sub">Maior: {m.drawdown.max.toFixed(1)}%</div>
        </div>
      </div>

      <div className="management-health">
        <div className="health-card">
          <div className="health-status">
            <span className="health-emoji">{healthEmoji}</span>
            <span className="health-label">{healthLabel}</span>
          </div>
          <div className="health-items">
            <div className="health-item">
              <span>Exposição atual</span>
              <strong>{m.exposurePct.toFixed(1)}%</strong>
            </div>
            <div className="health-item">
              <span>Stake média</span>
              <strong>{m.stakeStats.avgPercent.toFixed(2)}%</strong>
            </div>
            <div className="health-item">
              <span>Drawdown</span>
              <strong>{Math.abs(m.drawdown.current).toFixed(1)}%</strong>
            </div>
          </div>
        </div>
      </div>

      <div className="management-section">
        <div className="section-header">
          <h2 className="section-title">Evolução da banca</h2>
          <div className="chart-filters">
            {(['week', 'month', 'year'] as const).map(f => (
              <button key={f} className={`period-btn${chartFilter === f ? ' active' : ''}`} onClick={() => setChartFilter(f)}>
                {f === 'week' ? 'Semana' : f === 'month' ? 'Mês' : 'Ano'}
              </button>
            ))}
          </div>
        </div>
        <div className="bankroll-chart-container">
          {(() => {
            const now = new Date();
            let cutoff: Date | undefined;
            if (chartFilter === 'week') cutoff = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
            else if (chartFilter === 'month') cutoff = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
            else cutoff = new Date(now.getFullYear(), 0, 1);

            const filtered = chartFilter === 'year' && !cutoff
              ? m.bankrollTimeline
              : m.bankrollTimeline.filter(t => !t.date || new Date(t.date) >= cutoff!);

            if (filtered.length < 2) {
              return <div className="empty" style={{ padding: '40px 0' }}>Dados insuficientes para gráfico de evolução.</div>;
            }

            const values = filtered.map(t => t.value);
            const min = Math.min(...values);
            const max = Math.max(...values);
            const range = max - min || 1;
            const pad = 20;
            const w = Math.max(filtered.length * 40, 400);
            const h = 200;

            return (
              <div className="bankroll-chart-simple" style={{ position: 'relative' }}>
                <svg viewBox={`0 0 ${w} ${h}`} className="bankroll-svg"
                  onMouseLeave={() => setHoveredDot(null)}>
                  {(() => {
                    const points = filtered.map((t, i) => {
                      const x = pad + (i / (filtered.length - 1)) * (w - pad * 2);
                      const y = pad + (1 - (t.value - min) / range) * (h - pad * 2);
                      return `${x},${y}`;
                    });
                    return (
                      <>
                        <polyline fill="none" stroke="var(--accent)" strokeWidth="2" points={points.join(' ')} />
                        {filtered.map((t, i) => {
                          const x = pad + (i / (filtered.length - 1)) * (w - pad * 2);
                          const y = pad + (1 - (t.value - min) / range) * (h - pad * 2);
                          return (
                            <circle key={i} cx={x} cy={y} r="4" fill="var(--accent)"
                              style={{ cursor: 'pointer', transition: 'r 0.15s' }}
                              onMouseEnter={(e) => {
                                const rect = (e.target as SVGElement).closest('.bankroll-chart-simple')!.getBoundingClientRect();
                                const svgRect = (e.target as SVGElement).closest('svg')!.getBoundingClientRect();
                                setHoveredDot({
                                  idx: i,
                                  x: svgRect.left + (x / w) * svgRect.width - rect.left,
                                  y: svgRect.top + (y / h) * svgRect.height - rect.top,
                                });
                              }}
                            />
                          );
                        })}
                      </>
                    );
                  })()}
                </svg>
                {hoveredDot && filtered[hoveredDot.idx] && (
                  <div className="chart-tooltip" style={{
                    position: 'absolute',
                    left: hoveredDot.x,
                    top: hoveredDot.y - 10,
                    transform: 'translate(-50%, -100%)',
                    pointerEvents: 'none',
                  }}>
                    <div className="tt-row">
                      <span>Data</span>
                      <strong>{filtered[hoveredDot.idx].date ? formatDate(filtered[hoveredDot.idx].date!) : 'Início'}</strong>
                    </div>
                    <div className="tt-row">
                      <span>Banca</span>
                      <strong>{formatMoney(filtered[hoveredDot.idx].value)}</strong>
                    </div>
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      </div>

      <div className="management-section">
        <h2 className="section-title">Exposição atual</h2>
        <div className="exposure-summary">
          <div className="exposure-stat">
            <span>Exposição</span>
            <strong>{formatMoney(m.exposure)}</strong>
          </div>
          <div className="exposure-stat">
            <span>% da banca</span>
            <strong>{m.exposurePct.toFixed(1)}%</strong>
          </div>
          <div className="exposure-stat">
            <span>Apostas abertas</span>
            <strong>{m.openBets.length}</strong>
          </div>
        </div>
        {m.openBets.length > 0 ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Evento</th>
                  <th>Mercado</th>
                  <th>Odd</th>
                  <th>Apostado</th>
                  <th>Possível retorno</th>
                </tr>
              </thead>
              <tbody>
                {[...m.openBets].sort((a, b) => b.stake - a.stake).map(bet => (
                  <tr key={bet.id} className="clickable" onClick={() => setModalBet(bet)}>
                    <td>{bet.event || bet.selection || '--'}</td>
                    <td>{bet.market || '--'}</td>
                    <td>{bet.odds?.toFixed(2) || '--'}</td>
                    <td>{formatMoney(bet.stake)}</td>
                    <td>{formatMoney(bet.potentialReturn)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty">Nenhuma aposta em aberto.</div>
        )}
      </div>

      <div className="management-grid">
        <div className="management-section">
          <h2 className="section-title">Gestão de Stake</h2>
          <div className="stake-grid">
            <div className="stake-item">
              <span>Stake média</span>
              <strong>{formatMoney(m.stakeStats.average)}</strong>
            </div>
            <div className="stake-item">
              <span>Stake máxima</span>
              <strong>{formatMoney(m.stakeStats.max)}</strong>
            </div>
            <div className="stake-item">
              <span>Stake mínima</span>
              <strong>{formatMoney(m.stakeStats.min)}</strong>
            </div>
            <div className="stake-item">
              <span>Stake média (% da banca)</span>
              <strong>{m.stakeStats.avgPercent.toFixed(2)}%</strong>
            </div>
          </div>
        </div>

        <div className="management-section">
          <h2 className="section-title">Drawdown</h2>
          <div className="stake-grid">
            <div className="stake-item">
              <span>Atual</span>
              <strong style={{ color: 'var(--lost)' }}>{m.drawdown.current.toFixed(1)}%</strong>
            </div>
            <div className="stake-item">
              <span>Maior</span>
              <strong style={{ color: 'var(--lost)' }}>{m.drawdown.max.toFixed(1)}%</strong>
            </div>
            <div className="stake-item">
              <span>Pico da banca</span>
              <strong>{formatMoney(m.drawdown.peak)}</strong>
            </div>
            <div className="stake-item">
              <span>Fundo</span>
              <strong>{formatMoney(m.drawdown.trough)}</strong>
            </div>
            <div className="stake-item">
              <span>Dias em drawdown</span>
              <strong>{m.drawdown.daysInDrawdown}</strong>
            </div>
          </div>
        </div>
      </div>

      <div className="management-section">
        <h2 className="section-title">Performance</h2>
        <div className="performance-grid">
          {(['today', '7days', '30days', 'all'] as ManagementPeriod[]).map(per => {
            const pp = m.periodPerformance;
            const label = per === 'today' ? 'Hoje' : per === '7days' ? '7 dias' : per === '30days' ? '30 dias' : 'Total';
            const display = per === m.period ? pp : null;
            return (
              <div key={per} className={`performance-card${per === m.period ? ' active' : ''}`}>
                <div className="perf-label">{label}</div>
                {display ? (
                  <>
                    <div className="perf-profit" style={{ color: display.profit >= 0 ? 'var(--won)' : 'var(--lost)' }}>
                      {display.profit >= 0 ? '+' : ''}{formatMoney(display.profit)}
                    </div>
                    <div className="perf-roi">{display.roi.toFixed(1)}%</div>
                    <div className="perf-staked">{formatMoney(display.totalStaked)} apostados</div>
                  </>
                ) : (
                  <div className="perf-empty">--</div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {settingsTab && (
        <div className="modal-overlay" onClick={() => setSettingsTab(false)}>
          <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 480 }}>
            <div className="modal-header">
              <h3>⚙️ Configurações de Gestão</h3>
              <button className="btn-close" onClick={() => setSettingsTab(false)}>✕</button>
            </div>
            <SettingsForm settings={m.settings} onSave={async (s) => { await m.saveSettings(s); setSettingsTab(false); }} />
          </div>
        </div>
      )}

      {modalBet && (
        <BetModal title={modalBet.event || 'Detalhes da aposta'} bets={[modalBet]} onClose={() => setModalBet(null)} />
      )}
    </div>
  );
}

function SettingsForm({ settings, onSave }: { settings: ManagementSettings; onSave: (s: Partial<ManagementSettings>) => Promise<void> }) {
  const [form, setForm] = useState({ ...settings });
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    await onSave(form);
    setSaving(false);
  };

  return (
    <div className="settings-form">
      <div className="form-row">
        <label>Banca inicial</label>
        <input
          type="number"
          className="form-input"
          value={form.initialBankroll || ''}
          onChange={e => setForm(f => ({ ...f, initialBankroll: Number(e.target.value) }))}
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
          onChange={e => setForm(f => ({ ...f, defaultStake: Number(e.target.value) }))}
          placeholder="R$ 50,00"
        />
      </div>
      <div className="form-row">
        <label>Método</label>
        <select
          className="form-input"
          value={form.stakeMethod}
          onChange={e => setForm(f => ({ ...f, stakeMethod: e.target.value as any }))}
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
            onChange={e => setForm(f => ({ ...f, defaultStakePercent: Number(e.target.value) }))}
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
          onChange={e => setForm(f => ({ ...f, dailyLossLimit: e.target.value ? Number(e.target.value) : null }))}
          placeholder="R$ 200,00"
        />
      </div>
      <div className="form-row">
        <label>Limite de perda semanal</label>
        <input
          type="number"
          className="form-input"
          value={form.weeklyLossLimit ?? ''}
          onChange={e => setForm(f => ({ ...f, weeklyLossLimit: e.target.value ? Number(e.target.value) : null }))}
          placeholder="R$ 500,00"
        />
      </div>
      <div className="form-row">
        <label>Stake máxima</label>
        <input
          type="number"
          className="form-input"
          value={form.maxStake ?? ''}
          onChange={e => setForm(f => ({ ...f, maxStake: e.target.value ? Number(e.target.value) : null }))}
          placeholder="R$ 200,00"
        />
      </div>
      <div className="form-row">
        <label>Exposição máxima (%)</label>
        <input
          type="number"
          className="form-input"
          value={form.maxExposurePercent ?? ''}
          onChange={e => setForm(f => ({ ...f, maxExposurePercent: e.target.value ? Number(e.target.value) : null }))}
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
          onChange={e => setForm(f => ({ ...f, maxDrawdownPercent: e.target.value ? Number(e.target.value) : null }))}
          step="0.1"
          placeholder="15%"
        />
      </div>
      <div className="form-actions">
        <button className="btn btn-ghost" onClick={handleSave} disabled={saving}>
          {saving ? 'Salvando…' : 'Salvar'}
        </button>
      </div>
    </div>
  );
}
