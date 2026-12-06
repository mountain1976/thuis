import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// Lettertypen uit het ontwerp, zelf gehost (geen verzoeken naar Google, werkt offline).
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/space-grotesk/latin-500.css';
import '@fontsource/space-grotesk/latin-600.css';
import { App } from './App';
import './styles.css';

const root = document.getElementById('root');
if (!root) throw new Error('Element #root ontbreekt');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
