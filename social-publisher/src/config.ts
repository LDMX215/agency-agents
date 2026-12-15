import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export interface Config {
  /** Dossier où sont rangés les jetons et les brouillons (jamais dans le dépôt). */
  home: string;
  metaAppId?: string;
  metaAppSecret?: string;
  metaGraphVersion: string;
  googleClientId?: string;
  googleClientSecret?: string;
  /** Port local qui reçoit le retour de connexion (OAuth). */
  oauthPort: number;
}

/** Lit un fichier .env très simple (CLE=valeur, # commentaires). */
export function parseDotEnv(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq < 1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const home = env.SOCIAL_PUBLISHER_HOME || join(homedir(), ".social-publisher");
  const envFile = join(home, ".env");
  const fileVars = existsSync(envFile) ? parseDotEnv(readFileSync(envFile, "utf8")) : {};
  const get = (k: string) => env[k] || fileVars[k] || undefined;
  return {
    home,
    metaAppId: get("META_APP_ID"),
    metaAppSecret: get("META_APP_SECRET"),
    metaGraphVersion: get("META_GRAPH_VERSION") || "v27.0",
    googleClientId: get("GOOGLE_CLIENT_ID"),
    googleClientSecret: get("GOOGLE_CLIENT_SECRET"),
    oauthPort: Number(get("OAUTH_PORT") || 8765),
  };
}
