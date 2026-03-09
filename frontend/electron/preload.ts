const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  // Aquí puedes exponer funciones de forma segura
  // Ejemplo:
  // sendMessage: (message: string) => ipcRenderer.send('message', message),
  // receiveMessage: (callback: any) => ipcRenderer.on('message-reply', callback),
});