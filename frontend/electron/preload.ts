const { contextBridge, ipcRenderer } = require('electron');

const API_URL_ARGUMENT = '--taskflow-api-url=';
const apiUrl = process.argv.find((argument) => argument.startsWith(API_URL_ARGUMENT))?.slice(API_URL_ARGUMENT.length);

contextBridge.exposeInMainWorld('electronAPI', {
  apiUrl,
  onFlushPendingSaves: (handler) => {
    ipcRenderer.on('flush-pending-saves', async () => {
      try {
        await handler();
      } finally {
        ipcRenderer.send('flush-pending-saves-done');
      }
    });
  },
});
