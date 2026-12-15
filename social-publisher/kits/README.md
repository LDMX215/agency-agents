# Les kits

Deux kits open source d'Antoine Blanco (licence MIT), repris et branchés sur
social-publisher à la place de PlugKit.

## insta-kit (copié ici, modifié)

`kits/insta-kit/` : sept commandes Claude en français pour Instagram (`/insta-viral`,
`/insta-reel`, `/insta-publier`, `/insta-dm`, `/insta-reponses`, `/insta-stats`,
`/insta-humain`). Les scripts Python sont ceux d'origine. Les `SKILL.md` appellent
désormais nos outils (`list_accounts`, `create_post`, `publish_post`, `get_comments`...).

Installer les commandes dans Claude Code, pour tous tes projets :

```bash
mkdir -p ~/.claude/skills
cp -R kits/insta-kit/skills/* ~/.claude/skills/
mkdir -p ~/.claude/insta-kit && cp kits/insta-kit/modeles/voix.md ~/.claude/insta-kit/
```

Tests du kit : `python3 kits/insta-kit/tests/run.py`. Ils vérifient aussi que les
skills ne citent que des outils qui existent dans notre serveur.

Ce qui n'existe pas encore chez nous (les skills le disent) : l'automation
« commente MOT -> DM », le masquage de commentaires, TikTok.

## reel-kit (récupéré à la demande)

reel-kit monte un reel « face caméra » dans Claude Code (HyperFrames, sous-titres,
B-roll). Il pèse 15 Mo (polices, modules d'animation) : il n'est pas copié ici. Le
script le récupère à une version figée et remplace sa porte 7 (publication) par
social-publisher :

```bash
./kits/reel-kit/install.sh            # dans ~/reel-kit
cd ~/reel-kit && ./setup.sh
```

Le reel rendu (`renders/<slug>.mp4`) se publie ensuite avec `/insta-publier` ou
directement à la porte 7.

## Licences

- insta-kit : MIT, Antoine Blanco (notice dans `kits/insta-kit/LICENSE`), lui-même
  adapté d'instagram-agent-skill de Jake Schincariol (MIT).
- reel-kit : MIT, Antoine Blanco ; HyperFrames (Apache-2.0) et le kit de Nate Herk
  (MIT), voir son `THIRD_PARTY_NOTICES.md` une fois récupéré.

Rien ici n'est approuvé par leurs auteurs.
