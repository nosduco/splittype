import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <main className="min-h-screen bg-zinc-950 text-zinc-200 p-8">splittype</main>
  </StrictMode>,
);
