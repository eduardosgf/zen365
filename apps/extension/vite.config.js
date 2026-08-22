import { crx } from '@crxjs/vite-plugin';
import { defineConfig, loadEnv } from 'vite';

const BET365_HOSTS = ['*://*.bet365.com/*', '*://*.bet365.bet.br/*', '*://*.bet365.net/*'];

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const supabaseUrl = env.VITE_SUPABASE_URL;
  const supabaseOrigin = supabaseUrl ? new URL(supabaseUrl).origin : null;
  const supabaseWsOrigin = supabaseOrigin?.replace(/^https:/, 'wss:');

  return {
    plugins: [crx({
      manifest: {
        manifest_version: 3,
        name: `${env.VITE_APP_NAME || 'Zen365'} - Dashboard de Apostas`,
        version: '0.1.0',
        description: 'Captura apostas confirmadas e sincroniza o histórico privado da sua conta.',
        permissions: ['storage', 'tabs', 'alarms', 'notifications'],
        host_permissions: [...BET365_HOSTS, ...(supabaseOrigin ? [`${supabaseOrigin}/*`] : [])],
        content_security_policy: {
          extension_pages: `script-src 'self'; object-src 'self'; connect-src 'self'${supabaseOrigin ? ` ${supabaseOrigin} ${supabaseWsOrigin}` : ''}`,
        },
        background: { service_worker: 'background.js', type: 'module' },
        content_scripts: [{ matches: BET365_HOSTS, js: ['content.js'], run_at: 'document_idle' }],
        action: { default_title: 'Zen365', default_popup: 'popup.html', default_icon: 'assets/icons/icone-logo.png' },
        icons: {
          '16': 'assets/icons/icone-logo.png',
          '48': 'assets/icons/icone-logo.png',
          '128': 'assets/icons/icone-logo.png'
        }
      },
    })],
  };
});
