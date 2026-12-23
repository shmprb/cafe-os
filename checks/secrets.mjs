import { basename } from "node:path";
import { repoFiles, readRepoFile } from "./repo-files.mjs";

const signatures = [
  ["private key", /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----/],
  ["Supabase secret key", /\bsb_secret_[\w-]{12,}\b/],
  ["GitHub token", /\b(?:gh[pousr]_[A-Za-z0-9]{24,}|github_pat_[A-Za-z0-9_]{30,})\b/],
  ["cloud access key", /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/],
  ["provider API key", /\b(?:AIza[\w-]{35}|sk_(?:live|test)_[A-Za-z0-9]{16,}|sk-[\w-]{20,}|xox[baprs]-[\w-]{16,})\b/],
  ["credential in database URL", /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?):\/\/[^:/\s]+:[^@\s/]+@/i],
];

const credentialName = String.raw`[\w-]*(?:api[_-]?key|auth[_-]?token|access[_-]?token|client[_-]?secret|service[_-]?role[_-]?key|secret[_-]?key|password)`;
const assignedSecret = new RegExp(String.raw`(?:^\s*|\b(?:const|let|var)\s+|[,{]\s*)["']?(${credentialName})["']?\s*[:=]\s*(["'])([A-Za-z0-9_./+=@-]{16,})\2`, "gi");
const bareConfigSecret = new RegExp(String.raw`^\s*(${credentialName})\s*[:=]\s*([A-Za-z0-9_./+=@-]{16,})(?:\s|$)`, "i");
const jwt = /\beyJ[\w-]+\.[\w-]+\.[\w-]+\b/g;

function isPublicSupabaseToken(token) {
  try {
    return JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8")).role === "anon";
  } catch {
    return false;
  }
}

export function secretFindings(path, contents) {
  const name = basename(path);
  if (/^\.env(?:\.|$)/i.test(name) && !/\.(?:example|sample|template)$/i.test(name)) {
    return [{ line: 1, rule: "local environment file in Git inputs" }];
  }

  const findings = [];
  for (const [index, line] of contents.split(/\r?\n/).entries()) {
    const rules = signatures.filter(([, pattern]) => pattern.test(line)).map(([label]) => label);
    if ([...line.matchAll(jwt)].some(([token]) => !isPublicSupabaseToken(token))) {
      rules.push("signed token");
    }
    const values = [...line.matchAll(assignedSecret)].map((match) => match[3]);
    if (name.startsWith(".env.") || /\.(?:ini|toml|ya?ml|properties)$/i.test(name)) {
      const assignment = bareConfigSecret.exec(line);
      if (assignment) values.push(assignment[2]);
    }
    if (values.some((value) =>
      !/^(?:sb_publishable_|example|placeholder|changeme|replace[_-]?(?:me|with)|your[_-])/i.test(value)
      && new Set(value).size >= 10
    )) {
      rules.push("hard-coded credential assignment");
    }
    findings.push(...rules.map((rule) => ({ line: index + 1, rule })));
  }
  return findings;
}

export function checkSecrets() {
  const files = repoFiles();
  const issues = [];
  for (const path of files) {
    const bytes = readRepoFile(path);
    if (!bytes) continue;
    const contents = bytes[0] === 0xff && bytes[1] === 0xfe
      ? bytes.toString("utf16le")
      : bytes.includes(0) ? "" : bytes.toString("utf8");
    for (const { line, rule } of secretFindings(path, contents)) {
      issues.push(JSON.stringify(path) + ":" + line + ": " + rule);
    }
  }
  if (issues.length) throw new Error(issues.join("\n"));
  console.log("Secret hygiene passed (" + files.length + " Git paths).");
}
