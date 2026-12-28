// frontend/electron/main.ts
import { app, BrowserWindow, dialog, ipcMain, nativeImage, type IpcMainEvent } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getBackendLogPath, startBackend, stopBackend } from './backend.ts';
import { keepNavigationInside, PACKAGED_ORIGIN, registerRendererScheme, serveRenderer } from './renderer.ts';

// En ESM, __dirname no existe, hay que construirlo:
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isMac = process.platform === 'darwin';
app.setName('TaskFlow');
registerRendererScheme();

const rendererUrl = app.isPackaged ? `${PACKAGED_ORIGIN}/` : 'http://localhost:5173/';
let backendUrl = 'http://localhost:8000';

function resolveAppBundleIconPath() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'taskflow.icns');
  }

  return path.resolve(__dirname, '../../resources/taskflow.icns');
}

// Solo en desarrollo: la app instalada ya lleva su icono.
function resolveDockIconPath() {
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
      preload: path.join(__dirname, app.isPackaged ? 'preload.cjs' : 'preload.ts'),
      additionalArguments: [`--taskflow-api-url=${backendUrl}/api`],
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

  keepNavigationInside(win.webContents, rendererUrl);
  void win.loadURL(rendererUrl);

  if (!app.isPackaged) win.webContents.openDevTools();
}

async function startPackagedApp() {
  backendUrl = await startBackend(PACKAGED_ORIGIN);
  serveRenderer(path.join(app.getAppPath(), 'dist'), backendUrl);
}

app.whenReady().then(async () => {
  // Dos instancias escribirían a la vez en la misma base de datos.
  if (app.isPackaged && !app.requestSingleInstanceLock()) {
    app.quit();
    return;
  }

  if (isMac && !app.isPackaged) {
    const icon = nativeImage.createFromPath(resolveDockIconPath());

    if (!icon.isEmpty() && app.dock) {
      app.dock.setIcon(icon);
    }
  }

  if (app.isPackaged) {
    try {
      await startPackagedApp();
    } catch (error) {
      dialog.showErrorBox('TaskFlow no ha podido arrancar', `${String(error)}\n\nRegistro: ${getBackendLogPath()}`);
      app.quit();
      return;
    }
  }

  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('second-instance', () => {
  const [win] = BrowserWindow.getAllWindows();
  if (win?.isMinimized()) win.restore();
  win?.focus();
});

app.on('will-quit', stopBackend);

app.on('before-quit', (event) => {
  const unsavedWindows = BrowserWindow.getAllWindows().filter((win) => !flushedWindows.has(win));
  if (unsavedWindows.length === 0) return;

  event.preventDefault();
  void Promise.all(unsavedWindows.map(flushPendingSaves)).then(() => app.quit());
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
