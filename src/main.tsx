import Dexie from 'dexie';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { devFlags, FRESH_DB } from './app/devFlags';
import './index.css';

async function boot() {
  const flags = devFlags(location.search, import.meta.env.DEV);
  // dev only: a separate database, emptied on every load, for testing first-run setup
  if (flags.fresh) await Dexie.delete(FRESH_DB);
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App dbName={flags.fresh ? FRESH_DB : undefined} />
    </StrictMode>,
  );
}

void boot();
