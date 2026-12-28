// frontend/electron/main.ts
import { app, BrowserWindow, ipcMain, nativeImage, type IpcMainEvent } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// En ESM, __dirname no existe, hay que construirlo:
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isMac = process.platform === 'darwin';
app.setName('TaskFlow');

function resolveAppBundleIconPath() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'taskflow.icns');
  }

  return path.resolve(__dirname, '../../resources/taskflow.icns');
}

function resolveDockIconPath() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'taskflow-logo-light.png');
  }

  return path.resolve(__dirname, '../public/taskflow-logo-light.png');
}

const FLUSH_TIMEOUT_MS = 2000;
// Ventanas cuyos guardados pendientes ya se han enviado: pueden cerrarse.
const flushedWindows = new WeakSet<BrowserWindow>();

function flushPendingSaves(win: BrowserWindow): Promise<void> {
  if (win.isDestroyed() || win.webContents.isDestroyed() || win.webContents.isCrashed()) {
    flushedWindows.add(win);
    return Promise.resolve();
  }

  const { webContents } = win;
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(safetyTimeout);
      ipcMain.off('flush-pending-saves-done', handleDone);
      flushedWindows.add(win);
      resolve();
    };
    const handleDone = (event: IpcMainEvent) => {
      if (event.sender === webContents) finish();
    };
    const safetyTimeout = setTimeout(finish, FLUSH_TIMEOUT_MS);

    ipcMain.on('flush-pending-saves-done', handleDone);
    webContents.send('flush-pending-saves');
  });
}

function createWindow() {
  const iconPath = resolveAppBundleIconPath();
  const win = new BrowserWindow({
    width: 1220,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#00000000', // Transparencia total
    vibrancy: 'under-window',     // El efecto cristal de macOS
    visualEffectState: 'active',
    frame: false,                 // Quita la barra superior estándar
    titleBarStyle: 'hiddenInset', // Mantiene botones de cerrar pero integrados
    ...(isMac ? {} : { icon: iconPath }),
    webPreferences: {
      preload: path.join(__dirname, 'preload.ts'),
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  // En macOS cerrar la ventana no cierra la app: `before-quit` no llega a ejecutarse.
  win.on('close', (event) => {
    if (flushedWindows.has(win)) return;

    event.preventDefault();
    void flushPendingSaves(win).then(() => {
      if (!win.isDestroyed()) win.close();
    });
  });

  // Si estás en desarrollo, apunta al puerto de Vite
  win.loadURL('http://localhost:5173');

  // Opcional: Abre las herramientas de desarrollo
  win.webContents.openDevTools();
}

app.whenReady().then(() => {
  if (isMac) {
    const icon = nativeImage.createFromPath(resolveDockIconPath());

    if (!icon.isEmpty() && app.dock) {
      app.dock.setIcon(icon);
    }
  }

  createWindow();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

app.on('before-quit', (event) => {
  const unsavedWindows = BrowserWindow.getAllWindows().filter((win) => !flushedWindows.has(win));
  if (unsavedWindows.length === 0) return;

  event.preventDefault();
  void Promise.all(unsavedWindows.map(flushPendingSaves)).then(() => app.quit());
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
