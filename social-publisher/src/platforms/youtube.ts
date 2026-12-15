import type { Config } from "../config.js";
import { ApiError, rawFetch, requestJson, sleep } from "../http.js";
import { fileBlob } from "../media.js";
import type { Account, Destination, GoogleAuth, Store } from "../store.js";

/**
 * YouTube Data API v3 : envoi « resumable » (reprend là où il s'est arrêté).
 * Docs : developers.google.com/youtube/v3/guides/using_resumable_upload_protocol
 */

export const YOUTUBE_SCOPES = [
  "https://www.googleapis.com/auth/youtube.upload",
  "https://www.googleapis.com/auth/youtube.force-ssl",
];

const API = "https://www.googleapis.com/youtube/v3";
const UPLOAD = "https://www.googleapis.com/upload/youtube/v3/videos";
const TOKEN = "https://oauth2.googleapis.com/token";

export class YouTube {
  retryMs = 2_000;

  constructor(private cfg: Config, private store: Store) {}

  requireApp(): { clientId: string; clientSecret: string } {
    if (!this.cfg.googleClientId || !this.cfg.googleClientSecret) {
      throw new Error("GOOGLE_CLIENT_ID et GOOGLE_CLIENT_SECRET manquent : crée le projet Google Cloud (voir README, étape YouTube) et remplis ~/.social-publisher/.env.");
    }
    return { clientId: this.cfg.googleClientId, clientSecret: this.cfg.googleClientSecret };
  }

  authUrl(redirectUri: string, state: string, codeChallenge: string): string {
    const { clientId } = this.requireApp();
    const u = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    u.searchParams.set("client_id", clientId);
    u.searchParams.set("redirect_uri", redirectUri);
    u.searchParams.set("response_type", "code");
    u.searchParams.set("scope", YOUTUBE_SCOPES.join(" "));
    u.searchParams.set("access_type", "offline");
    u.searchParams.set("prompt", "consent");
    u.searchParams.set("include_granted_scopes", "true");
    u.searchParams.set("state", state);
    u.searchParams.set("code_challenge", codeChallenge);
    u.searchParams.set("code_challenge_method", "S256");
    return u.toString();
  }

  async completeConnect(code: string, redirectUri: string, codeVerifier: string): Promise<string> {
    const { clientId, clientSecret } = this.requireApp();
    const tok = await requestJson<{ access_token: string; refresh_token?: string; expires_in: number }>("youtube", TOKEN, {
      method: "POST",
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
        code_verifier: codeVerifier,
      }),
    });
    if (!tok.refresh_token) throw new Error("Google n'a pas renvoyé de jeton de rafraîchissement. Retire l'accès de l'app dans ton compte Google puis reconnecte.");
    const auth: GoogleAuth = {
      kind: "google",
      accessToken: tok.access_token,
      refreshToken: tok.refresh_token,
      expiresAt: Date.now() + tok.expires_in * 1000,
    };
    const ch: any = await requestJson("youtube", `${API}/channels?part=snippet&mine=true`, {
      headers: { Authorization: `Bearer ${auth.accessToken}` },
    });
    const channels = ch.items ?? [];
    if (!channels.length) throw new Error("Aucune chaîne YouTube sur ce compte Google.");
    const now = new Date().toISOString();
    for (const c of channels) {
      this.store.upsertAccount({
        id: `youtube:${c.id}`,
        platform: "youtube",
        remoteId: c.id,
        name: c.snippet?.title ?? c.id,
        username: c.snippet?.customUrl,
        connectedAt: now,
        auth,
      });
    }
    return `Connecté : ${channels.map((c: any) => `chaîne YouTube « ${c.snippet?.title} »`).join(", ")}.`;
  }

  /** Jeton d'accès valide (rafraîchi automatiquement). */
  async token(account: Account): Promise<string> {
    if (account.auth.kind !== "google") throw new Error(`Compte ${account.id} : ce n'est pas un compte YouTube.`);
    const auth = account.auth;
    if (auth.expiresAt - 60_000 > Date.now()) return auth.accessToken;
    const { clientId, clientSecret } = this.requireApp();
    const tok = await requestJson<{ access_token: string; expires_in: number }>("youtube", TOKEN, {
      method: "POST",
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: auth.refreshToken,
        grant_type: "refresh_token",
      }),
    });
    auth.accessToken = tok.access_token;
    auth.expiresAt = Date.now() + tok.expires_in * 1000;
    this.store.upsertAccount(account);
    return auth.accessToken;
  }

  async upload(account: Account, d: Destination, description: string, path: string): Promise<{ remoteId: string; url: string; scheduled: boolean }> {
    const token = await this.token(account);
    const blob = await fileBlob(path);
    const status: Record<string, unknown> = { privacyStatus: d.scheduledFor ? "private" : d.privacy };
    if (d.scheduledFor) status.publishAt = new Date(d.scheduledFor).toISOString();
    const metadata = {
      snippet: { title: d.title, description, tags: d.tags, categoryId: "22" },
      status,
    };

    const init = await rawFetch(`${UPLOAD}?uploadType=resumable&part=snippet,status`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Length": String(blob.size),
        "X-Upload-Content-Type": blob.type || "video/mp4",
      },
      body: JSON.stringify(metadata),
    });
    if (!init.ok) throw new ApiError("youtube", init.status, await errorText(init));
    const session = init.headers.get("location");
    if (!session) throw new ApiError("youtube", 500, "YouTube n'a pas renvoyé d'adresse d'envoi.");

    let offset = 0;
    for (let attempt = 0; attempt < 6; attempt++) {
      const chunk = offset === 0 ? blob : blob.slice(offset);
      const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
      if (offset > 0) headers["Content-Range"] = `bytes ${offset}-${blob.size - 1}/${blob.size}`;
      const res = await rawFetch(session, { method: "PUT", headers, body: chunk }).catch(() => undefined);
      if (res && (res.status === 200 || res.status === 201)) {
        const video: any = await res.json();
        return { remoteId: video.id, url: `https://www.youtube.com/watch?v=${video.id}`, scheduled: !!d.scheduledFor };
      }
      if (res && res.status >= 400 && res.status < 500 && res.status !== 408) {
        throw new ApiError("youtube", res.status, await errorText(res));
      }
      // Coupure ou erreur serveur : on demande à YouTube où il en est, puis on reprend.
      await sleep(this.retryMs * 2 ** attempt);
      const probe = await rawFetch(session, {
        method: "PUT",
        headers: { Authorization: `Bearer ${token}`, "Content-Range": `bytes */${blob.size}` },
      }).catch(() => undefined);
      if (probe && (probe.status === 200 || probe.status === 201)) {
        const video: any = await probe.json();
        return { remoteId: video.id, url: `https://www.youtube.com/watch?v=${video.id}`, scheduled: !!d.scheduledFor };
      }
      if (probe?.status === 308) {
        const range = probe.headers.get("range");
        offset = range ? Number(range.split("-")[1]) + 1 : 0;
      }
    }
    throw new ApiError("youtube", 503, "Envoi interrompu plusieurs fois. Réessaie plus tard.");
  }

  async recentVideos(account: Account, limit: number): Promise<any[]> {
    const token = await this.token(account);
    const h = { headers: { Authorization: `Bearer ${token}` } };
    const ch: any = await requestJson("youtube", `${API}/channels?part=contentDetails&id=${account.remoteId}`, h);
    const uploads = ch.items?.[0]?.contentDetails?.relatedPlaylists?.uploads;
    if (!uploads) return [];
    const pl: any = await requestJson(
      "youtube",
      `${API}/playlistItems?` + new URLSearchParams({ part: "contentDetails", playlistId: uploads, maxResults: String(Math.min(limit, 50)) }),
      h,
    );
    const ids = (pl.items ?? []).map((i: any) => i.contentDetails.videoId);
    if (!ids.length) return [];
    const v: any = await requestJson(
      "youtube",
      `${API}/videos?` + new URLSearchParams({ part: "snippet,statistics,status", id: ids.join(",") }),
      h,
    );
    return (v.items ?? []).map((x: any) => ({
      id: x.id,
      title: x.snippet?.title,
      publishedAt: x.snippet?.publishedAt,
      privacy: x.status?.privacyStatus,
      url: `https://www.youtube.com/watch?v=${x.id}`,
      ...numbers(x.statistics),
    }));
  }

  async videoStats(account: Account, videoId: string): Promise<Record<string, number>> {
    const token = await this.token(account);
    const v: any = await requestJson("youtube", `${API}/videos?part=statistics&id=${encodeURIComponent(videoId)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!v.items?.length) throw new ApiError("youtube", 404, `Vidéo introuvable : ${videoId}`);
    return numbers(v.items[0].statistics);
  }

  async comments(account: Account, videoId: string, limit: number): Promise<any[]> {
    const token = await this.token(account);
    const r: any = await requestJson(
      "youtube",
      `${API}/commentThreads?` + new URLSearchParams({ part: "snippet,replies", videoId, maxResults: String(Math.min(limit, 100)), order: "time" }),
      { headers: { Authorization: `Bearer ${token}` } },
    );
    return (r.items ?? []).map((t: any) => {
      const c = t.snippet.topLevelComment;
      return {
        id: c.id,
        author: c.snippet.authorDisplayName,
        text: c.snippet.textOriginal,
        date: c.snippet.publishedAt,
        likes: c.snippet.likeCount,
        replyCount: t.snippet.totalReplyCount,
      };
    });
  }

  async reply(account: Account, commentId: string, message: string): Promise<string> {
    const token = await this.token(account);
    const r = await requestJson<{ id: string }>("youtube", `${API}/comments?part=snippet`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ snippet: { parentId: commentId, textOriginal: message } }),
    });
    return r.id;
  }
}

function numbers(stats: Record<string, string> | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(stats ?? {})) out[k] = Number(v);
  return out;
}

async function errorText(res: Response): Promise<string> {
  const t = await res.text();
  try {
    const j = JSON.parse(t);
    return j.error?.message || t;
  } catch {
    return t || `HTTP ${res.status}`;
  }
}
