---
name: insta-publier
description: >-
  Écrit la légende (la ligne qui survit à la coupure « ... plus », le corps, la
  seule demande, les termes de recherche, cinq hashtags au plus), la vérifie,
  puis programme le reel sur tous les réseaux branchés au meilleur créneau, après
  un « oui ». À utiliser quand on dit « écris la légende », « mets une légende »,
  « qu'est-ce que je mets en description », « publie ce reel », « programme-le
  partout », « poste-le sur TikTok et YouTube aussi », ou quand on parle de hashtags.
---

# insta-publier

> **Avec social-publisher** (notre serveur maison) : le reel part sur Instagram, ta Page
> Facebook et ta chaîne YouTube, une légende adaptée à chacun, après ton « oui ».
> Sans lui, tu repars avec la légende prête à coller.

Un outil vit dans ce dossier, et il tourne :

```bash
python3 caption.py legende.txt
python3 caption.py legende.txt --mots-cles "devis freelance,prix client"
python3 caption.py legende.txt --plateforme tiktok
```

Il affiche la légende comme le fil l'affiche : les 125 premiers caractères dans une
boîte, le reste derrière le tap. Lis cette boîte avant tout le reste.

## D'abord : quel est le travail de cette légende

C'est la décision qui ruine les légendes quand on la saute.

**Travail A : la vidéo a déjà accroché.** Un reel porte son hook dans les deux
premières secondes, dit et écrit. La légende n'est pas un deuxième hook, et
concurrencer la vidéo fait perdre les deux. Son travail : la demande, le contexte qui
rend la demande logique, et les mots que les gens cherchent.

**Travail B : la légende est le contenu.** Une photo, une image seule, une couverture
de carrousel. Ici la première ligne est le hook et marche exactement comme un hook de
reel : concrète, courte, coupée sur un suspense plutôt qu'au milieu d'une subordonnée.

Dis lequel tu écris. Pour un reel avec un bon hook, écris A et dis pourquoi.

## La forme

```
Ligne 1     125 caractères visibles. Travail A : la demande, simplement.
            Travail B : le hook. Jamais une salutation, jamais un hashtag,
            jamais un emoji en premier caractère.
Corps       paragraphes courts, une ligne vide entre chacun. Deux à six.
            C'est là que vivent les termes de recherche.
La demande  une seule. Commenter un mot-clé, enregistrer, ou écrire en DM. Une.
Hashtags    cinq au plus, sur leur propre ligne en bas, ou aucun.
```

La limite est de 2 200 caractères et presque rien n'en a besoin. Une légende qui
gagne le tap puis livre 600 caractères bat celle qui en livre 1 800.

## Hashtags, honnêtement

Les hashtags ne sont plus un levier de portée, et la plateforme l'a dit par un
changement de produit : **Instagram a plafonné les hashtags à cinq par post le
18 décembre 2025**, contre trente avant. Adam Mosseri avait déjà dit en février 2025
qu'ils ne servent pas à augmenter la portée : c'est une étiquette.

Donc cinq au plus, précis, comme étiquettes de sujet. `#viral`, `#fyp`, `#pourtoi`,
`#explore` ne décrivent rien. Coupe-les.

## Les termes de recherche comptent plus que les hashtags

La recherche Instagram lit le texte de la légende. L'expression pour laquelle la
personne veut être trouvée va dans la légende comme un humain la taperait, dans une
phrase normale. « Devis freelance » en mots, ligne trois, pas `#devisfreelance` en bas.

Demande deux ou trois de ces termes et passe-les au vérificateur avec `--mots-cles`.

## Une légende par réseau

Écris une version par réseau, pas une partout :

- **Instagram et Facebook** : la version complète. « Commente MOT » n'existe que là,
  parce que l'envoi automatique en DM n'existe que là.
- **TikTok, YouTube Shorts, X, Threads, LinkedIn, Bluesky** : pas de « commente MOT ».
  Remplace par la demande qui marche sur ce réseau (s'abonner, une question, le lien
  là où il est cliquable). Respecte les limites : 280 caractères sur X, 300 sur
  Bluesky, 500 sur Threads.

Vérifie chaque version avec `caption.py --plateforme <réseau>` : il refuse un
« commente MOT » hors Instagram et Facebook et applique la bonne limite.

## Les règles

- **Pas de lien dans une légende Instagram.** Elle n'est pas cliquable. Bio ou DM.
- **Une seule demande.** Deux demandes, c'est comme aucune. `caption.py` les compte.
- **Le mot-clé doit pouvoir se taper.** Un mot, sans espace, sans emoji, et dit aussi
  dans la vidéo. `Commente DEVIS` marche. `Commente « le modèle de devis »`, non.
- **Emoji en ponctuation, pas en décoration.** Le vérificateur signale plus de 4 pour
  100 caractères.

## La boucle

1. Décide A ou B et dis lequel.
2. Rédige, une version par réseau.
3. Passe-les dans `/insta-humain`. Les légendes sont courtes, le ton IA s'y entend plus
   qu'ailleurs.
4. Lance `caption.py` sur chaque version avec les termes de recherche. Corrige chaque
   ÉCHEC. Tranche chaque À VOIR à voix haute plutôt qu'en silence.
5. Affiche les blocs prêts à copier, puis le reçu :

```
LÉGENDE PRÊTE
travail :     A, le reel porte le hook
visible :     118 caractères sur 125 avant la coupure
demande :     une, commenter DEVIS
hashtags :    3
recherche :   « devis freelance » ligne 3
vérification : PRÊTE
```

Sans social-publisher, c'est fini : la personne colle la légende et publie.

## Publier avec social-publisher

1. **Les comptes.** `list_accounts` : quels réseaux sont branchés (Instagram, Pages
   Facebook, chaînes YouTube), avec leur `accountId`. Un réseau manque ?
   `connect_account` donne le lien de connexion officiel ; la personne se connecte
   elle-même dans son navigateur. Jamais de mot de passe ici.
2. **La vidéo.** Le chemin absolu du fichier rendu (`mediaPath`), par exemple le
   `renders/<slug>.mp4` de reel-kit, ou un lien https direct vers le fichier
   (`mediaUrl`). Jamais un lien de partage qui ouvre une page web : l'envoi échouerait.
3. **Le mot-clé, vérifié avant.** Si une légende dit « commente MOT », demande si la
   réponse automatique est déjà en place dans Instagram (voir `/insta-dm`). Sinon
   **on ne publie pas** : les premiers commentaires ne recevraient jamais leur DM.
4. **YouTube** : un titre (100 caractères au plus) et la visibilité (`public`,
   `unlisted` ou `private`), choisie par la personne. Ne la suppose pas.
5. **TikTok, X, LinkedIn** : pas encore branchés. Donne leur légende à coller à la main.
6. **Le créneau.** Instagram ne se programme pas par l'API : il part au « oui ».
   Facebook (de 10 minutes à 29 jours) et YouTube acceptent `scheduledFor`, une date
   ISO avec fuseau. Pour choisir l'heure, `list_recent_media` et `get_post_analytics`
   montrent ce qui a marché ; une case appuyée sur deux posts, c'est du bruit : dis-le
   et prends l'heure habituelle de la personne.
7. **Le brouillon.** Un seul `create_post` : `text` commun, `mediaPath` (ou `mediaUrl`),
   et une destination par compte, avec son propre `text` quand la légende change.
   Corrige chaque erreur renvoyée avec `update_post`, jusqu'à `ready: true`.
8. **La porte.** Un tableau, une ligne par réseau :

```
RÉSEAU      LÉGENDE (début)                          MÉDIA          DATE
instagram   Cinq heures par devis, c'était mon...    reel-devis.mp4 au « oui »
facebook    Cinq heures par devis, c'était mon...    reel-devis.mp4 jeu. 17/10 12:30
youtube     Devis : de 5 heures à 20 minutes         reel-devis.mp4 jeu. 17/10 12:30  (public)

Réponds « oui » pour publier, ou dis-moi ce qu'il faut changer.
```

9. **Au « oui », et seulement là.** `publish_post` avec le `postId` et la `revision`
   du brouillon montré. Si le brouillon a changé depuis, l'appel est refusé :
   remontre-le.
10. **Vérifie et note.** `get_post` une ou deux minutes plus tard : statut et lien par
    réseau. Une destination en échec se relance avec `publish_post` et son
    `destinationId`, une fois l'erreur lue et corrigée. Ajoute les liens à
    `~/.claude/insta-kit/log.md`, sur la ligne du reel.

Rien ne part sans « oui » sur le contenu exact affiché.
