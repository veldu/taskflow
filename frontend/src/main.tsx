import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { flushPendingWidgetSaves } from './store/workspaceWidgetPersistence'
import { flushPendingPageDocumentSaves } from './store/workspacePageDocumentPersistence'

declare global {
  interface Window {
    electronAPI?: {
      onFlushPendingSaves: (handler: () => Promise<void> | void) => void;
    };
  }
}

window.electronAPI?.onFlushPendingSaves(async () => {
  await flushPendingWidgetSaves();
  await flushPendingPageDocumentSaves();
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
