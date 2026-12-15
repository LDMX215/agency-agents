import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Config } from "../src/config.js";
import { setFetch } from "../src/http.js";
import { Service } from "../src/service.js";

// Les tests compilés tournent depuis dist/test : la vidéo d'exemple reste dans test/fixtures.
export const VIDEO = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "test", "fixtures", "vertical-4s.mp4");

export function testConfig(): Config {
  return {
    home: mkdtempSync(join(tmpdir(), "sp-test-")),
    metaAppId: "app",
    metaAppSecret: "secret",
    metaGraphVersion: "v27.0",
    googleClientId: "gid",
    googleClientSecret: "gsecret",
    oauthPort: 0,
  };
}

export interface Call {
  method: string;
  url: string;
  headers: Record<string, string>;
  body?: unknown;
}

type Route = (c: Call) => Response | undefined | Promise<Response | undefined>;

/** Remplace le réseau : chaque appel est noté, puis servi par la première route qui répond. */
export function mockNetwork(routes: Route[]): Call[] {
  const calls: Call[] = [];
  setFetch(async (url, init) => {
    const headers: Record<string, string> = {};
    new Headers(init?.headers).forEach((v, k) => (headers[k] = v));
    const call: Call = { method: init?.method ?? "GET", url, headers, body: init?.body };
    calls.push(call);
    for (const r of routes) {
      const res = await r(call);
      if (res) return res;
    }
    return new Response(JSON.stringify({ error: { message: `route non simulée : ${call.method} ${url}` } }), { status: 599 });
  });
  return calls;
}

export function json(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", ...headers } });
}

export function seedAccounts(service: Service): void {
  const now = new Date().toISOString();
  const meta = { kind: "meta" as const, pageAccessToken: "PAGE_TOKEN", pageId: "page1" };
  service.store.upsertAccount({ id: "facebook:page1", platform: "facebook", remoteId: "page1", name: "Ma Page", connectedAt: now, auth: meta });
  service.store.upsertAccount({ id: "instagram:ig1", platform: "instagram", remoteId: "ig1", name: "Mon Insta", username: "moninsta", connectedAt: now, auth: meta });
  service.store.upsertAccount({
    id: "youtube:ch1",
    platform: "youtube",
    remoteId: "ch1",
    name: "Ma chaîne",
    connectedAt: now,
    auth: { kind: "google", accessToken: "YT_TOKEN", refreshToken: "R", expiresAt: Date.now() + 3600_000 },
  });
}

export function fastService(): Service {
  const s = new Service(testConfig());
  s.meta.pollMs = 1;
  s.youtube.retryMs = 1;
  return s;
}
