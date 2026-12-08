import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

declare global {
  interface Window {
    __UNDIAN_PACU_MOUNTED__?: boolean;
    __UNDIAN_PACU_BOOT_TIMER__?: number;
  }
}

window.__UNDIAN_PACU_MOUNTED__ = true;
if (typeof window.__UNDIAN_PACU_BOOT_TIMER__ === 'number') {
  window.clearTimeout(window.__UNDIAN_PACU_BOOT_TIMER__);
}

const rootEl = document.getElementById('root');
if (rootEl) {
  try {
    createRoot(rootEl).render(<App />);
  } catch (err) {
    const box = document.createElement('div');
    box.style.cssText =
      'min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;font-family:system-ui,sans-serif;background:#0b0909;color:#f5efe6;';
    const msg = document.createElement('p');
    msg.textContent =
      'Gagal memuat aplikasi: ' + (err instanceof Error ? err.message : String(err));
    box.appendChild(msg);
    rootEl.appendChild(box);
  }
}
