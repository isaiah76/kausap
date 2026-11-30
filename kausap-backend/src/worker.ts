import "dotenv/config";
import { validateAiConfig } from "./lib/aiConfig.js";
import { metaWorker } from "./workers/metaWorker.js";

validateAiConfig();
console.log("Kausap BullMQ worker running");

async function shutdown(signal: string) {
  console.log(`[Worker] Received ${signal}, shutting down...`);
  await metaWorker.close();
  process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
