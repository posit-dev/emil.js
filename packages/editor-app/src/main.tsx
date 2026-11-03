import '@emiljs/core/base.css';
import '@emiljs/themes/vocabulary.css';
import '@emiljs/themes/themes/default.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.js';
import { registerMath } from './deckMath.js';
import { AppI18n } from './i18n.js';

registerMath();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppI18n>
      <App />
    </AppI18n>
  </StrictMode>,
);
