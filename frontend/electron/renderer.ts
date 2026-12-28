import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { net, protocol, shell, type WebContents } from 'electron';

const SCHEME = 'app';
export const PACKAGED_ORIGIN = `${SCHEME}://taskflow`;

/** Debe llamarse antes de que la app esté lista. */
export function registerRendererScheme() {
  protocol.registerSchemesAsPrivileged([
    { scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } },
  ]);
}

/** Sirve la interfaz compilada desde un origen propio (file:// no tiene origen y rompe CORS). */
export function serveRenderer(rootDir: string, apiUrl: string) {
  const csp = [
    "default-src 'self'",
    `connect-src 'self' ${apiUrl}`,
    "img-src 'self' data: blob: https:",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
  ].join('; ');

  protocol.handle(SCHEME, async (request) => {
    const { pathname } = new URL(request.url);
    const filePath = path.join(rootDir, pathname === '/' ? 'index.html' : decodeURIComponent(pathname));
    if (!filePath.startsWith(rootDir + path.sep)) return new Response(null, { status: 404 });

    const response = await net.fetch(pathToFileURL(filePath).toString()).catch(() => null);
    if (!response) return new Response(null, { status: 404 });
    const headers = new Headers(response.headers);
    headers.set('Content-Security-Policy', csp);
    return new Response(response.body, { status: response.status, headers });
  });
}

/** Los enlaces externos se abren en el navegador; la ventana nunca sale de la app. */
export function keepNavigationInside(webContents: WebContents, rendererUrl: string) {
  const openExternally = (url: string) => {
    if (/^(https?|mailto):/i.test(url)) void shell.openExternal(url);
  };

  webContents.setWindowOpenHandler(({ url }) => {
    openExternally(url);
    return { action: 'deny' };
  });
  webContents.on('will-navigate', (event, url) => {
    if (new URL(url).origin === new URL(rendererUrl).origin && url.startsWith(rendererUrl)) return;
    event.preventDefault();
    openExternally(url);
  });
}
