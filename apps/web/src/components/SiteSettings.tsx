import { useState } from 'react';
import { useTheme } from '../hooks/useTheme';

type Tab = 'geral' | 'tema' | 'idioma' | 'notificacoes' | 'pagamentos' | 'declaracao';

const TABS: { id: Tab; label: string }[] = [
  { id: 'geral', label: 'Geral' },
  { id: 'tema', label: 'Tema' },
  { id: 'idioma', label: 'Idioma' },
  { id: 'notificacoes', label: 'Notificações' },
  { id: 'pagamentos', label: 'Pagamentos' },
  { id: 'declaracao', label: 'Declaração' },
];

interface Props {
  onClose: () => void;
}

export default function SiteSettings({ onClose }: Props) {
  const [tab, setTab] = useState<Tab>('geral');
  const { theme, toggle } = useTheme();

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal site-settings-modal" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h3>Configurações</h3>
          <button className="btn-close" onClick={onClose}>✕</button>
        </div>
        <div className="site-settings-body">
          <nav className="site-settings-nav">
            {TABS.map(t => (
              <button
                key={t.id}
                className={`site-settings-nav-item${tab === t.id ? ' active' : ''}`}
                onClick={() => setTab(t.id)}
              >
                {t.label}
              </button>
            ))}
          </nav>
          <div className="site-settings-content">
            {tab === 'geral' && <GeralTab />}
            {tab === 'tema' && <TemaTab theme={theme} toggle={toggle} />}
            {tab === 'idioma' && <IdiomaTab />}
            {tab === 'notificacoes' && <NotificacoesTab />}
            {tab === 'pagamentos' && <PagamentosTab />}
            {tab === 'declaracao' && <DeclaracaoTab />}
          </div>
        </div>
      </div>
    </div>
  );
}

function GeralTab() {
  return (
    <div className="settings-section">
      <h4 className="settings-section-title">Geral</h4>
      <p className="settings-section-desc">Configurações gerais do sistema.</p>
      <div className="settings-placeholder">Em breve.</div>
    </div>
  );
}

function TemaTab({ theme, toggle }: { theme: string; toggle: () => void }) {
  return (
    <div className="settings-section">
      <h4 className="settings-section-title">Tema</h4>
      <div className="settings-row">
        <span>Aparência</span>
        <button className="btn btn-ghost btn-sm" onClick={toggle}>
          {theme === 'dark' ? '🌙 Escuro' : '☀️ Claro'}
        </button>
      </div>
    </div>
  );
}

function IdiomaTab() {
  return (
    <div className="settings-section">
      <h4 className="settings-section-title">Idioma</h4>
      <div className="settings-row">
        <span>Idioma do sistema</span>
        <select className="form-input" style={{ width: 180 }} disabled>
          <option>Português (BR)</option>
        </select>
      </div>
      <p className="settings-section-desc">Em breve: outros idiomas.</p>
    </div>
  );
}

function NotificacoesTab() {
  return (
    <div className="settings-section">
      <h4 className="settings-section-title">Notificações</h4>
      <p className="settings-section-desc">Em breve.</p>
    </div>
  );
}

function PagamentosTab() {
  return (
    <div className="settings-section">
      <h4 className="settings-section-title">Pagamentos</h4>
      <p className="settings-section-desc">Em breve.</p>
    </div>
  );
}

function DeclaracaoTab() {
  return (
    <div className="settings-section">
      <h4 className="settings-section-title">Declaração</h4>
      <p className="settings-section-desc">Em breve.</p>
    </div>
  );
}
