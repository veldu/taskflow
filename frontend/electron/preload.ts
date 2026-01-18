import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('electronAPI', {
  // Aquí definirás funciones que tu React podrá llamar, ej:
  // sendMessage: (message: string) => ipcRenderer.send('message', message),
});