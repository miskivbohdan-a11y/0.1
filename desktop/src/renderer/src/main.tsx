import '@fontsource-variable/golos-text';
import './styles/tokens.css';
import './styles/base.css';
import './styles/app.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app';
import { AppStateProvider } from './state/app-state';

const settings = await window.gestura.settings.get();

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <AppStateProvider initialSettings={settings}>
      <App />
    </AppStateProvider>
  </StrictMode>,
);
