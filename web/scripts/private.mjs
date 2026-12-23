import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { createHmac, randomBytes } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { Client } from "pg";
import ts from "typescript";

const cfg = ts.parseConfigFileTextToJson("config.jsonc", readFileSync("supabase/config.jsonc", "utf8")).config;
if (!/^[a-z0-9][a-z0-9_-]{0,48}$/.test(cfg.project_id)) throw Error("Invalid project id");
const project = cfg.project_id + "-private";
const api = "http://127.0.0.1:" + cfg.api.port;
const ports = { db: cfg.db.port, gateway: cfg.api.port, inbox: cfg.local_smtp.port };
if (!Object.values(ports).every((p) => Number.isInteger(p) && p > 1024 && p < 65536)) throw Error("Invalid ports");
const keyFile = ".env." + project + ".local";
const docker = (...args) => execFileSync("docker", args, { encoding: "utf8", windowsHide: true }).trim();
function settings() {
  const { password, secret } = JSON.parse(readFileSync(keyFile, "utf8"));
  function token(role) {
    const encode = (obj) => Buffer.from(JSON.stringify(obj)).toString("base64url");
    const input = encode({ alg: "HS256", typ: "JWT" }) + "." + encode({ role, iss: "supabase", exp: 2147483647 });
    return input + "." + createHmac("sha256", secret).update(input).digest("base64url");
  }
  return {
    project,
    api,
    mail: "http://127.0.0.1:" + ports.inbox,
    secret,
    admin: token("service_role"),
    publicKey: token("anon"),
    database: { host: "127.0.0.1", port: ports.db, user: "postgres", password },
  };
}
export function compose(...args) {
  const s = settings();
  const templates = ["code", "recovery", "confirmation"].map((name) => ({
    name,
    paths: ["/templates/" + name],
    plugins: [
      {
        name: "request-termination",
        config: {
          status_code: 200,
          content_type: "text/html",
          body: readFileSync("supabase/templates/" + name + ".html", "utf8"),
        },
      },
    ],
  }));
  const routes = {
    _format_version: "2.1",
    plugins: [{ name: "cors" }],
    services: [
      { name: "auth", url: "http://auth:9999/", routes: [{ paths: ["/auth/v1/"] }, ...templates] },
      { name: "rest", url: "http://rest:3000/", routes: [{ paths: ["/rest/v1/"] }] },
    ],
  };
  const uri = (role) => {
    const connection = new URL("postgres://db:5432/postgres");
    connection.username = role;
    connection.password = s.database.password;
    return connection.href;
  };
  const env = {
    ...process.env,
    AUTH_URI: uri("supabase_auth_admin"),
    REST_URI: uri("authenticator"),
    ROUTES: JSON.stringify(routes),
    DB_PASSWORD: s.database.password,
    JWT_SECRET: s.secret,
    DB_PORT: ports.db,
    API_PORT: ports.gateway,
    MAIL_PORT: ports.inbox,
    SITE_URL: cfg.auth.site_url,
  };
  execFileSync("docker", ["compose", "-p", project, "-f", "scripts/private.yml", ...args], {
    env,
    stdio: "inherit",
    windowsHide: true,
  });
}
function running() {
  return docker("ps", "--filter", "label=com.docker.compose.project=" + project, "--format", "{{.ID}}")
    .split(/\r?\n/)
    .filter(Boolean);
}
export function validatePorts(bindings, expected, listeners) {
  const local = (ip) => ip === "127.0.0.1" || ip === "::1";
  if (
    bindings.some((b) => !local(b.HostIp)) ||
    expected.some((port) => !bindings.some((b) => +b.HostPort === port)) ||
    listeners.some((l) => !local(l.ip)) ||
    bindings.some((b) => !listeners.some((l) => l.port === +b.HostPort))
  )
    throw Error("Missing or non-private service. Check Docker and host listeners before loading data.");
}
export function checkLocal() {
  const ids = running();
  if (!ids.length) throw Error("Run npm run local:start first.");
  const services = docker(
    "inspect",
    "--format",
    '{{index .Config.Labels "com.docker.compose.service"}} {{json .NetworkSettings.Ports}}',
    ...ids,
  )
    .split(/\r?\n/)
    .map((line) => [line.split(" ")[0], JSON.parse(line.slice(line.indexOf(" ") + 1))]);
  const bindings = services.flatMap(([, map]) => Object.values(map).flat().filter(Boolean));
  for (const [name, internal] of Object.entries({ db: 5432, gateway: 8000, inbox: 8025 })) {
    const mapping = services.find(([key]) => key === name)?.[1]?.[internal + "/tcp"];
    if (!mapping?.some((b) => +b.HostPort === ports[name])) throw Error("Check the selected " + name + " port.");
  }
  const listeners =
    process.platform === "win32"
      ? execFileSync("netstat.exe", ["-ano", "-p", "tcp"], { encoding: "utf8" })
          .split(/\r?\n/)
          .flatMap((line) => {
            const m = line.match(/^\s*TCP\s+(\S+):(\d+)\s+\S+\s+LISTENING\s/i);
            return m && bindings.some((b) => +b.HostPort === +m[2])
              ? [{ ip: m[1].replace(/^\[|\]$/g, ""), port: +m[2] }]
              : [];
          })
      : bindings.map((b) => ({ ip: b.HostIp, port: +b.HostPort }));
  validatePorts(bindings, Object.values(ports), listeners);
  const s = settings();
  if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_URL !== api)
    throw Error("Application URL points to a different local project.");
  if (
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY &&
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY !== s.publicKey
  )
    throw Error("Wrong public key for this project.");
  return { ...s, container: ids[services.findIndex(([name]) => name === "db")] };
}
export async function manageLocal(action) {
  if (action === "stop") return compose("stop");
  if (action === "check") return checkLocal();
  if (existsSync(".env.local") && !existsSync(keyFile))
    throw Error("Preserve and move the previous .env.local before starting this separate project.");
  if (!existsSync(keyFile)) {
    if (
      running().length ||
      docker("volume", "ls", "--filter", "label=com.docker.compose.project=" + project, "-q")
    )
      throw Error("Restore the local project settings file before starting.");
    const random = () => randomBytes(32).toString("hex");
    writeFileSync(keyFile, JSON.stringify({ password: random(), secret: random() }), { flag: "wx", mode: 0o600 });
  }
  const original = running();
  try {
    if (!original.length) compose("up", "-d", "--wait", "db", "inbox");
    const s = settings();
    if (!original.length) {
      const sql = ["supabase_auth_admin", "authenticator", "postgres"]
        .map((role) => "alter role " + role + " password '" + s.database.password + "';")
        .join("\n");
      if (!/^[a-f0-9]{64}$/.test(s.database.password)) throw Error("Invalid local settings");
      const id = docker(
        "ps",
        "--filter",
        "label=com.docker.compose.project=" + project,
        "--filter",
        "label=com.docker.compose.service=db",
        "-q",
      );
      execFileSync(
        "docker",
        ["exec", "-i", id, "psql", "-v", "ON_ERROR_STOP=1", "-U", "supabase_admin", "-d", "postgres"],
        { input: sql },
      );
      compose("up", "-d");
    }
    const checked = checkLocal();
    for (let i = 0; ; i++) {
      if (
        (await fetch(api + "/auth/v1/health")
          .then((r) => r.ok)
          .catch(() => false)) &&
        (await fetch(api + "/rest/v1/")
          .then((r) => r.ok)
          .catch(() => false))
      )
        break;
      if (i > 60) throw Error("Local sign-in or data service did not start.");
      await wait(1000);
    }
    const db = new Client({ ...s.database, database: "postgres" });
    await db.connect();
    try {
      await db.query(
        "create schema if not exists cafe_install; create table if not exists cafe_install.applied(name text primary key)",
      );
      for (const name of readdirSync("supabase/migrations")
        .filter((n) => n.endsWith(".sql"))
        .sort()) {
        if ((await db.query("select 1 from cafe_install.applied where name=$1", [name])).rowCount) continue;
        await db.query("begin");
        await db.query(readFileSync("supabase/migrations/" + name, "utf8"));
        await db.query("insert into cafe_install.applied values($1)", [name]);
        await db.query("commit");
      }
      await db.query("notify pgrst,'reload schema'");
    } finally {
      await db.end();
    }
    const appFile = ".env.local";
    if (!existsSync(appFile))
      writeFileSync(
        appFile,
        "NEXT_PUBLIC_SUPABASE_URL=" + api + "\nNEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=" + s.publicKey + "\n",
        { flag: "wx" },
      );
    else if (![s.publicKey, api].every((value) => readFileSync(appFile, "utf8").includes(value)))
      throw Error("Preserve and move the existing .env.local before setting up this project.");
    return checked;
  } catch (error) {
    if (!original.length) compose("stop");
    throw error;
  }
}
