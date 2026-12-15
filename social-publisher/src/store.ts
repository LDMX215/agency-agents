import { createHash, randomUUID } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export type Platform = "instagram" | "facebook" | "youtube";

export interface MetaAuth {
  kind: "meta";
  /** Jeton de Page (sans date d'expiration quand il vient d'un jeton utilisateur longue durée). */
  pageAccessToken: string;
  pageId: string;
  userTokenExpiresAt?: string;
}

export interface GoogleAuth {
  kind: "google";
  accessToken: string;
  refreshToken: string;
  expiresAt: number; // epoch ms
}

export interface Account {
  /** Identifiant stable : "<plateforme>:<id distant>". */
  id: string;
  platform: Platform;
  remoteId: string;
  name: string;
  username?: string;
  connectedAt: string;
  auth: MetaAuth | GoogleAuth;
}

export type DestinationStatus = "draft" | "publishing" | "scheduled" | "published" | "failed";

export interface Destination {
  id: string;
  accountId: string;
  platform: Platform;
  /** Texte propre à ce réseau (sinon le texte commun). Pour YouTube : la description. */
  text?: string;
  /** YouTube : titre (obligatoire). Facebook : titre facultatif. */
  title?: string;
  /** YouTube uniquement. */
  privacy?: "public" | "unlisted" | "private";
  tags?: string[];
  /** Instagram : le reel apparaît aussi dans le fil (par défaut oui). */
  shareToFeed?: boolean;
  /** Programmation native (YouTube, Facebook). ISO 8601 avec fuseau. */
  scheduledFor?: string;
  status: DestinationStatus;
  remoteId?: string;
  url?: string;
  error?: string;
  updatedAt: string;
}

export interface Media {
  /** Chemin d'un fichier vidéo sur cette machine. */
  path?: string;
  /** Ou une URL publique directe vers le fichier vidéo. */
  url?: string;
}

export interface Post {
  id: string;
  createdAt: string;
  updatedAt: string;
  /** Change dès que le contenu change : la publication exige la révision approuvée. */
  revision: string;
  text: string;
  media: Media;
  destinations: Destination[];
}

interface Data {
  accounts: Account[];
  posts: Post[];
}

export function computeRevision(p: Pick<Post, "text" | "media" | "destinations">): string {
  const shape = {
    text: p.text,
    media: p.media,
    destinations: p.destinations.map((d) => ({
      accountId: d.accountId,
      text: d.text,
      title: d.title,
      privacy: d.privacy,
      tags: d.tags,
      shareToFeed: d.shareToFeed,
      scheduledFor: d.scheduledFor,
    })),
  };
  return createHash("sha256").update(JSON.stringify(shape)).digest("hex").slice(0, 16);
}

export class Store {
  private file: string;
  private data: Data;

  constructor(private home: string) {
    this.file = join(home, "data.json");
    this.data = this.read();
  }

  private read(): Data {
    if (!existsSync(this.file)) return { accounts: [], posts: [] };
    const parsed = JSON.parse(readFileSync(this.file, "utf8"));
    return { accounts: parsed.accounts ?? [], posts: parsed.posts ?? [] };
  }

  private save(): void {
    mkdirSync(this.home, { recursive: true, mode: 0o700 });
    const tmp = this.file + ".tmp";
    writeFileSync(tmp, JSON.stringify(this.data, null, 2), { mode: 0o600 });
    renameSync(tmp, this.file);
    chmodSync(this.file, 0o600);
  }

  // Comptes

  listAccounts(): Account[] {
    return [...this.data.accounts];
  }

  getAccount(id: string): Account | undefined {
    return this.data.accounts.find((a) => a.id === id);
  }

  upsertAccount(account: Account): void {
    const i = this.data.accounts.findIndex((a) => a.id === account.id);
    if (i >= 0) this.data.accounts[i] = account;
    else this.data.accounts.push(account);
    this.save();
  }

  removeAccount(id: string): boolean {
    const before = this.data.accounts.length;
    this.data.accounts = this.data.accounts.filter((a) => a.id !== id);
    this.save();
    return this.data.accounts.length < before;
  }

  // Posts

  listPosts(): Post[] {
    return [...this.data.posts].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  getPost(id: string): Post | undefined {
    return this.data.posts.find((p) => p.id === id);
  }

  createPost(input: { text: string; media: Media; destinations: Omit<Destination, "id" | "status" | "updatedAt">[] }): Post {
    const now = new Date().toISOString();
    const destinations: Destination[] = input.destinations.map((d) => ({
      ...d,
      id: randomUUID(),
      status: "draft",
      updatedAt: now,
    }));
    const post: Post = {
      id: randomUUID(),
      createdAt: now,
      updatedAt: now,
      text: input.text,
      media: input.media,
      destinations,
      revision: "",
    };
    post.revision = computeRevision(post);
    this.data.posts.push(post);
    this.save();
    return post;
  }

  updatePost(post: Post): void {
    post.updatedAt = new Date().toISOString();
    post.revision = computeRevision(post);
    const i = this.data.posts.findIndex((p) => p.id === post.id);
    if (i < 0) throw new Error(`Post introuvable : ${post.id}`);
    this.data.posts[i] = post;
    this.save();
  }

  updateDestination(postId: string, destId: string, patch: Partial<Destination>): void {
    const post = this.getPost(postId);
    if (!post) return;
    const d = post.destinations.find((x) => x.id === destId);
    if (!d) return;
    Object.assign(d, patch, { updatedAt: new Date().toISOString() });
    this.save();
  }

  deletePost(id: string): boolean {
    const before = this.data.posts.length;
    this.data.posts = this.data.posts.filter((p) => p.id !== id);
    this.save();
    return this.data.posts.length < before;
  }

  /** Au démarrage : une publication restée « en cours » a été interrompue par un arrêt du serveur. */
  markInterrupted(): number {
    let n = 0;
    for (const p of this.data.posts) {
      for (const d of p.destinations) {
        if (d.status === "publishing") {
          d.status = "failed";
          d.error = "Interrompu (le serveur s'est arrêté pendant l'envoi). Vérifie sur le réseau avant de relancer.";
          n++;
        }
      }
    }
    if (n) this.save();
    return n;
  }
}
