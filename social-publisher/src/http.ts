/**
 * Petit point d'entrée unique pour les appels réseau, remplaçable dans les tests.
 */
export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

let impl: FetchLike = (input, init) => fetch(input, init);

export function setFetch(f: FetchLike): void {
  impl = f;
}

export function resetFetch(): void {
  impl = (input, init) => fetch(input, init);
}

export class ApiError extends Error {
  constructor(
    public platform: string,
    public status: number,
    message: string,
    public details?: unknown,
  ) {
    super(`[${platform}] ${message}`);
  }
}

/** Appelle une API JSON et lève une ApiError lisible si la réponse n'est pas OK. */
export async function requestJson<T = any>(platform: string, url: string, init?: RequestInit): Promise<T> {
  const res = await impl(url, init);
  const text = await res.text();
  let body: any = undefined;
  try {
    body = text ? JSON.parse(text) : undefined;
  } catch {
    body = text;
  }
  if (!res.ok || (body && typeof body === "object" && body.error)) {
    const err = body?.error;
    const msg =
      (typeof err === "object" && (err.error_user_msg || err.message)) ||
      (typeof err === "string" ? `${err}${body.error_description ? ": " + body.error_description : ""}` : undefined) ||
      `HTTP ${res.status}`;
    throw new ApiError(platform, res.status, msg, body);
  }
  return body as T;
}

/** Appel brut (pour les envois de fichiers où l'on veut lire les en-têtes). */
export function rawFetch(url: string, init?: RequestInit): Promise<Response> {
  return impl(url, init);
}

export function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
