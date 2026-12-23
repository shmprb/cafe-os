import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { checkHandoff } from "./handoff.mjs";
import { checkSecrets } from "./secrets.mjs";
import { checkSupabaseBoundary } from "./supabase-boundary.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const web = fileURLToPath(new URL("../web/", import.meta.url));
const buildEnv = { ...process.env, CAFE_NEXT_DIST: ".checks/gate", NEXT_TELEMETRY_DISABLED: "1" };
const windows = process.platform === "win32";

function run(command, args, cwd, env = process.env) {
  const result = spawnSync(command, args, { cwd, env, stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error("Command failed (" + (result.signal ?? result.status) + ").");
}

function npm(args, env) {
  // The Windows npm shim is a batch file. All arguments here come from fixed gate stages.
  if (windows) run(process.env.ComSpec || "cmd.exe", ["/d", "/c", "npm.cmd", "run", ...args], web, env);
  else run("npm", ["run", ...args], web, env);
}

function unitTests(paths = []) {
  if (paths.length) {
    const prefix = "web/";
    if (paths.some((path) => !/^web\/tests\/unit\/(?:[\w-]+\/)*[\w.-]+\.test\.[cm]?[jt]s$/.test(path))) {
      throw new Error("Targeted tests must be repository-relative files under web/tests/unit/.");
    }
    run(process.execPath, ["--import", "tsx", "--test", ...paths.map((path) => path.slice(prefix.length))], web);
    return;
  }
  npm(["test:unit"]);
  run(process.execPath, ["--test", "checks/sensors.test.mjs"], root);
}

function evals(locked) {
  run(process.execPath, ["--import", "tsx", "../checks/evals/runner.mts", ...(locked ? ["--regression-lock"] : [])], web);
}

const fast = [
  ["Secret hygiene", checkSecrets],
  ["Supabase runtime boundary", checkSupabaseBoundary],
  ["Handoff validation", checkHandoff],
  ["ESLint and security rules", () => npm(["lint", "--", "--max-warnings=0"])],
];
const full = [
  ...fast,
  ["TypeScript", () => npm(["typecheck"], buildEnv)],
  ["Production build", () => npm(["build"], buildEnv)],
  ["App and harness unit tests", () => unitTests()],
  ["Private clean install, restart, database and restore", () => npm(["test:install","--","--database"])],
  ["Locked acceptance evals", () => evals(true)],
];

const [mode, ...args] = process.argv.slice(2);
if (mode === "--help" && !args.length) {
  console.log("node checks/gate.mjs [--fast | --unit [web/tests/unit/file.test.ts ...] | --eval [--regression-lock]]");
} else {
  let stages;
  if (mode === undefined) stages = full;
  if (mode === "--fast" && !args.length) stages = fast;
  if (mode === "--unit") stages = [["Unit tests", () => unitTests(args)]];
  if (mode === "--eval" && (!args.length || (args.length === 1 && args[0] === "--regression-lock"))) {
    stages = [["Acceptance evals", () => evals(args.length === 1)]];
  }

  if (!stages) {
    console.error("Unknown gate arguments. See --help.");
    process.exitCode = 2;
  } else {
    let stage;
    let passed = 0;
    try {
      for (const [name, check] of stages) {
        stage = name;
        console.log("\n== " + name + " ==");
        check();
        passed += 1;
      }
      console.log("\nQuality gate passed (" + passed + "/" + stages.length + " stages).");
    } catch (error) {
      console.error("\nQuality gate failed at " + stage + " (" + passed + "/" + stages.length + " stages passed).\n" + error.message);
      process.exitCode = 1;
    }
  }
}
