import { createHash, randomBytes } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";

/**
 * Petit serveur local qui reçoit le retour de connexion (OAuth) sur
 * http://localhost:<port>/callback. Il n'écoute que sur la boucle locale
 * (127.0.0.1 et ::1) et seulement tant qu'une connexion est en attente.
 */

export interface FlowResult {
  platform: string;
  state: "pending" | "done" | "error" | "expired";
  message?: string;
  startedAt: string;
}

interface Pending {
  platform: string;
  onCode: (code: string) => Promise<string>;
  timer: NodeJS.Timeout;
}

export function randomState(): string {
  return randomBytes(16).toString("hex");
}

export function pkcePair(): { verifier: string; challenge: string } {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

export class CallbackServer {
  private servers: Server[] = [];
  private pending = new Map<string, Pending>();
  readonly results = new Map<string, FlowResult>();

  constructor(
    public readonly port: number,
    private timeoutMs = 10 * 60 * 1000,
  ) {}

  get redirectUri(): string {
    return `http://localhost:${this.port}/callback`;
  }

  /** Enregistre une connexion en attente et démarre l'écoute si besoin. */
  async expect(state: string, platform: string, onCode: (code: string) => Promise<string>): Promise<void> {
    await this.ensureListening();
    const timer = setTimeout(() => {
      this.pending.delete(state);
      this.results.set(state, { ...this.results.get(state)!, state: "expired", message: "Lien expiré (10 min)." });
      this.maybeClose();
    }, this.timeoutMs);
    timer.unref();
    this.pending.set(state, { platform, onCode, timer });
    this.results.set(state, { platform, state: "pending", startedAt: new Date().toISOString() });
  }

  private async ensureListening(): Promise<void> {
    if (this.servers.length) return;
    const handler = (req: IncomingMessage, res: ServerResponse) => void this.handle(req, res);
    const hosts = ["127.0.0.1", "::1"];
    for (const host of hosts) {
      const s = createServer(handler);
      try {
        await new Promise<void>((resolve, reject) => {
          s.once("error", reject);
          s.listen(this.port, host, () => resolve());
        });
        s.unref();
        this.servers.push(s);
      } catch (e: any) {
        // ::1 peut ne pas exister sur la machine : on continue avec 127.0.0.1.
        if (host === "127.0.0.1") throw new Error(`Impossible d'écouter sur le port ${this.port} : ${e.message}`);
      }
    }
  }

  private maybeClose(): void {
    if (this.pending.size === 0) {
      for (const s of this.servers) s.close();
      this.servers = [];
    }
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? "/", `http://localhost:${this.port}`);
    if (url.pathname !== "/callback") {
      res.writeHead(404).end();
      return;
    }
    const state = url.searchParams.get("state") ?? "";
    const p = this.pending.get(state);
    if (!p) {
      page(res, 400, "Lien inconnu ou expiré", "Relance la connexion depuis Claude.");
      return;
    }
    this.pending.delete(state);
    clearTimeout(p.timer);
    const error = url.searchParams.get("error_description") || url.searchParams.get("error");
    const code = url.searchParams.get("code");
    try {
      if (error || !code) throw new Error(error || "Aucun code reçu.");
      const summary = await p.onCode(code);
      this.results.set(state, { ...this.results.get(state)!, state: "done", message: summary });
      page(res, 200, "Compte connecté", `${escapeHtml(summary)}<br>Tu peux fermer cet onglet et revenir à Claude.`);
    } catch (e: any) {
      this.results.set(state, { ...this.results.get(state)!, state: "error", message: e.message });
      page(res, 500, "La connexion a échoué", escapeHtml(e.message));
    } finally {
      this.maybeClose();
    }
  }

  close(): void {
    for (const p of this.pending.values()) clearTimeout(p.timer);
    this.pending.clear();
    this.maybeClose();
  }
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function page(res: ServerResponse, status: number, title: string, body: string): void {
  res.writeHead(status, { "content-type": "text/html; charset=utf-8" });
  res.end(
    `<!doctype html><html lang="fr"><meta charset="utf-8"><title>${escapeHtml(title)}</title>` +
      `<body style="font-family:system-ui;max-width:32rem;margin:4rem auto;line-height:1.5">` +
      `<h1>${escapeHtml(title)}</h1><p>${body}</p></body></html>`,
  );
}
