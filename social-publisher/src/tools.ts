import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { Service } from "./service.js";

const destination = z.object({
  accountId: z.string().describe("Identifiant exact renvoyé par list_accounts, par exemple instagram:1784..."),
  text: z.string().optional().describe("Texte propre à ce réseau (sinon le texte commun). Pour YouTube : la description."),
  title: z.string().optional().describe("YouTube : titre, obligatoire, 100 caractères max. Facebook : titre facultatif."),
  privacy: z
    .enum(["public", "unlisted", "private"])
    .optional()
    .describe("YouTube uniquement, obligatoire. C'est à la personne de choisir : demande-lui, ne le devine jamais."),
  tags: z.array(z.string()).max(30).optional().describe("YouTube : mots-clés."),
  shareToFeed: z.boolean().optional().describe("Instagram : le reel apparaît aussi dans le fil (oui par défaut)."),
  scheduledFor: z
    .string()
    .optional()
    .describe("Programmation (YouTube et Facebook seulement), ISO 8601 avec fuseau, ex. 2026-12-20T18:30:00+01:00. Instagram : non disponible par l'API."),
});

const postShape = {
  text: z.string().describe("Le texte commun : la légende, ou la description YouTube."),
  mediaPath: z.string().optional().describe("Chemin absolu d'un .mp4 ou .mov sur la machine qui fait tourner ce serveur."),
  mediaUrl: z.string().optional().describe("Ou un lien https direct et public vers le fichier vidéo (pas une page de partage)."),
  destinations: z.array(destination).min(1).max(20),
};

function ok(data: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }] };
}

function fail(e: unknown) {
  const msg = e instanceof Error ? e.message : String(e);
  return { content: [{ type: "text" as const, text: `Erreur : ${msg}` }], isError: true };
}

function wrap<A>(fn: (args: A) => Promise<unknown> | unknown) {
  return async (args: A) => {
    try {
      return ok(await fn(args));
    } catch (e) {
      return fail(e);
    }
  };
}

export function buildServer(service: Service): McpServer {
  const server = new McpServer(
    { name: "social-publisher", version: "0.1.0" },
    {
      instructions:
        "Outil maison pour publier des vidéos sur Instagram (Reels), Facebook (Reels de Page) et YouTube via les API officielles. " +
        "Règle d'or : rien n'est publié ni envoyé sans un « oui » explicite de la personne sur le contenu exact affiché. " +
        "Ordre : list_accounts, create_post (brouillon vérifié), montrer le brouillon, attendre le oui, publish_post avec la révision, puis get_post.",
    },
  );

  server.registerTool(
    "list_accounts",
    {
      title: "Comptes connectés",
      description: "Liste les comptes connectés (Instagram, Pages Facebook, chaînes YouTube) avec leur accountId, et l'état des dernières connexions.",
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    wrap(() => ({ accounts: service.accountsView(), recentConnections: service.recentConnections() })),
  );

  server.registerTool(
    "connect_account",
    {
      title: "Connecter un compte",
      description:
        "Donne un lien de connexion officiel. platform \"meta\" connecte en une fois les Pages Facebook et les comptes Instagram Pro qui leur sont reliés ; \"youtube\" connecte une chaîne. " +
        "Montre le lien à la personne : elle se connecte sur le site du réseau dans son navigateur, sur la même machine que ce serveur. Ne demande jamais de mot de passe. " +
        "Quand elle dit avoir fini, appelle list_accounts pour vérifier. Le lien expire après 10 minutes.",
      inputSchema: { platform: z.enum(["meta", "youtube"]) },
    },
    wrap(async ({ platform }: { platform: "meta" | "youtube" }) => {
      const r = await service.connect(platform);
      return { authorizationUrl: r.url, redirectUri: r.redirectUri, next: "Ouvre ce lien, autorise l'accès, puis reviens ici." };
    }),
  );

  server.registerTool(
    "disconnect_account",
    {
      title: "Déconnecter un compte",
      description: "Oublie le compte et ses jetons sur cette machine. Ne supprime rien sur le réseau. Seulement à la demande de la personne.",
      inputSchema: { accountId: z.string() },
      annotations: { destructiveHint: true },
    },
    wrap(({ accountId }: { accountId: string }) => ({ removed: service.disconnect(accountId) })),
  );

  server.registerTool(
    "create_post",
    {
      title: "Créer un brouillon",
      description:
        "Crée un brouillon et le vérifie pour chaque réseau, sans rien publier. Un seul brouillon pour tous les réseaux : chaque destination peut avoir son propre texte. " +
        "Renvoie postId, revision, ready et, par destination, errors et warnings. Montre le résultat à la personne ; corrige les erreurs avec update_post.",
      inputSchema: postShape,
    },
    wrap((args: any) => service.createPost(args)),
  );

  server.registerTool(
    "update_post",
    {
      title: "Modifier un brouillon",
      description: "Modifie un brouillon pas encore envoyé. destinations, si donné, remplace toute la liste. Renvoie une nouvelle révision : remontre le brouillon avant de publier.",
      inputSchema: {
        postId: z.string(),
        text: postShape.text.optional(),
        mediaPath: postShape.mediaPath,
        mediaUrl: postShape.mediaUrl,
        destinations: postShape.destinations.optional(),
      },
    },
    wrap(({ postId, ...patch }: any) => service.updatePost(postId, patch)),
  );

  server.registerTool(
    "get_post",
    {
      title: "Voir un post",
      description: "Relit un brouillon ou un post envoyé : statut par réseau (draft, publishing, scheduled, published, failed), lien, erreur.",
      inputSchema: { postId: z.string() },
      annotations: { readOnlyHint: true },
    },
    wrap(({ postId }: { postId: string }) => service.getPost(postId)),
  );

  server.registerTool(
    "list_posts",
    {
      title: "Lister les posts",
      description: "Les derniers brouillons et posts envoyés depuis cet outil.",
      inputSchema: { limit: z.number().int().min(1).max(100).default(20) },
      annotations: { readOnlyHint: true },
    },
    wrap(({ limit }: { limit: number }) => service.listPosts(limit)),
  );

  server.registerTool(
    "delete_draft",
    {
      title: "Supprimer un brouillon",
      description: "Supprime un brouillon jamais envoyé. Ne touche à rien sur les réseaux.",
      inputSchema: { postId: z.string() },
      annotations: { destructiveHint: true },
    },
    wrap(({ postId }: { postId: string }) => ({ deleted: service.deleteDraft(postId) })),
  );

  server.registerTool(
    "publish_post",
    {
      title: "Publier (après le oui)",
      description:
        "PUBLIE PUBLIQUEMENT au nom de la personne. À n'appeler QUE quand la personne, après avoir vu le brouillon exact (texte, vidéo, réseaux, date, visibilité), a répondu oui. " +
        "La demande de départ n'est pas un oui. Passe la revision du brouillon approuvé : si le brouillon a changé, l'appel est refusé. " +
        "Envoie chaque destination en brouillon ; une destination en échec n'est relancée que si son destinationId est donné. L'envoi tourne en arrière-plan : suis-le avec get_post.",
      inputSchema: {
        postId: z.string(),
        revision: z.string(),
        destinationIds: z.array(z.string()).optional().describe("Limiter à ces destinations (ou relancer celles en échec)."),
      },
      annotations: { destructiveHint: false, openWorldHint: true },
    },
    wrap(({ postId, revision, destinationIds }: { postId: string; revision: string; destinationIds?: string[] }) =>
      service.publishPost(postId, revision, destinationIds),
    ),
  );

  server.registerTool(
    "list_recent_media",
    {
      title: "Dernières publications",
      description: "Les dernières vidéos d'un compte, avec leurs chiffres de base (vues, likes, commentaires selon le réseau).",
      inputSchema: { accountId: z.string(), limit: z.number().int().min(1).max(50).default(12) },
      annotations: { readOnlyHint: true },
    },
    wrap(({ accountId, limit }: { accountId: string; limit: number }) => service.recentMedia(accountId, limit)),
  );

  server.registerTool(
    "get_post_analytics",
    {
      title: "Statistiques d'une publication",
      description: "Statistiques d'une vidéo publiée (mediaId Instagram ou Facebook, ou id de vidéo YouTube). Les chiffres Instagram peuvent avoir jusqu'à 48 h de retard.",
      inputSchema: { accountId: z.string(), mediaId: z.string() },
      annotations: { readOnlyHint: true },
    },
    wrap(({ accountId, mediaId }: { accountId: string; mediaId: string }) => service.analytics(accountId, mediaId)),
  );

  server.registerTool(
    "get_comments",
    {
      title: "Lire les commentaires",
      description: "Les commentaires d'une publication, les plus récents d'abord.",
      inputSchema: { accountId: z.string(), mediaId: z.string(), limit: z.number().int().min(1).max(100).default(50) },
      annotations: { readOnlyHint: true },
    },
    wrap(({ accountId, mediaId, limit }: { accountId: string; mediaId: string; limit: number }) => service.comments(accountId, mediaId, limit)),
  );

  server.registerTool(
    "reply_to_comment",
    {
      title: "Répondre à un commentaire",
      description:
        "Publie une réponse publique à un commentaire, au nom du compte. Seulement après que la personne a validé le texte exact de cette réponse.",
      inputSchema: { accountId: z.string(), commentId: z.string(), message: z.string().min(1).max(2200) },
      annotations: { openWorldHint: true },
    },
    wrap(async ({ accountId, commentId, message }: { accountId: string; commentId: string; message: string }) => ({
      replyId: await service.reply(accountId, commentId, message),
    })),
  );

  return server;
}
