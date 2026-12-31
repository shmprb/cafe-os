import { spawn } from "node:child_process";

const origin = new URL(process.env.CAFE_CUSTOMER_ORIGIN || "http://customer.localhost:3351");
if (origin.protocol !== "http:" || origin.hostname !== "customer.localhost" || Number(origin.port) < 1024) {
  throw Error("Use http://customer.localhost with a local port above 1023.");
}
console.log("Customer website " + origin.origin);
const server = spawn(process.execPath, [
  "node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", origin.port,
], { stdio: "inherit", env: { ...process.env, CAFE_SITE: "customer", CAFE_ORIGIN: origin.origin } });
server.on("exit", code => { process.exitCode = code ?? 1; });
