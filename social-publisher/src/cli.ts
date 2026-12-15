#!/usr/bin/env node
/**
 * Petite ligne de commande pour se passer de Claude :
 *   npm run cli -- connect meta|youtube
 *   npm run cli -- accounts
 *   npm run cli -- posts
 */
import { loadConfig } from "./config.js";
import { Service } from "./service.js";

const [cmd, arg] = process.argv.slice(2);
const service = new Service(loadConfig());

async function main(): Promise<void> {
  switch (cmd) {
    case "connect": {
      if (arg !== "meta" && arg !== "youtube") throw new Error("Usage : connect meta|youtube");
      const { url } = await service.connect(arg);
      console.log(`Ouvre ce lien dans ton navigateur (expire dans 10 min) :\n\n${url}\n`);
      console.log("En attente de la connexion...");
      // On attend le retour du navigateur.
      for (;;) {
        await new Promise((r) => setTimeout(r, 1000));
        const last = [...service.callbacks.results.values()].pop();
        if (last && last.state !== "pending") {
          console.log(last.state === "done" ? `OK. ${last.message}` : `Échec : ${last.message}`);
          process.exit(last.state === "done" ? 0 : 1);
        }
      }
    }
    case "accounts":
      console.table(service.accountsView());
      return;
    case "posts":
      console.log(JSON.stringify(service.listPosts(20), null, 2));
      return;
    default:
      console.log("Commandes : connect meta | connect youtube | accounts | posts");
  }
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
