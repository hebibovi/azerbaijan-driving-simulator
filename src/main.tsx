import '@fontsource-variable/overpass';
import './ui/style.css';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
createRoot(document.getElementById('root')!).render(<App />);
if (import.meta.env.PROD && 'serviceWorker' in navigator) addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => { /* sandboxed frames refuse it; IndexedDB still caches packs */ }); });
