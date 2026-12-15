#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { loadConfig } from "./config.js";
import { Service } from "./service.js";
import { buildServer } from "./tools.js";

const service = new Service(loadConfig());
const server = buildServer(service);
await server.connect(new StdioServerTransport());

// Arrêt propre : on laisse finir les envois en cours.
for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, async () => {
    console.error("social-publisher : arrêt, fin des envois en cours...");
    await service.waitIdle();
    service.callbacks.close();
    process.exit(0);
  });
}
