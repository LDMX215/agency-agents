# social-publisher

Notre outil maison pour que Claude publie tes vidéos sur **Instagram (Reels)**, tes
**Pages Facebook (Reels)** et **YouTube**, par les **API officielles** des plateformes.
C'est un serveur MCP : Claude Code (ou Claude Desktop) s'y branche et gagne 13 outils.

```
Claude ──MCP──► social-publisher (sur ta machine) ──API officielles──► Instagram / Facebook / YouTube
                     │
                     └─ ~/.social-publisher/  (tes accès et tes brouillons, jamais dans git)
```

**Règle d'or : rien n'est publié sans ton « oui ».** Claude crée d'abord un brouillon
vérifié réseau par réseau, te le montre, et ne publie qu'avec la révision exacte que tu as
validée. Si le brouillon change, la publication est refusée.

Pas de robot qui clique dans un navigateur, pas de mot de passe stocké : tu te connectes
toi-même sur la page officielle de Meta ou de Google, et l'outil garde seulement les
jetons d'accès, sur ta machine.

## Ce qui marche aujourd'hui

| outil | ce qu'il fait |
| --- | --- |
| `list_accounts` | les comptes connectés et leur `accountId` |
| `connect_account` | donne le lien de connexion officiel (`meta` ou `youtube`) |
| `disconnect_account` | oublie un compte sur cette machine |
| `create_post` | crée un brouillon et le vérifie pour chaque réseau (rien n'est envoyé) |
| `update_post` | modifie un brouillon (nouvelle révision) |
| `get_post` / `list_posts` | statut par réseau : brouillon, en cours, programmé, publié, échec |
| `delete_draft` | supprime un brouillon jamais envoyé |
| `publish_post` | publie, **seulement après ton oui**, avec la révision approuvée |
| `list_recent_media` | tes dernières vidéos et leurs chiffres |
| `get_post_analytics` | les stats d'une vidéo (vues, portée, partages, enregistrements...) |
| `get_comments` | les commentaires d'une vidéo |
| `reply_to_comment` | répond à un commentaire, après validation du texte |

Ce que l'outil vérifie avant d'envoyer : longueur de la légende Instagram (2200),
nombre de hashtags (30) et de mentions (20), durée d'un Reel Facebook (3 à 90 s) et sa
résolution, titre et visibilité YouTube, dates de programmation, format 9:16.

**Pas encore (phase 2)** : TikTok, l'automation « commente MOT -> DM », le masquage de
commentaires, une version hébergée en ligne (pour l'utiliser depuis Claude sur le web).

## 1. Installer

Il faut **Node.js 20 ou plus** (et `ffmpeg`, facultatif, pour vérifier durée et format).

```bash
cd social-publisher
npm install
npm run build
npm test          # 18 tests, sans réseau
mkdir -p ~/.social-publisher && cp .env.example ~/.social-publisher/.env
```

## 2. Créer l'application Meta (Instagram + Facebook)

Une fois pour toutes, environ 15 minutes.

**Avant tout** : ton compte Instagram doit être **professionnel** (Créateur ou Business) et
**relié à une Page Facebook** (dans les paramètres de la Page : « Compte Instagram lié »).
C'est par la Page que l'API trouve ton Instagram.

1. Va sur [developers.facebook.com](https://developers.facebook.com/apps) > **Créer une app**.
2. Cas d'usage : **« Gérer tout sur votre Page »**, puis ajoute aussi **« Gérer les messages
   et le contenu sur Instagram »** (API Instagram avec Facebook Login). Type : Business.
   Meta renomme parfois ces menus : l'important est d'avoir Facebook Login et l'API Instagram.
3. Dans **Facebook Login for Business > Paramètres**, ajoute l'URI de redirection :
   `http://localhost:8765/callback`
4. Dans **Paramètres de l'app > Général**, copie l'**ID de l'app** et la **clé secrète** dans
   `~/.social-publisher/.env` (`META_APP_ID`, `META_APP_SECRET`).
5. Les permissions demandées par l'outil : `pages_show_list`, `pages_read_engagement`,
   `pages_manage_posts`, `pages_manage_engagement`, `business_management`,
   `instagram_basic`, `instagram_content_publish`, `instagram_manage_comments`,
   `instagram_manage_insights`.

**Mode développement** : tant que l'app est en développement, elle marche pour les comptes
qui ont un rôle dans l'app (toi, et les testeurs que tu ajoutes). Pour **tes propres
comptes, pas besoin de l'examen de Meta** (App Review). Il ne devient nécessaire que si
l'outil doit servir à des comptes de clients.

Limites Meta : 100 publications Instagram par l'API sur 24 h glissantes, 30 Reels Facebook
sur 24 h. Le jeton utilisateur dure environ 60 jours ; les jetons de Page qui en découlent
n'expirent pas, mais **reconnecte Meta tous les deux mois** par sécurité (`list_accounts`
affiche la date).

## 3. Créer le projet Google (YouTube)

1. [console.cloud.google.com](https://console.cloud.google.com) > nouveau projet.
2. **API et services > Bibliothèque** : active **YouTube Data API v3**.
3. **Écran de consentement OAuth** : type « Externe », ajoute ton adresse en utilisateur test.
4. **Identifiants > Créer > ID client OAuth > Application de bureau**. Copie l'ID et le secret
   dans `~/.social-publisher/.env` (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`).

Trois points à connaître :

- **Vidéos privées tant que le projet n'est pas audité.** Google verrouille en *privé* les
  vidéos envoyées par un projet API non vérifié. Pour publier en public directement, demande
  l'audit « YouTube API Services » (formulaire gratuit, quelques jours à quelques semaines).
  En attendant, l'envoi marche et tu passes la vidéo en public dans YouTube Studio.
- **Reconnexion chaque semaine en mode « Test ».** Un projet en mode Test voit ses jetons
  expirer au bout de 7 jours. Passe l'écran de consentement « En production » (pour un usage
  perso, l'écran d'avertissement « app non vérifiée » suffit).
- **Quota** : 10 000 unités par jour au départ, et un envoi de vidéo en consomme beaucoup.
  Compte quelques envois par jour ; une hausse se demande à Google.

## 4. Brancher sur Claude

**Claude Code** (sur ta machine) :

```bash
claude mcp add social-publisher -- node /chemin/vers/social-publisher/dist/src/index.js
```

**Claude Desktop** : dans `claude_desktop_config.json`, ajoute :

```json
{
  "mcpServers": {
    "social-publisher": {
      "command": "node",
      "args": ["/chemin/vers/social-publisher/dist/src/index.js"]
    }
  }
}
```

Le serveur tourne **sur ta machine** : la connexion se fait dans ton navigateur, sur
`localhost`. Il ne marche donc pas depuis une session Claude dans le cloud (c'est la
version hébergée de la phase 2).

## 5. Connecter tes comptes

Dis simplement à Claude : « connecte mon compte Meta », puis « connecte ma chaîne YouTube ».
Il te donne un lien ; tu te connectes sur la page officielle et tu coches ta Page et ton
Instagram. Ensuite « montre mes comptes ».

Sans Claude, en ligne de commande :

```bash
npm run cli -- connect meta
npm run cli -- connect youtube
npm run cli -- accounts
```

## 6. Publier

Exemple de conversation :

> Publie `~/videos/devis/renders/devis.mp4` sur mon Instagram et ma Page, et sur YouTube
> en non répertorié avec le titre « Devis : de 5 heures à 20 minutes ». Légende : ...

Claude appelle `create_post`, te montre le brouillon (un tableau par réseau, avec les
erreurs éventuelles), et attend ton « oui ». Puis `publish_post`, et `get_post` pour te
donner les liens. L'envoi tourne en arrière-plan : Instagram met souvent une à deux
minutes à traiter la vidéo.

Programmation : Facebook (de 10 minutes à 29 jours) et YouTube (la vidéo reste privée puis
passe publique à l'heure dite) acceptent `scheduledFor`. Instagram ne se programme pas par
l'API : il part au « oui ».

Avec les commandes en français d'insta-kit (`/insta-publier`, `/insta-reponses`,
`/insta-stats`...), voir [`kits/README.md`](kits/README.md).

## Où sont tes données

`~/.social-publisher/data.json` (lisible par toi seul, droits 600) : comptes, jetons
d'accès, brouillons. Les jetons ne sont jamais renvoyés à Claude. Pour tout couper :
`disconnect_account`, ou retire l'accès de l'app dans les paramètres Facebook / Google.

## Développement

```
src/
  index.ts           serveur MCP (stdio)
  tools.ts           les 13 outils et leurs descriptions
  service.ts         brouillons, vérification, publication en arrière-plan
  platforms/meta.ts  Instagram Reels (envoi resumable) et Reels de Page Facebook
  platforms/youtube.ts  envoi resumable YouTube avec reprise après coupure
  validate.ts        règles de chaque réseau
  oauth.ts           petit serveur local qui reçoit le retour de connexion
  store.ts           stockage local
  cli.ts             ligne de commande
test/                tests (réseau simulé)
kits/                insta-kit (modifié) et l'installeur de reel-kit
```

`npm test` compile et lance les tests. Ils simulent les réponses des API : un vrai essai
demande tes applications Meta et Google (étapes 2 et 3).

## Licence

MIT. Le dossier `kits/insta-kit` garde la licence MIT de ses auteurs (voir son `LICENSE`).
