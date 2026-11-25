/** HTTP rejection is distinguishable from a lost/invalid response after a possible commit. */
export class ApiHttpError extends Error {
  constructor(message: string, readonly status: number) { super(message); this.name = 'ApiHttpError'; }
}

/** Shared JSON transport for independent backend requests. */
export async function requestJson(
  endpoint: string | undefined,
  signal?: AbortSignal,
  body?: unknown,
  methodOrOptions: 'PUT' | { method?: 'PUT'; timeoutMs?: number; allowDevelopmentHttp?: boolean; validationErrorMessage?: string; readErrorDetail?: boolean } = {},
): Promise<unknown> {
  const options = typeof methodOrOptions === 'string' ? { method: methodOrOptions } : methodOrOptions;
  if (!endpoint?.trim()) throw new Error('The service isn’t available yet.');
  let url: URL;
  try {
    url = new URL(endpoint.trim());
  } catch {
    throw new Error('The service address is invalid.');
  }
  const host = url.hostname;
  const privateHost = host === 'localhost' || host === '127.0.0.1' || host === '[::1]' ||
    /^10\.\d+\.\d+\.\d+$/.test(host) || /^192\.168\.\d+\.\d+$/.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\.\d+\.\d+$/.test(host);
  const developmentHttp = options.allowDevelopmentHttp && typeof __DEV__ !== 'undefined' && __DEV__ &&
    url.protocol === 'http:' && privateHost;
  if ((url.protocol !== 'https:' && !developmentHttp) || url.username || url.password || url.hash) {
    throw new Error('The service needs an HTTPS address without embedded credentials or a fragment.');
  }
  const timeoutMs = options.timeoutMs ?? 15000;
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0 || timeoutMs > 600000) throw new Error('Invalid service timeout.');
  const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json' };
  if (/\.(ngrok-free\.app|ngrok\.app|ngrok\.io)$/.test(host)) headers['ngrok-skip-browser-warning'] = 'true';

  const controller = new AbortController();
  const cancel = () => controller.abort();
  signal?.addEventListener('abort', cancel, { once: true });
  if (signal?.aborted) controller.abort();
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const response = await fetch(url.toString(), {
      method: options.method ?? (body === undefined ? 'GET' : 'POST'),
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
      credentials: 'omit',
      redirect: 'error',
    }).catch(() => {
      if (timedOut) throw new Error('The request took too long. Please try again.');
      if (signal?.aborted) throw new Error('Request cancelled.');
      throw new Error('Couldn’t reach the service. Check your connection and try again.');
    });
    if (!response.ok) {
      if (options.readErrorDetail) {
        const errorBody = await response.json().catch(() => null);
        if (typeof errorBody?.detail === 'string') throw new ApiHttpError(errorBody.detail, response.status);
      }
      if (response.status === 409) throw new ApiHttpError('Categories changed elsewhere. Refresh categories and review your changes before saving again.', response.status);
      if (options.method === 'PUT' && response.status === 422) throw new ApiHttpError('The changes are invalid. Use unique category names and keep existing categories.', response.status);
      if (response.status === 429) throw new ApiHttpError('The service is busy. Please try again later.', response.status);
      if (response.status === 422 && options.validationErrorMessage) throw new ApiHttpError(options.validationErrorMessage, response.status);
      throw new ApiHttpError('The request failed. Please try again.', response.status);
    }
    let result: unknown;
    try {
      result = await response.json();
    } catch {
      if (timedOut) throw new Error('The request took too long. Please try again.');
      throw new Error('The service returned an invalid result. Please try again.');
    }
    return result;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', cancel);
  }
}
