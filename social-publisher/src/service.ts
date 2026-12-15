import { rmSync } from "node:fs";
import { dirname } from "node:path";
import type { Config } from "./config.js";
import { checkLocalFile, downloadToTemp, probe, type VideoInfo } from "./media.js";
import { CallbackServer, pkcePair, randomState } from "./oauth.js";
import { Meta } from "./platforms/meta.js";
import { YouTube } from "./platforms/youtube.js";
import { Store, type Account, type Destination, type Media, type Post } from "./store.js";
import { checkDestination, checkMedia, type Check } from "./validate.js";

export interface DestinationInput {
  accountId: string;
  text?: string;
  title?: string;
  privacy?: "public" | "unlisted" | "private";
  tags?: string[];
  shareToFeed?: boolean;
  scheduledFor?: string;
}

export interface PostInput {
  text: string;
  mediaPath?: string;
  mediaUrl?: string;
  destinations: DestinationInput[];
}

export class Service {
  readonly store: Store;
  readonly meta: Meta;
  readonly youtube: YouTube;
  readonly callbacks: CallbackServer;
  private jobs = new Set<Promise<void>>();

  constructor(private cfg: Config) {
    this.store = new Store(cfg.home);
    this.store.markInterrupted();
    this.meta = new Meta(cfg, this.store);
    this.youtube = new YouTube(cfg, this.store);
    this.callbacks = new CallbackServer(cfg.oauthPort);
  }

  // ---------- Comptes ----------

  accountsView() {
    return this.store.listAccounts().map((a) => ({
      accountId: a.id,
      platform: a.platform,
      name: a.name,
      username: a.username,
      connectedAt: a.connectedAt,
      ...(a.auth.kind === "meta" && a.auth.userTokenExpiresAt ? { metaLoginRenewBefore: a.auth.userTokenExpiresAt } : {}),
    }));
  }

  recentConnections() {
    return [...this.callbacks.results.values()].slice(-5);
  }

  async connect(platform: "meta" | "youtube"): Promise<{ url: string; redirectUri: string }> {
    const state = randomState();
    const redirectUri = this.callbacks.redirectUri;
    if (platform === "meta") {
      const url = this.meta.authUrl(redirectUri, state);
      await this.callbacks.expect(state, "meta", (code) => this.meta.completeConnect(code, redirectUri));
      return { url, redirectUri };
    }
    const { verifier, challenge } = pkcePair();
    const url = this.youtube.authUrl(redirectUri, state, challenge);
    await this.callbacks.expect(state, "youtube", (code) => this.youtube.completeConnect(code, redirectUri, verifier));
    return { url, redirectUri };
  }

  disconnect(accountId: string): boolean {
    return this.store.removeAccount(accountId);
  }

  private account(id: string): Account {
    const a = this.store.getAccount(id);
    if (!a) throw new Error(`Compte inconnu : ${id}. Appelle list_accounts pour voir les comptes connectés.`);
    return a;
  }

  // ---------- Brouillons ----------

  private async check(post: Pick<Post, "text" | "media" | "destinations">) {
    const localError = post.media.path ? checkLocalFile(post.media.path) : undefined;
    const mediaCheck = checkMedia(post.media, localError);
    let info: VideoInfo | undefined;
    if (post.media.path && !localError) info = await probe(post.media.path);
    const perDest = post.destinations.map((d) => checkDestination(d, post.text, info));
    const ready =
      mediaCheck.errors.length === 0 &&
      perDest.every((c) => c.errors.length === 0) &&
      post.destinations.length > 0;
    return { mediaCheck, info, perDest, ready };
  }

  private toDestinations(inputs: DestinationInput[]): Omit<Destination, "id" | "status" | "updatedAt">[] {
    const seen = new Set<string>();
    return inputs.map((i) => {
      if (seen.has(i.accountId)) throw new Error(`Compte en double dans les destinations : ${i.accountId}. Un seul envoi par compte.`);
      seen.add(i.accountId);
      const a = this.account(i.accountId);
      return {
        accountId: a.id,
        platform: a.platform,
        text: i.text,
        title: i.title,
        privacy: i.privacy,
        tags: i.tags,
        shareToFeed: i.shareToFeed,
        scheduledFor: i.scheduledFor,
      };
    });
  }

  private media(input: { mediaPath?: string; mediaUrl?: string }): Media {
    return { path: input.mediaPath, url: input.mediaUrl };
  }

  async createPost(input: PostInput) {
    const post = this.store.createPost({
      text: input.text,
      media: this.media(input),
      destinations: this.toDestinations(input.destinations),
    });
    return this.view(post, await this.check(post));
  }

  async updatePost(postId: string, patch: Partial<PostInput>) {
    const post = this.requirePost(postId);
    if (post.destinations.some((d) => d.status !== "draft" && d.status !== "failed")) {
      throw new Error("Ce post a déjà été envoyé (en tout ou partie) : crée un nouveau brouillon plutôt que de le modifier.");
    }
    if (patch.text !== undefined) post.text = patch.text;
    if (patch.mediaPath !== undefined || patch.mediaUrl !== undefined) post.media = this.media(patch);
    if (patch.destinations) {
      post.destinations = this.toDestinations(patch.destinations).map((d) => ({
        ...d,
        id: crypto.randomUUID(),
        status: "draft" as const,
        updatedAt: new Date().toISOString(),
      }));
    }
    this.store.updatePost(post);
    return this.view(post, await this.check(post));
  }

  async getPost(postId: string) {
    const post = this.requirePost(postId);
    return this.view(post, await this.check(post));
  }

  listPosts(limit: number) {
    return this.store.listPosts().slice(0, limit).map((p) => ({
      postId: p.id,
      createdAt: p.createdAt,
      text: preview(p.text),
      destinations: p.destinations.map((d) => ({ platform: d.platform, accountId: d.accountId, status: d.status, url: d.url, error: d.error })),
    }));
  }

  deleteDraft(postId: string): boolean {
    const post = this.requirePost(postId);
    if (post.destinations.some((d) => d.status !== "draft" && d.status !== "failed")) {
      throw new Error("Ce post a déjà été envoyé : on ne le supprime pas d'ici (cela ne retirerait rien des réseaux).");
    }
    return this.store.deletePost(postId);
  }

  private requirePost(postId: string): Post {
    const p = this.store.getPost(postId);
    if (!p) throw new Error(`Post introuvable : ${postId}`);
    return p;
  }

  private view(post: Post, c: { mediaCheck: Check; info?: VideoInfo; perDest: Check[]; ready: boolean }) {
    return {
      postId: post.id,
      revision: post.revision,
      ready: c.ready,
      text: post.text,
      media: {
        ...post.media,
        ...(c.info
          ? {
              sizeMB: Math.round((c.info.sizeBytes / 1024 / 1024) * 10) / 10,
              durationSec: c.info.durationSec && Math.round(c.info.durationSec * 10) / 10,
              resolution: c.info.width ? `${c.info.width}x${c.info.height}` : undefined,
            }
          : {}),
        errors: c.mediaCheck.errors,
        warnings: c.mediaCheck.warnings,
      },
      destinations: post.destinations.map((d, i) => ({
        destinationId: d.id,
        accountId: d.accountId,
        platform: d.platform,
        account: this.store.getAccount(d.accountId)?.name,
        title: d.title,
        text: d.text ?? post.text,
        privacy: d.privacy,
        scheduledFor: d.scheduledFor,
        status: d.status,
        url: d.url,
        error: d.error,
        errors: c.perDest[i]?.errors ?? [],
        warnings: c.perDest[i]?.warnings ?? [],
      })),
    };
  }

  // ---------- Publication ----------

  async publishPost(postId: string, revision: string, destinationIds?: string[]) {
    const post = this.requirePost(postId);
    if (post.revision !== revision) {
      throw new Error(`Le brouillon a changé depuis sa validation (révision actuelle ${post.revision}). Montre-le de nouveau à la personne avant de publier.`);
    }
    const c = await this.check(post);
    if (c.mediaCheck.errors.length) throw new Error("Vidéo refusée : " + c.mediaCheck.errors.join(" "));

    const targets = post.destinations.filter((d, i) => {
      if (destinationIds && !destinationIds.includes(d.id)) return false;
      if (c.perDest[i].errors.length) return false;
      // Par défaut : uniquement les brouillons. Un échec n'est relancé que s'il est nommé.
      return d.status === "draft" || (d.status === "failed" && !!destinationIds?.includes(d.id));
    });
    for (const d of targets) this.store.updateDestination(post.id, d.id, { status: "publishing", error: undefined });

    if (targets.length) {
      const job = this.run(post, targets).finally(() => this.jobs.delete(job));
      this.jobs.add(job);
    }
    return {
      started: targets.map((d) => ({ destinationId: d.id, platform: d.platform, accountId: d.accountId })),
      skipped: post.destinations
        .filter((d) => !targets.includes(d))
        .map((d) => {
          const i = post.destinations.indexOf(d);
          return {
            destinationId: d.id,
            platform: d.platform,
            status: d.status,
            reason: c.perDest[i].errors.length ? c.perDest[i].errors.join(" ") : `déjà ${d.status}`,
          };
        }),
      next: "L'envoi tourne en arrière-plan. Appelle get_post dans une minute ou deux pour voir le résultat de chaque réseau.",
    };
  }

  /** Attend la fin des envois en cours (tests, arrêt propre). */
  async waitIdle(): Promise<void> {
    while (this.jobs.size) await Promise.allSettled([...this.jobs]);
  }

  private async run(post: Post, targets: Destination[]): Promise<void> {
    let downloaded: string | undefined;
    const localPath = async (): Promise<string> => {
      if (post.media.path) return post.media.path;
      downloaded ??= await downloadToTemp(post.media.url!);
      return downloaded;
    };
    try {
      // Un réseau après l'autre : un échec n'empêche pas les autres.
      for (const d of targets) {
        try {
          const account = this.account(d.accountId);
          const text = d.text ?? post.text;
          if (d.platform === "instagram") {
            const r = await this.meta.publishInstagramReel(account, d, text, post.media);
            this.store.updateDestination(post.id, d.id, { status: "published", remoteId: r.remoteId, url: r.url });
          } else if (d.platform === "facebook") {
            const r = await this.meta.publishFacebookReel(account, d, text, post.media);
            this.store.updateDestination(post.id, d.id, { status: r.scheduled ? "scheduled" : "published", remoteId: r.remoteId, url: r.url });
          } else {
            const r = await this.youtube.upload(account, d, text, await localPath());
            this.store.updateDestination(post.id, d.id, { status: r.scheduled ? "scheduled" : "published", remoteId: r.remoteId, url: r.url });
          }
        } catch (e: any) {
          this.store.updateDestination(post.id, d.id, { status: "failed", error: e.message });
        }
      }
    } finally {
      if (downloaded) rmSync(dirname(downloaded), { recursive: true, force: true });
    }
  }

  // ---------- Lecture et réponses ----------

  async recentMedia(accountId: string, limit: number) {
    const a = this.account(accountId);
    return a.platform === "youtube" ? this.youtube.recentVideos(a, limit) : this.meta.recentMedia(a, limit);
  }

  async analytics(accountId: string, mediaId: string) {
    const a = this.account(accountId);
    return a.platform === "youtube" ? this.youtube.videoStats(a, mediaId) : this.meta.postInsights(a, mediaId);
  }

  async comments(accountId: string, mediaId: string, limit: number) {
    const a = this.account(accountId);
    return a.platform === "youtube" ? this.youtube.comments(a, mediaId, limit) : this.meta.comments(a, mediaId, limit);
  }

  async reply(accountId: string, commentId: string, message: string) {
    const a = this.account(accountId);
    return a.platform === "youtube" ? this.youtube.reply(a, commentId, message) : this.meta.reply(a, commentId, message);
  }
}

function preview(s: string): string {
  return s.length > 80 ? s.slice(0, 77) + "..." : s;
}
