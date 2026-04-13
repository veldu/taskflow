// frontend/electron/main.ts
import { app, BrowserWindow, nativeImage } from 'electron';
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
    return resolveAppBundleIconPath();
  }

  return path.resolve(
    __dirname,
    '../public/taskflow-dock-dev.png',
  );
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

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
