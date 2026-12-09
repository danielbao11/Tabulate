// Keep the browser origin stable so an unsaved draft survives a normal relaunch.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createHash } from "node:crypto";
import { createApp } from "./server/index.js";
import { fileStore, mongoStore } from "./server/store.js";

const store = process.env.MONGODB_URI
  ? await mongoStore(process.env.MONGODB_URI)
  : fileStore(process.env.TABULATE_DATA_FILE);
const app = createApp(store);
const folderHash = createHash("sha256")
  .update(import.meta.url)
  .digest()
  .readUInt32BE(0);
const preferredPort = 20000 + (folderHash % 20000);
async function listen(port) {
  const server = app.listen(port, "127.0.0.1");
  await once(server, "listening");
  return server;
}
let server;
try {
  server = await listen(preferredPort);
} catch (error) {
  if (error.code !== "EADDRINUSE") throw error;
  server = await listen(0);
  console.log(
    "The usual port is busy. This window shares the saved book and has a separate browser draft.",
  );
}
const url = "http://127.0.0.1:" + server.address().port;
console.log("Tabulate is open at " + url + ". Keep this window open while using the app.");
console.log("Saved receipts use " + store.kind + " storage. Press Control-C to stop.");
if (process.platform === "darwin") spawn("open", [url], { stdio: "ignore" }).unref();
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () =>
    server.close(async () => {
      await store.close();
    }),
  );
}
