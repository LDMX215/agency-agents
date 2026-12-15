import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { resetFetch } from "../src/http.js";
import { CallbackServer } from "../src/oauth.js";
import { buildServer } from "../src/tools.js";
import { fastService, json, mockNetwork, seedAccounts, type Call } from "./helpers.js";

afterEach(() => resetFetch());

test("le serveur local reçoit le code de connexion, refuse un état inconnu", async () => {
  const port = 20000 + Math.floor(Math.random() * 20000);
  const cb = new CallbackServer(port);
  let got = "";
  await cb.expect("st1", "meta", async (code) => {
    got = code;
    return "Connecté : Page « Test »";
  });
  const bad = await fetch(`http://127.0.0.1:${port}/callback?state=autre&code=x`);
  assert.equal(bad.status, 400);
  const good = await fetch(`http://127.0.0.1:${port}/callback?state=st1&code=abc`);
  assert.equal(good.status, 200);
  assert.match(await good.text(), /Page « Test »/);
  assert.equal(got, "abc");
  assert.equal(cb.results.get("st1")!.state, "done");
  cb.close();
});

test("Meta : code -> jeton longue durée -> Pages et Instagram enregistrés", async () => {
  const s = fastService();
  const calls = mockNetwork([
    (c: Call) => (c.url.includes("/oauth/access_token") && c.url.includes("code=") ? json({ access_token: "SHORT" }) : undefined),
    (c: Call) => (c.url.includes("fb_exchange_token=SHORT") ? json({ access_token: "LONG", expires_in: 5183944 }) : undefined),
    (c: Call) =>
      c.url.includes("/me/accounts")
        ? json({
            data: [
              { id: "p1", name: "Ma Page", access_token: "PT1", instagram_business_account: { id: "ig9", username: "moninsta" } },
              { id: "p2", name: "Page sans Insta", access_token: "PT2" },
            ],
          })
        : undefined,
  ]);
  const msg = await s.meta.completeConnect("CODE", "http://localhost:8765/callback");
  assert.match(msg, /Instagram @moninsta/);
  const ids = s.store.listAccounts().map((a) => a.id).sort();
  assert.deepEqual(ids, ["facebook:p1", "facebook:p2", "instagram:ig9"]);
  assert.equal((s.store.getAccount("instagram:ig9")!.auth as any).pageAccessToken, "PT1");
  assert.ok(calls[2].url.includes("access_token=LONG"));
});

test("Meta : le lien de connexion demande les bonnes permissions", () => {
  const s = fastService();
  const u = new URL(s.meta.authUrl("http://localhost:8765/callback", "st"));
  assert.equal(u.hostname, "www.facebook.com");
  assert.match(u.pathname, /v27\.0\/dialog\/oauth/);
  for (const scope of ["instagram_content_publish", "pages_manage_posts", "instagram_manage_comments"]) {
    assert.ok(u.searchParams.get("scope")!.includes(scope), scope);
  }
});

test("YouTube : le jeton expiré est rafraîchi et sauvegardé", async () => {
  const s = fastService();
  seedAccounts(s);
  const acc = s.store.getAccount("youtube:ch1")!;
  (acc.auth as any).expiresAt = Date.now() - 1;
  mockNetwork([(c: Call) => (c.url === "https://oauth2.googleapis.com/token" ? json({ access_token: "NEW", expires_in: 3600 }) : undefined)]);
  assert.equal(await s.youtube.token(acc), "NEW");
  assert.equal((s.store.getAccount("youtube:ch1")!.auth as any).accessToken, "NEW");
});

test("MCP : les outils sont exposés et une erreur revient proprement", async () => {
  const s = fastService();
  seedAccounts(s);
  const server = buildServer(s);
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  const client = new Client({ name: "test", version: "0" });
  await client.connect(b);

  const { tools } = await client.listTools();
  const names = tools.map((t) => t.name).sort();
  assert.deepEqual(names, [
    "connect_account",
    "create_post",
    "delete_draft",
    "disconnect_account",
    "get_comments",
    "get_post",
    "get_post_analytics",
    "list_accounts",
    "list_posts",
    "list_recent_media",
    "publish_post",
    "reply_to_comment",
    "update_post",
  ]);

  const accounts: any = await client.callTool({ name: "list_accounts", arguments: {} });
  assert.match(accounts.content[0].text, /instagram:ig1/);
  assert.doesNotMatch(accounts.content[0].text, /PAGE_TOKEN/, "les jetons ne sortent jamais vers Claude");

  const bad: any = await client.callTool({
    name: "create_post",
    arguments: { text: "x", mediaPath: "/nope.mp4", destinations: [{ accountId: "tiktok:1" }] },
  });
  assert.equal(bad.isError, true);
  assert.match(bad.content[0].text, /Compte inconnu/);
  await client.close();
});
