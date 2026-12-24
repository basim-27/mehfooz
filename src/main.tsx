import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { initTheme } from './lib/theme.ts';
import { syncServiceWorkerOptIn } from './lib/pwa.ts';
import './index.css';

initTheme();
void syncServiceWorkerOptIn();

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  );
}
