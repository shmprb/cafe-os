// A second process shares the build and data, with its own origin and cookies.
import { spawn } from "node:child_process";
const port = Number(process.env.FOUNDER_PORT ?? 3341);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error("Invalid founder port");
const origin = "http://founder.localhost:" + port;
console.log("Founder website " + origin);
const server = spawn(process.execPath, [
  "node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port),
], { stdio: "inherit", env: { ...process.env, CAFE_SITE: "founder", CAFE_ORIGIN: origin } });
server.on("exit", code => { process.exitCode = code ?? 1; });
