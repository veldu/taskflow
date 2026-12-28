import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { flushPendingWidgetSaves } from './store/workspaceWidgetPersistence'

declare global {
  interface Window {
    electronAPI?: {
      apiUrl?: string;
      onFlushPendingSaves: (handler: () => Promise<void> | void) => void;
    };
  }
}

window.electronAPI?.onFlushPendingSaves(flushPendingWidgetSaves);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
