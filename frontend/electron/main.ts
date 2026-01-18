// frontend/electron/main.ts
import { app, BrowserWindow } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// En ESM, __dirname no existe, hay que construirlo:
const __dirname = path.dirname(fileURLToPath(import.meta.url));

function createWindow() {
  const win = new BrowserWindow({
    width: 1100,
    height: 700,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#00000000', // Transparencia total
    vibrancy: 'under-window',     // El efecto cristal de macOS
    visualEffectState: 'active',
    frame: false,                 // Quita la barra superior estándar
    titleBarStyle: 'hiddenInset', // Mantiene botones de cerrar pero integrados
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  // Si estás en desarrollo, apunta al puerto de Vite
  win.loadURL('http://localhost:5173');

  // Opcional: Abre las herramientas de desarrollo
  // win.webContents.openDevTools();
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});