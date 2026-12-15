import type { Destination, Media } from "./store.js";
import type { VideoInfo } from "./media.js";

export interface Check {
  errors: string[];
  warnings: string[];
}

const MB = 1024 * 1024;

export function countHashtags(text: string): number {
  return (text.match(/(^|\s)#[\p{L}\p{N}_]+/gu) ?? []).length;
}

export function countMentions(text: string): number {
  return (text.match(/(^|\s)@[\w.]+/g) ?? []).length;
}

export function checkMedia(media: Media, localError?: string): Check {
  const c: Check = { errors: [], warnings: [] };
  if (!media.path && !media.url) c.errors.push("Il faut une vidéo : mediaPath (fichier sur cette machine) ou mediaUrl (lien direct public).");
  if (media.path && media.url) c.errors.push("Donne soit mediaPath, soit mediaUrl, pas les deux.");
  if (media.url && !/^https:\/\//i.test(media.url)) c.errors.push("mediaUrl doit commencer par https:// et pointer directement vers le fichier vidéo.");
  if (localError) c.errors.push(localError);
  return c;
}

export function checkDestination(d: Destination, text: string, info: VideoInfo | undefined, now = new Date()): Check {
  const c: Check = { errors: [], warnings: [] };
  const body = d.text ?? text;
  const when = d.scheduledFor ? new Date(d.scheduledFor) : undefined;
  if (d.scheduledFor) {
    if (Number.isNaN(when!.getTime()) || !/([zZ]|[+-]\d\d:?\d\d)$/.test(d.scheduledFor)) {
      c.errors.push("scheduledFor doit être une date ISO 8601 avec fuseau, par exemple 2026-12-20T18:30:00+01:00.");
    } else if (when!.getTime() <= now.getTime()) {
      c.errors.push("scheduledFor est dans le passé.");
    }
  }

  switch (d.platform) {
    case "instagram": {
      if (body.length > 2200) c.errors.push(`Légende trop longue : ${body.length} caractères (max 2200).`);
      if (countHashtags(body) > 30) c.errors.push(`Trop de hashtags : ${countHashtags(body)} (max 30).`);
      if (countMentions(body) > 20) c.errors.push(`Trop de mentions @ : ${countMentions(body)} (max 20).`);
      if (d.scheduledFor) c.errors.push("Instagram ne permet pas la programmation par l'API : publie maintenant, ou programme-le dans l'app Instagram.");
      if (info?.sizeBytes && info.sizeBytes > 300 * MB) c.warnings.push("Vidéo de plus de 300 Mo : Instagram risque de la refuser, pense à la compresser.");
      if (info?.durationSec !== undefined) {
        if (info.durationSec < 3) c.errors.push("Reel trop court (minimum 3 secondes).");
        if (info.durationSec > 15 * 60) c.errors.push("Reel trop long (maximum 15 minutes).");
      }
      verticalWarning(c, info);
      break;
    }
    case "facebook": {
      if (body.length > 63206) c.errors.push("Texte trop long pour Facebook.");
      if (info?.durationSec !== undefined && (info.durationSec < 3 || info.durationSec > 90)) {
        c.errors.push(`Un Reel Facebook doit durer entre 3 et 90 secondes (ici ${Math.round(info.durationSec)} s).`);
      }
      if (info?.width && info?.height && (info.width < 540 || info.height < 960)) {
        c.errors.push(`Résolution trop faible pour un Reel Facebook (${info.width}x${info.height}, minimum 540x960).`);
      }
      if (when && !Number.isNaN(when.getTime())) {
        const delta = when.getTime() - now.getTime();
        if (delta < 10 * 60 * 1000) c.errors.push("Facebook exige une programmation au moins 10 minutes dans le futur.");
        if (delta > 29 * 24 * 3600 * 1000) c.errors.push("Facebook n'accepte pas une programmation au-delà de 29 jours.");
      }
      verticalWarning(c, info);
      break;
    }
    case "youtube": {
      if (!d.title) c.errors.push("YouTube exige un titre (title).");
      else {
        if (d.title.length > 100) c.errors.push(`Titre trop long : ${d.title.length} caractères (max 100).`);
        if (/[<>]/.test(d.title)) c.errors.push("Le titre YouTube ne peut pas contenir < ou >.");
      }
      if (/[<>]/.test(body)) c.errors.push("La description YouTube ne peut pas contenir < ou >.");
      if (Buffer.byteLength(body, "utf8") > 5000) c.errors.push("Description trop longue (max 5000 octets).");
      if (d.tags && d.tags.join(",").length > 500) c.errors.push("Tags trop longs (500 caractères au total).");
      if (!d.privacy) c.errors.push("Choisis la visibilité YouTube (public, unlisted ou private) : demande-la à la personne, ne la devine pas.");
      if (d.scheduledFor && d.privacy !== "public") {
        c.errors.push("Une vidéo YouTube programmée devient publique à l'heure dite : mets privacy à public (elle reste privée jusque-là).");
      }
      if (info?.durationSec !== undefined && info.durationSec <= 180 && info.width && info.height && info.height >= info.width) {
        c.warnings.push("Vidéo verticale de 3 minutes ou moins : YouTube la classera en Short.");
      }
      break;
    }
  }
  return c;
}

function verticalWarning(c: Check, info?: VideoInfo): void {
  if (info?.width && info?.height) {
    const ratio = info.width / info.height;
    if (Math.abs(ratio - 9 / 16) > 0.02) c.warnings.push(`Format ${info.width}x${info.height} : le format conseillé est 9:16 (1080x1920).`);
  }
}
