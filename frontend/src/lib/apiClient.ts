// La app instalada usa un puerto libre y lo comunica desde el preload de Electron.
export const BASE_API = window.electronAPI?.apiUrl ?? 'http://localhost:8000/api';

type APIErrorPayload = {
  detail?: unknown;
  code?: string;
  reason?: string;
  message?: string;
};

type RequestOptions = Omit<RequestInit, 'body' | 'headers'> & {
  body?: unknown;
  headers?: HeadersInit;
};

export class APIError extends Error {
  status: number;
  code?: string;
  reason?: string;
  payload?: unknown;

  constructor(message: string, status: number, payload?: APIErrorPayload) {
    super(message);
    this.name = 'APIError';
    this.status = status;
    this.code = typeof payload?.code === 'string' ? payload.code : undefined;
    this.reason = typeof payload?.reason === 'string' ? payload.reason : undefined;
    this.payload = payload;
  }
}

const extractErrorPayload = async (response: Response): Promise<APIErrorPayload | undefined> => {
  try {
    return await response.json() as APIErrorPayload;
  } catch {
    return undefined;
  }
};

export const apiRequest = async <T>(path: string, options: RequestOptions = {}): Promise<T> => {
  const { body, headers, ...rest } = options;
  const response = await fetch(`${BASE_API}${path}`, {
    ...rest,
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  if (!response.ok) {
    const payload = await extractErrorPayload(response);
    const detail = payload?.detail;
    const message =
      typeof payload?.message === 'string'
        ? payload.message
        : typeof detail === 'string'
          ? detail
          : `API request failed: ${response.status}`;
    throw new APIError(message, response.status, payload);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return response.json() as Promise<T>;
};
