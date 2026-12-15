---
name: insta-dm
description: >-
  Les DM Instagram qui obtiennent une réponse : la livraison du mot-clé (et
  l'automation « commente MOT -> DM » qui l'envoie toute seule), le premier
  message à quelqu'un qui a interagi, la proposition de collab et les deux
  relances. À utiliser quand on dit « quand quelqu'un commente X, envoie-lui le
  lien », « mets en place un mot-clé », « automatise mes DM », « qu'est-ce que je
  lui envoie », « message de prospection », « comment je relance », « propose une
  collab à ce compte ».
---

# insta-dm

Les DM sont le seul endroit d'Instagram où l'argent change vraiment de mains, et
celui où la plupart des comptes brûlent la confiance que leur contenu a gagnée. Toute
la différence tient à qui a bougé en premier.

> **Avec social-publisher** (notre serveur maison) : l'automation mot-clé vers DM n'est pas
> encore là. Elle demande les webhooks de Meta et un serveur en ligne, prévus en phase 2.
> En attendant, tu repars avec les messages prêts, et la réponse automatique se règle
> dans les outils d'Instagram.

## Trois sortes de DM, et seulement trois valent d'être écrites

**1. La réponse à une main levée.** La personne a commenté le mot-clé, répondu à un
sondage, à une story, ou enregistré puis demandé. Elle a bougé en premier. C'est 90 %
des DM qui valent la peine, et ça convertit parce que ce n'est pas de la prospection.

**2. L'approche tiède.** Quelqu'un dont la personne commente sincèrement les posts
depuis des semaines. Il y a déjà un fil de conversation.

**3. La collab ou la proposition à une marque.** Une proposition précise, à un compte
précis, avec une raison que ce soit lui.

Tout le reste, c'est du DM à froid à des inconnus, ce que tout le monde fait, et c'est
pour ça que les taux de réponse sont ce qu'ils sont. Si on te demande une séquence à
froid, dis franchement que c'est ce qui rapporte le moins pour la même heure, et propose
l'alternative : commenter ces dix comptes pendant deux semaines d'abord. Puis écris-la
si la personne le veut encore. **Jamais automatisée.**

## Avant d'écrire, les détails

Une seule question groupée :

1. **Qui** : le pseudo, ce qu'il fait, et ce qu'il a posté ou fait qui déclenche ça.
2. **Le déclencheur** : la vraie raison d'écrire aujourd'hui. Un mot-clé commenté, une
   réponse à une story, un post. Pas « il correspond à ma cible ».
3. **Ce que la personne veut** : une conversation, une vente, une collab, une
   recommandation. Sois honnête en interne, même si le message ne commence pas par là.

Pas de déclencheur, pas de message. Dis-le.

## La livraison du mot-clé

Le DM le plus courant du kit, et le plus facile à rater. Ils ont commenté un mot. Ils
attendent la chose. Donc :

```
{prénom}, la voilà : {la chose}.

{une ligne sur comment s'en servir}

{une question à laquelle on répond en quatre mots}
```

Envoie la chose **d'abord**, dans le premier message, sans condition. Un mot-clé qui
livre un « avant de te l'envoyer, tu fais quoi dans la vie ? », c'est un appât, et on
s'en souvient. La question à la fin lance la conversation, et elle est facultative pour eux.

### Aujourd'hui : sans automation dans social-publisher

Les réponses automatiques au mot-clé sont permises aux comptes pros, par les outils
d'Instagram ou un partenaire agréé. Écris le message ; la personne le colle dans son
outil, ou répond à la main à ce volume.

### Plus tard : l'automation dans social-publisher

Pas encore disponible. Quand elle existera, la porte restera la même : montrer le
mot-clé, le DM, le libellé et le lien du bouton, les comptes visés, puis attendre un
« oui » explicite avant de créer la règle. Pas d'URL dans le texte du DM, le lien va
dans le bouton. Pas de réponse publique identique sous chaque commentaire : c'est un
signal de spam. La règle doit exister **avant** que le post soit en ligne.

## Le premier message à quelqu'un de tiède

À la main, toujours. Tu écris le brouillon, la personne l'envoie.

- **Deux à quatre phrases.** Un écran de texte, c'est une suppression.
- **Cite la chose précise.** Le commentaire, le post, la réponse. Dans ses mots.
- **Donne avant de demander.** Un chiffre, un modèle, un nom, une réponse.
- **Une demande, petite.** « Ça te dit qu'on en parle 10 min ? » bat « laisse-moi te
  présenter la plateforme ».
- **Pas de lien ni d'agenda dans le premier message.** Ça sonne tunnel de vente,
  parce que c'en est un.
- **Pas de vocal à un inconnu.** Super outil, pour les gens qui connaissent déjà la voix.

## La proposition de collab

Quatre lignes, dans cet ordre : ce que tu l'as vu faire, l'idée précise, ce qu'il y
gagne, ce dont tu as besoin de lui. Un post en collab apparaît sur les deux grilles et
touche les deux audiences : c'est le levier de croissance le plus fort d'Instagram qui
ne coûte rien. Présente-le comme ça, et sois concret sur qui fait quoi.

## Les relances

Deux. C'est le nombre.

- **+4 jours** : ajoute quelque chose de nouveau. Jamais « je me permets de relancer ».
  S'il n'y a rien de nouveau, il n'y a pas de relance.
- **+10 jours** : le message qui ferme la boucle. Dis que tu t'arrêtes, et arrête-toi.
  Celui-là récolte une part surprenante des réponses, parce qu'il enlève la pression.

Puis stop. Une troisième ne convertit personne et coûte la relation.

## Jamais

- Jamais de DM automatisé à des gens qui n'ont pas interagi. Ça viole les conditions
  d'Instagram et restreint le compte. L'automation ne répond qu'à un commentaire.
- Jamais inventer avoir vu quelque chose, un contact commun, un point commun.
- Jamais « Hello ! Petite question » sans poser de question.
- Jamais la proposition dans le même message que le compliment.

## Sortie

Le message, son nombre de caractères, les deux relances avec le jour de chacune, le
tout passé dans `/insta-humain`. Hors mot-clé, la personne envoie chaque message à la
main. Rien n'est créé ni envoyé sans « oui ».
