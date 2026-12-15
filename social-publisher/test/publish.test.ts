import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { resetFetch } from "../src/http.js";
import { VIDEO, fastService, json, mockNetwork, seedAccounts, type Call } from "./helpers.js";

afterEach(() => resetFetch());

const metaRoutes = (igStatus = "FINISHED") => [
  (c: Call) => (c.method === "POST" && c.url.endsWith("/ig1/media") ? json({ id: "c1", uri: "https://rupload.facebook.com/ig-api-upload/v27.0/c1" }) : undefined),
  (c: Call) => (c.url.startsWith("https://rupload.facebook.com/ig-api-upload/") ? json({ success: true }) : undefined),
  (c: Call) => (c.url.includes("/c1?") ? json({ status_code: igStatus, status: igStatus === "ERROR" ? "Format vidéo invalide" : undefined }) : undefined),
  (c: Call) => (c.url.endsWith("/ig1/media_publish") ? json({ id: "m1" }) : undefined),
  (c: Call) => (c.url.includes("/m1?") ? json({ permalink: "https://www.instagram.com/reel/abc/" }) : undefined),
  (c: Call) =>
    c.url.endsWith("/page1/video_reels") && String(c.body).includes("upload_phase=start") ? json({ video_id: "v1", upload_url: "x" }) : undefined,
  (c: Call) => (c.url.startsWith("https://rupload.facebook.com/video-upload/v27.0/v1") ? json({ success: true }) : undefined),
  (c: Call) => (c.url.endsWith("/page1/video_reels") && String(c.body).includes("upload_phase=finish") ? json({ success: true }) : undefined),
];

let ytPuts = 0;
const ytRoutes = [
  (c: Call) =>
    c.url.startsWith("https://www.googleapis.com/upload/youtube/v3/videos")
      ? new Response("", { status: 200, headers: { location: "https://upload.example/session1" } })
      : undefined,
  (c: Call) => {
    if (c.url !== "https://upload.example/session1") return undefined;
    if (c.headers["content-range"]?.startsWith("bytes */")) return new Response("", { status: 308, headers: { range: "bytes=0-99" } });
    ytPuts++;
    if (ytPuts === 1) return new Response("oups", { status: 503 }); // première tentative coupée
    return json({ id: "y1" });
  },
];

function draftInput() {
  return {
    text: "Mon reel #test",
    mediaPath: VIDEO,
    destinations: [
      { accountId: "instagram:ig1" },
      { accountId: "facebook:page1" },
      { accountId: "youtube:ch1", title: "Mon titre", privacy: "unlisted" as const, text: "Description YouTube" },
    ],
  };
}

test("parcours complet : brouillon, refus sans la bonne révision, publication sur les 3 réseaux", async () => {
  ytPuts = 0;
  const s = fastService();
  seedAccounts(s);
  const calls = mockNetwork([...metaRoutes(), ...ytRoutes]);

  const draft = await s.createPost(draftInput());
  assert.equal(draft.ready, true, JSON.stringify(draft, null, 2));
  assert.equal(draft.media.resolution, "540x960");
  assert.equal(calls.length, 0, "créer un brouillon n'appelle aucun réseau");

  await assert.rejects(() => s.publishPost(draft.postId, "mauvaise"), /a changé/);

  const started = await s.publishPost(draft.postId, draft.revision);
  assert.equal(started.started.length, 3);
  await s.waitIdle();

  const after = await s.getPost(draft.postId);
  const by = Object.fromEntries(after.destinations.map((d) => [d.platform, d]));
  assert.equal(by.instagram.status, "published", by.instagram.error);
  assert.equal(by.instagram.url, "https://www.instagram.com/reel/abc/");
  assert.equal(by.facebook.status, "published", by.facebook.error);
  assert.equal(by.youtube.status, "published", by.youtube.error);
  assert.equal(by.youtube.url, "https://www.youtube.com/watch?v=y1");

  // Instagram : envoi du fichier avec les bons en-têtes.
  const up = calls.find((c) => c.url.includes("ig-api-upload"))!;
  assert.equal(up.headers["authorization"], "OAuth PAGE_TOKEN");
  assert.equal(up.headers["offset"], "0");
  assert.ok(Number(up.headers["file_size"]) > 0);

  // YouTube : visibilité choisie, description propre, reprise après coupure à l'octet 100.
  const init = calls.find((c) => c.url.startsWith("https://www.googleapis.com/upload"))!;
  const meta = JSON.parse(String(init.body));
  assert.equal(meta.status.privacyStatus, "unlisted");
  assert.equal(meta.snippet.description, "Description YouTube");
  const resumed = calls.filter((c) => c.url === "https://upload.example/session1" && c.headers["content-range"]?.startsWith("bytes 100-"));
  assert.equal(resumed.length, 1);

  // Republier ne renvoie rien deux fois.
  const again = await s.publishPost(draft.postId, draft.revision);
  assert.equal(again.started.length, 0);
});

test("un échec Instagram n'empêche pas les autres réseaux, et se relance seulement s'il est nommé", async () => {
  ytPuts = 1;
  const s = fastService();
  seedAccounts(s);
  mockNetwork([...metaRoutes("ERROR"), ...ytRoutes]);
  const draft = await s.createPost(draftInput());
  await s.publishPost(draft.postId, draft.revision);
  await s.waitIdle();
  const after = await s.getPost(draft.postId);
  const ig = after.destinations.find((d) => d.platform === "instagram")!;
  assert.equal(ig.status, "failed");
  assert.match(ig.error!, /Format vidéo invalide/);
  assert.equal(after.destinations.find((d) => d.platform === "facebook")!.status, "published");

  const plain = await s.publishPost(draft.postId, draft.revision);
  assert.equal(plain.started.length, 0);
  const retry = await s.publishPost(draft.postId, draft.revision, [ig.destinationId]);
  assert.equal(retry.started.length, 1);
  await s.waitIdle();
});

test("Facebook programmé : video_state SCHEDULED et heure Unix", async () => {
  const s = fastService();
  seedAccounts(s);
  const calls = mockNetwork(metaRoutes());
  const when = new Date(Date.now() + 2 * 24 * 3600 * 1000).toISOString();
  const draft = await s.createPost({ text: "Bientôt", mediaPath: VIDEO, destinations: [{ accountId: "facebook:page1", scheduledFor: when }] });
  assert.equal(draft.ready, true, JSON.stringify(draft.destinations));
  await s.publishPost(draft.postId, draft.revision);
  await s.waitIdle();
  const finish = calls.find((c) => String(c.body).includes("upload_phase=finish"))!;
  const body = new URLSearchParams(String(finish.body));
  assert.equal(body.get("video_state"), "SCHEDULED");
  assert.equal(body.get("scheduled_publish_time"), String(Math.floor(new Date(when).getTime() / 1000)));
  assert.equal((await s.getPost(draft.postId)).destinations[0].status, "scheduled");
});

test("un brouillon avec erreurs n'envoie rien vers le réseau fautif", async () => {
  const s = fastService();
  seedAccounts(s);
  const calls = mockNetwork([]);
  const draft = await s.createPost({ text: "x", mediaPath: VIDEO, destinations: [{ accountId: "youtube:ch1" }] });
  assert.equal(draft.ready, false);
  const r = await s.publishPost(draft.postId, draft.revision);
  assert.equal(r.started.length, 0);
  assert.equal(calls.length, 0);
});

test("compte inconnu et doublon refusés", async () => {
  const s = fastService();
  seedAccounts(s);
  await assert.rejects(() => s.createPost({ text: "x", mediaPath: VIDEO, destinations: [{ accountId: "tiktok:1" }] }), /Compte inconnu/);
  await assert.rejects(
    () => s.createPost({ text: "x", mediaPath: VIDEO, destinations: [{ accountId: "instagram:ig1" }, { accountId: "instagram:ig1" }] }),
    /double/,
  );
});

test("modifier un brouillon change sa révision", async () => {
  const s = fastService();
  seedAccounts(s);
  const d1 = await s.createPost({ text: "v1", mediaPath: VIDEO, destinations: [{ accountId: "instagram:ig1" }] });
  const d2 = await s.updatePost(d1.postId, { text: "v2" });
  assert.notEqual(d1.revision, d2.revision);
  await assert.rejects(() => s.publishPost(d1.postId, d1.revision), /a changé/);
});
