import '@emiljs/core/base.css';
import '@emiljs/themes/vocabulary.css';
import '@emiljs/themes/themes/default.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.js';
import { registerMath } from './deckMath.js';

registerMath();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
