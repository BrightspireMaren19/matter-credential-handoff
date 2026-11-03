export class ControlError extends Error {
  status: number;
  detail: unknown;
  constructor(status: number, detail: unknown) {
    super('Credential operation rejected');
    this.status = status;
    this.detail = detail;
  }
}

export async function control(method: string, path: string, body?: unknown): Promise<unknown> {
  const key = process.env.INFRAI_API_KEY;
  if (!key) throw new Error('Set INFRAI_API_KEY');
  const baseURL = 'https://api.infrai.cc';
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const response = await fetch(`${baseURL}${path}`, {
      method,
      headers: {Authorization: `Bearer ${key}`, 'Content-Type': 'application/json'},
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const envelope = await response.json() as {
      ok: boolean; data?: unknown; error?: unknown; metadata?: unknown
    };
    if (response.status === 429 && attempt < 3) {
      const retry = response.headers.get('Retry-After');
      const seconds = retry === null ? NaN : Number(retry);
      const delay = retry === null ? 500 * 2 ** attempt
        : Number.isFinite(seconds) ? seconds * 1000
        : Math.max(0, Date.parse(retry) - Date.now());
      await new Promise(resolve => setTimeout(resolve, Number.isFinite(delay) ? delay : 500 * 2 ** attempt));
      continue;
    }
    if (!envelope.ok) throw new ControlError(response.status >= 400 ? response.status : 400, envelope.error);
    if (!response.ok) throw new ControlError(response.status, envelope.error);
    return envelope.data;
  }
  throw new Error('Retry allowance exhausted');
}
