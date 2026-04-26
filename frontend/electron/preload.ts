const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  onFlushPendingSaves: (handler: () => Promise<void> | void) => {
    ipcRenderer.on('flush-pending-saves', async () => {
      try {
        await handler();
      } finally {
        ipcRenderer.send('flush-pending-saves-done');
      }
    });
  },
});
