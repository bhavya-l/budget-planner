/** Shared JSON transport for independent backend requests. */
export async function requestJson(
  endpoint: string | undefined,
  signal?: AbortSignal,
  body?: unknown,
): Promise<unknown> {
  if (!endpoint?.trim()) throw new Error('The service isn’t available yet.');
  let url: URL;
  try {
    url = new URL(endpoint.trim());
  } catch {
    throw new Error('The service address is invalid.');
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.hash) {
    throw new Error('The service needs an HTTPS address without embedded credentials or a fragment.');
  }

  const controller = new AbortController();
  const cancel = () => controller.abort();
  signal?.addEventListener('abort', cancel, { once: true });
  if (signal?.aborted) controller.abort();
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, 15000);

  try {
    const response = await fetch(url.toString(), {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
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
      if (response.status === 429) throw new Error('The service is busy. Please try again later.');
      throw new Error('The request failed. Please try again.');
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
