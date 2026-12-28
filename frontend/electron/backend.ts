import { spawn, type ChildProcess } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { createServer, type AddressInfo } from 'node:net';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { app } from 'electron';

// La primera ejecución es lenta: macOS analiza el binario.
const STARTUP_TIMEOUT_MS = 60_000;

let backendProcess: ChildProcess | null = null;

export const getBackendLogPath = () => path.join(app.getPath('logs'), 'backend.log');

const getFreePort = () => new Promise<number>((resolve, reject) => {
  const server = createServer();
  server.once('error', reject);
  server.listen(0, '127.0.0.1', () => {
    const { port } = server.address() as AddressInfo;
    server.close(() => resolve(port));
  });
});

/** Arranca el backend incluido en la app y devuelve su URL cuando ya responde. */
export async function startBackend(rendererOrigin: string): Promise<string> {
  const port = await getFreePort();
  const url = `http://127.0.0.1:${port}`;
  const logPath = getBackendLogPath();
  await mkdir(path.dirname(logPath), { recursive: true });
  const log = createWriteStream(logPath);

  const child = spawn(path.join(process.resourcesPath, 'backend', 'taskflow-backend'), [], {
    env: {
      ...process.env,
      TASKFLOW_PORT: String(port),
      TASKFLOW_DATA_DIR: path.join(app.getPath('userData'), 'data'),
      TASKFLOW_ALLOWED_ORIGINS: rendererOrigin,
    },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  backendProcess = child;
  child.stdout.pipe(log, { end: false });
  child.stderr.pipe(log, { end: false });

  let failure: Error | null = null;
  child.once('error', (error) => { failure = error; });
  child.once('exit', (code) => { failure ??= new Error(`The backend exited with code ${code}.`); });

  const deadline = Date.now() + STARTUP_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (failure) throw failure;
    const isReady = await fetch(url).then((response) => response.ok, () => false);
    if (isReady) return url;
    await delay(100);
  }
  throw new Error('The backend did not respond in time.');
}

export function stopBackend() {
  // Cerrar stdin le pide que termine; la señal cubre un backend bloqueado al arrancar.
  backendProcess?.stdin?.end();
  backendProcess?.kill('SIGTERM');
  backendProcess = null;
}
