import type { Config } from "../config.js";
import { ApiError, requestJson, sleep } from "../http.js";
import { fileBlob } from "../media.js";
import type { Account, Destination, MetaAuth, Store } from "../store.js";

/**
 * Meta : Instagram (compte Pro relié à une Page) et Pages Facebook,
 * via une seule connexion « Facebook Login ».
 * Docs : developers.facebook.com/docs/instagram-platform/content-publishing
 *        developers.facebook.com/docs/video-api/guides/reels-publishing
 */

export const META_SCOPES = [
  "pages_show_list",
  "pages_read_engagement",
  "pages_manage_posts",
  "pages_manage_engagement",
  "business_management",
  "instagram_basic",
  "instagram_content_publish",
  "instagram_manage_comments",
  "instagram_manage_insights",
];

export class Meta {
  /** Délai entre deux vérifications de traitement (raccourci dans les tests). */
  pollMs = 15_000;
  pollMax = 40; // ~10 minutes

  constructor(private cfg: Config, private store: Store) {}

  private get graph(): string {
    return `https://graph.facebook.com/${this.cfg.metaGraphVersion}`;
  }

  requireApp(): { appId: string; appSecret: string } {
    if (!this.cfg.metaAppId || !this.cfg.metaAppSecret) {
      throw new Error("META_APP_ID et META_APP_SECRET manquent : crée l'application Meta (voir README, étape Meta) et remplis ~/.social-publisher/.env.");
    }
    return { appId: this.cfg.metaAppId, appSecret: this.cfg.metaAppSecret };
  }

  authUrl(redirectUri: string, state: string): string {
    const { appId } = this.requireApp();
    const u = new URL(`https://www.facebook.com/${this.cfg.metaGraphVersion}/dialog/oauth`);
    u.searchParams.set("client_id", appId);
    u.searchParams.set("redirect_uri", redirectUri);
    u.searchParams.set("state", state);
    u.searchParams.set("response_type", "code");
    u.searchParams.set("scope", META_SCOPES.join(","));
    return u.toString();
  }

  /** Échange le code, obtient un jeton longue durée, puis enregistre chaque Page et son Instagram. */
  async completeConnect(code: string, redirectUri: string): Promise<string> {
    const { appId, appSecret } = this.requireApp();
    const short = await requestJson<{ access_token: string }>(
      "meta",
      `${this.graph}/oauth/access_token?` +
        new URLSearchParams({ client_id: appId, client_secret: appSecret, redirect_uri: redirectUri, code }),
    );
    const long = await requestJson<{ access_token: string; expires_in?: number }>(
      "meta",
      `${this.graph}/oauth/access_token?` +
        new URLSearchParams({
          grant_type: "fb_exchange_token",
          client_id: appId,
          client_secret: appSecret,
          fb_exchange_token: short.access_token,
        }),
    );
    const userTokenExpiresAt = long.expires_in ? new Date(Date.now() + long.expires_in * 1000).toISOString() : undefined;

    const pages: any[] = [];
    let next: string | undefined =
      `${this.graph}/me/accounts?` +
      new URLSearchParams({
        fields: "id,name,access_token,instagram_business_account{id,username,name}",
        limit: "100",
        access_token: long.access_token,
      });
    while (next) {
      const r: any = await requestJson("meta", next);
      pages.push(...(r.data ?? []));
      next = r.paging?.next;
    }
    if (!pages.length) {
      throw new Error("Aucune Page Facebook trouvée. Il faut être administrateur d'une Page et l'avoir cochée pendant la connexion.");
    }

    const now = new Date().toISOString();
    const names: string[] = [];
    for (const p of pages) {
      const auth: MetaAuth = { kind: "meta", pageAccessToken: p.access_token, pageId: p.id, userTokenExpiresAt };
      this.store.upsertAccount({ id: `facebook:${p.id}`, platform: "facebook", remoteId: p.id, name: p.name, connectedAt: now, auth });
      names.push(`Page Facebook « ${p.name} »`);
      const ig = p.instagram_business_account;
      if (ig?.id) {
        this.store.upsertAccount({
          id: `instagram:${ig.id}`,
          platform: "instagram",
          remoteId: ig.id,
          name: ig.name || ig.username,
          username: ig.username,
          connectedAt: now,
          auth,
        });
        names.push(`Instagram @${ig.username}`);
      }
    }
    return `Connecté : ${names.join(", ")}.`;
  }

  private auth(account: Account): MetaAuth {
    if (account.auth.kind !== "meta") throw new Error(`Compte ${account.id} : ce n'est pas un compte Meta.`);
    return account.auth;
  }

  // ---------- Instagram ----------

  async publishInstagramReel(account: Account, d: Destination, caption: string, media: { path?: string; url?: string }): Promise<{ remoteId: string; url?: string }> {
    const { pageAccessToken: token } = this.auth(account);
    const params: Record<string, string> = {
      media_type: "REELS",
      caption,
      share_to_feed: String(d.shareToFeed ?? true),
      access_token: token,
    };
    if (media.url) params.video_url = media.url;
    else params.upload_type = "resumable";

    const container = await requestJson<{ id: string; uri?: string }>("instagram", `${this.graph}/${account.remoteId}/media`, {
      method: "POST",
      body: new URLSearchParams(params),
    });

    if (!media.url) {
      const uploadUrl = container.uri || `https://rupload.facebook.com/ig-api-upload/${this.cfg.metaGraphVersion}/${container.id}`;
      const blob = await fileBlob(media.path!);
      await requestJson("instagram", uploadUrl, {
        method: "POST",
        headers: { Authorization: `OAuth ${token}`, offset: "0", file_size: String(blob.size) },
        body: blob,
      });
    }

    // Instagram traite la vidéo : on attend FINISHED avant de publier.
    let status = "IN_PROGRESS";
    for (let i = 0; i < this.pollMax; i++) {
      const s = await requestJson<{ status_code: string; status?: string }>(
        "instagram",
        `${this.graph}/${container.id}?` + new URLSearchParams({ fields: "status_code,status", access_token: token }),
      );
      status = s.status_code;
      if (status === "FINISHED") break;
      if (status === "ERROR" || status === "EXPIRED") {
        throw new ApiError("instagram", 400, `Traitement de la vidéo refusé (${status}${s.status ? " : " + s.status : ""}).`);
      }
      await sleep(this.pollMs);
    }
    if (status !== "FINISHED") throw new ApiError("instagram", 408, "La vidéo est encore en traitement après 10 minutes. Réessaie plus tard.");

    const published = await requestJson<{ id: string }>("instagram", `${this.graph}/${account.remoteId}/media_publish`, {
      method: "POST",
      body: new URLSearchParams({ creation_id: container.id, access_token: token }),
    });
    const info = await requestJson<{ permalink?: string }>(
      "instagram",
      `${this.graph}/${published.id}?` + new URLSearchParams({ fields: "permalink", access_token: token }),
    ).catch(() => ({}) as { permalink?: string });
    return { remoteId: published.id, url: info.permalink };
  }

  async publishingQuota(account: Account): Promise<unknown> {
    const { pageAccessToken: token } = this.auth(account);
    return requestJson(
      "instagram",
      `${this.graph}/${account.remoteId}/content_publishing_limit?` + new URLSearchParams({ fields: "config,quota_usage", access_token: token }),
    );
  }

  // ---------- Facebook (Reels de Page) ----------

  async publishFacebookReel(
    account: Account,
    d: Destination,
    description: string,
    media: { path?: string; url?: string },
  ): Promise<{ remoteId: string; url?: string; scheduled: boolean }> {
    const { pageAccessToken: token } = this.auth(account);
    const start = await requestJson<{ video_id: string; upload_url?: string }>("facebook", `${this.graph}/${account.remoteId}/video_reels`, {
      method: "POST",
      body: new URLSearchParams({ upload_phase: "start", access_token: token }),
    });
    const uploadUrl = `https://rupload.facebook.com/video-upload/${this.cfg.metaGraphVersion}/${start.video_id}`;
    if (media.url) {
      await requestJson("facebook", uploadUrl, { method: "POST", headers: { Authorization: `OAuth ${token}`, file_url: media.url } });
    } else {
      const blob = await fileBlob(media.path!);
      await requestJson("facebook", uploadUrl, {
        method: "POST",
        headers: { Authorization: `OAuth ${token}`, offset: "0", file_size: String(blob.size) },
        body: blob,
      });
    }
    const finish: Record<string, string> = {
      upload_phase: "finish",
      video_id: start.video_id,
      description,
      access_token: token,
    };
    if (d.title) finish.title = d.title;
    if (d.scheduledFor) {
      finish.video_state = "SCHEDULED";
      finish.scheduled_publish_time = String(Math.floor(new Date(d.scheduledFor).getTime() / 1000));
    } else {
      finish.video_state = "PUBLISHED";
    }
    await requestJson("facebook", `${this.graph}/${account.remoteId}/video_reels`, { method: "POST", body: new URLSearchParams(finish) });
    return { remoteId: start.video_id, url: `https://www.facebook.com/reel/${start.video_id}`, scheduled: !!d.scheduledFor };
  }

  async facebookVideoStatus(account: Account, videoId: string): Promise<unknown> {
    const { pageAccessToken: token } = this.auth(account);
    return requestJson("facebook", `${this.graph}/${videoId}?` + new URLSearchParams({ fields: "status,permalink_url", access_token: token }));
  }

  // ---------- Lecture : posts, stats, commentaires ----------

  async recentMedia(account: Account, limit: number): Promise<any[]> {
    const { pageAccessToken: token } = this.auth(account);
    if (account.platform === "instagram") {
      const r: any = await requestJson(
        "instagram",
        `${this.graph}/${account.remoteId}/media?` +
          new URLSearchParams({
            fields: "id,caption,media_type,media_product_type,permalink,timestamp,like_count,comments_count",
            limit: String(limit),
            access_token: token,
          }),
      );
      return r.data ?? [];
    }
    const r: any = await requestJson(
      "facebook",
      `${this.graph}/${account.remoteId}/video_reels?` +
        new URLSearchParams({ fields: "id,description,permalink_url,created_time,length", limit: String(limit), access_token: token }),
    );
    return r.data ?? [];
  }

  async postInsights(account: Account, mediaId: string): Promise<Record<string, number>> {
    const { pageAccessToken: token } = this.auth(account);
    if (account.platform === "instagram") {
      const metrics = ["views", "reach", "likes", "comments", "shares", "saved", "total_interactions"];
      const r: any = await requestJson(
        "instagram",
        `${this.graph}/${mediaId}/insights?` + new URLSearchParams({ metric: metrics.join(","), access_token: token }),
      );
      const out: Record<string, number> = {};
      for (const m of r.data ?? []) out[m.name] = m.values?.[0]?.value ?? m.total_value?.value;
      return out;
    }
    const r: any = await requestJson(
      "facebook",
      `${this.graph}/${mediaId}/video_insights?` + new URLSearchParams({ access_token: token }),
    );
    const out: Record<string, number> = {};
    for (const m of r.data ?? []) out[m.name] = m.values?.[0]?.value;
    return out;
  }

  async comments(account: Account, mediaId: string, limit: number): Promise<any[]> {
    const { pageAccessToken: token } = this.auth(account);
    const fields = account.platform === "instagram" ? "id,text,username,timestamp,like_count,replies{id,text,username,timestamp}" : "id,message,from,created_time,comment_count";
    const r: any = await requestJson(
      account.platform,
      `${this.graph}/${mediaId}/comments?` + new URLSearchParams({ fields, limit: String(limit), access_token: token }),
    );
    return (r.data ?? []).map((c: any) =>
      account.platform === "instagram"
        ? { id: c.id, author: c.username, text: c.text, date: c.timestamp, likes: c.like_count, replies: c.replies?.data ?? [] }
        : { id: c.id, author: c.from?.name, text: c.message, date: c.created_time, replyCount: c.comment_count },
    );
  }

  async reply(account: Account, commentId: string, message: string): Promise<string> {
    const { pageAccessToken: token } = this.auth(account);
    const edge = account.platform === "instagram" ? "replies" : "comments";
    const r = await requestJson<{ id: string }>(account.platform, `${this.graph}/${commentId}/${edge}`, {
      method: "POST",
      body: new URLSearchParams({ message, access_token: token }),
    });
    return r.id;
  }
}
