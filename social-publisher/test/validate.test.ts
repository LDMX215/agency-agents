import assert from "node:assert/strict";
import { test } from "node:test";
import { parseDotEnv } from "../src/config.js";
import type { Destination } from "../src/store.js";
import { checkDestination, checkMedia, countHashtags } from "../src/validate.js";

const base = (p: Partial<Destination>): Destination => ({
  id: "d",
  accountId: "x",
  platform: "instagram",
  status: "draft",
  updatedAt: "",
  ...p,
});
const NOW = new Date("2026-12-15T12:00:00Z");

test("compte les hashtags, accents compris", () => {
  assert.equal(countHashtags("Super #défi et #été2026 mais pas un#faux"), 2);
});

test("Instagram : légende trop longue, trop de hashtags, pas de programmation", () => {
  const tags = Array.from({ length: 31 }, (_, i) => `#t${i}`).join(" ");
  const c = checkDestination(base({ scheduledFor: "2026-12-20T10:00:00+01:00" }), "a".repeat(2201) + " " + tags, undefined, NOW);
  assert.equal(c.errors.length, 3);
});

test("YouTube : titre et visibilité obligatoires", () => {
  const c = checkDestination(base({ platform: "youtube" }), "desc", undefined, NOW);
  assert.ok(c.errors.some((e) => e.includes("titre")));
  assert.ok(c.errors.some((e) => e.includes("visibilité")));
});

test("YouTube : une vidéo programmée doit être publique à l'heure dite", () => {
  const c = checkDestination(
    base({ platform: "youtube", title: "T", privacy: "private", scheduledFor: "2026-12-20T10:00:00+01:00" }),
    "desc",
    undefined,
    NOW,
  );
  assert.ok(c.errors.some((e) => e.includes("publique")));
  const ok = checkDestination(base({ platform: "youtube", title: "T", privacy: "public", scheduledFor: "2026-12-20T10:00:00+01:00" }), "d", undefined, NOW);
  assert.deepEqual(ok.errors, []);
});

test("Facebook : 3 à 90 secondes, programmation entre 10 min et 29 jours", () => {
  const long = checkDestination(base({ platform: "facebook" }), "t", { sizeBytes: 1, durationSec: 120, contentType: "video/mp4" }, NOW);
  assert.ok(long.errors[0].includes("90"));
  const soon = checkDestination(base({ platform: "facebook", scheduledFor: "2026-12-15T12:05:00Z" }), "t", undefined, NOW);
  assert.ok(soon.errors[0].includes("10 minutes"));
  const noTz = checkDestination(base({ platform: "facebook", scheduledFor: "2026-12-20T10:00:00" }), "t", undefined, NOW);
  assert.ok(noTz.errors[0].includes("fuseau"));
});

test("Média : il faut un fichier ou une URL https", () => {
  assert.equal(checkMedia({}).errors.length, 1);
  assert.equal(checkMedia({ url: "http://x/v.mp4" }).errors.length, 1);
  assert.equal(checkMedia({ url: "https://x/v.mp4" }).errors.length, 0);
});

test("lecture du .env", () => {
  assert.deepEqual(parseDotEnv("# c\nA=1\nB = \"deux\"\n\nC='3'"), { A: "1", B: "deux", C: "3" });
});
