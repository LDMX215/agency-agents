import { execFile } from "node:child_process";
import { createWriteStream, existsSync, openAsBlob, statSync } from "node:fs";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";
import { rawFetch } from "./http.js";

const run = promisify(execFile);

export interface VideoInfo {
  sizeBytes: number;
  durationSec?: number;
  width?: number;
  height?: number;
  contentType: string;
}

export function contentTypeFor(path: string): string {
  const ext = extname(path).toLowerCase();
  if (ext === ".mov") return "video/quicktime";
  return "video/mp4";
}

export function checkLocalFile(path: string): string | undefined {
  if (!existsSync(path)) return `Fichier introuvable : ${path}`;
  const ext = extname(path).toLowerCase();
  if (ext !== ".mp4" && ext !== ".mov") return `Format non pris en charge (${ext || "sans extension"}) : il faut un .mp4 ou un .mov.`;
  return undefined;
}

/** Taille, et si ffprobe est installé : durée et dimensions. */
export async function probe(path: string): Promise<VideoInfo> {
  const info: VideoInfo = { sizeBytes: statSync(path).size, contentType: contentTypeFor(path) };
  try {
    const { stdout } = await run(
      "ffprobe",
      ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:format=duration", "-of", "json", path],
      { timeout: 20_000 },
    );
    const j = JSON.parse(stdout);
    const s = j.streams?.[0];
    if (s?.width) info.width = Number(s.width);
    if (s?.height) info.height = Number(s.height);
    if (j.format?.duration) info.durationSec = Number(j.format.duration);
  } catch {
    // ffprobe absent ou fichier illisible : on garde la taille seule.
  }
  return info;
}

export async function fileBlob(path: string): Promise<Blob> {
  return openAsBlob(path, { type: contentTypeFor(path) });
}

/** Télécharge une vidéo depuis une URL publique vers un fichier temporaire. */
export async function downloadToTemp(url: string): Promise<string> {
  const res = await rawFetch(url);
  if (!res.ok || !res.body) throw new Error(`Téléchargement impossible (${res.status}) : ${url}`);
  const dir = await mkdtemp(join(tmpdir(), "social-publisher-"));
  const ext = /\.mov(\?|$)/i.test(url) ? ".mov" : ".mp4";
  const file = join(dir, "video" + ext);
  await pipeline(Readable.fromWeb(res.body as any), createWriteStream(file));
  return file;
}
