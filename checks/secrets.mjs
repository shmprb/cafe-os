import { basename } from "node:path";
import { repoFiles, readRepoFile } from "./repo-files.mjs";

// Values that give themselves away wherever they stand, with no name beside them.
const signatures = [
  ["private key", /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----/g],
  ["Supabase secret key", /\bsb_secret_[\w-]{12,}/g],
  ["GitHub token", /\b(?:gh[pousr]_[A-Za-z0-9]{24,}|github_pat_[A-Za-z0-9_]{30,})/g],
  ["cloud access key", /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g],
  ["provider API key", /\b(?:AIza[\w-]{35}|[rs]k_(?:live|test)_[A-Za-z0-9]{16,}|sk-[\w-]{20,}|xox[baprs]-[\w-]{16,}|EAA[A-Za-z0-9]{40,})/g],
  // user:password@ in any address, unless a variable stands where the password would be.
  ["credential in service URL", /\b[a-z][a-z0-9+.-]{1,20}:\/\/[^:/\s@"'`]{0,200}:(?!\$[{(A-Z_]|\{\{|<|%[sd]@)[^@\s/"'`]{1,400}@/g],
];
const jwt = /\beyJ[\w-]+\.[\w-]+\.[\w-]+/g;
// Most providers issue "short prefix, underscore, random text": sbp_, npm_, whsec_, rzp_live_ and the next one.
const prefixed = /\b(?:[a-z]{2,8}_){1,2}([A-Za-z0-9]{24,})\b/g;

// A name, then whatever may stand between a name and its value in code, JSON, YAML, a shell or a Dockerfile, then the value.
// Each gap has a limit, so a huge file cannot hold the scan up. The value is only looked at, not used up, because it can itself be a name: export TOKEN=...
const named = new RegExp([
  String.raw`(?<![\w$])([\w$][\w$.-]{1,80})`, // TOKEN, config.sms.token, "auth-token", --api-key
  "(?=",
  String.raw`["'\x60\])?!]*`, // the end of a quoted or bracketed name
  String.raw`(?:\s{0,80}:\s{0,80}[A-Za-z][\w.<>|[\] ]{0,40}?(?=\s{0,80}=))?`, // a type, as in token: string =
  String.raw`(?:,?\s{0,80}["']?value["']?\s{0,80}[:=]\s{0,80}|\s{0,80}(?::=|=>|[:=,(])\s{0,80}|[ \t]{1,80})`, // name: TOKEN, value: ... or = : , ( or a space
  String.raw`(?:[\w$.?![\]"'\x60()]{1,80}\s{0,80}(?:\?\?|\|\||,)\s{0,80})?`, // a fallback, as in process.env.TOKEN ??
  String.raw`[[({\s]{0,80}(?:["'\x60](?:(?:Bearer|Basic|Token|Key)\s+)?([^\s"'\x60]{16,500})`, // a quoted value may hold any symbol
  String.raw`|(?:(?:Bearer|Basic|Token|Key)\s+)?([\w./+=@~-]{16,500}))`,
  ")",
].join(""), "dgi");

const shortest = 20;
// A password someone made up is words, not random text, so it needs a stricter frame around it: a quoted
// value straight after a name that can only be a credential, or such a line in a settings file.
const credentialName = String.raw`[\w-]*(?:api[_-]?key|auth[_-]?token|access[_-]?token|client[_-]?secret|service[_-]?role[_-]?key|secret[_-]?key|password)`;
const madeUp = new RegExp(String.raw`(?:^[ \t]*|\b(?:const|let|var)\s+|[,{]\s*)["']?${credentialName}["']?\s*[:=]\s*(["'])([\w./+=@-]{16,})\1`, "dgim");
const madeUpSetting = new RegExp(String.raw`^[ \t]*${credentialName}[ \t]*[:=][ \t]*()([\w./+=@-]{16,})(?=\s|$)`, "dgim");
const secretWord = /^(?:secret|token|password|passwd|pwd|passphrase|passcode|credential|authorization|bearer|jwt|apikey|authkey|key)s?$/;
const publicKey = /(?:public|publishable|anon)[^a-z]*key$/i;
const placeholder = /^(?:sb_publishable_|process\.env|example|placeholder|changeme|replace[_-]?(?:me|with)|your[_-])/i;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const address = /^(?:[a-z][a-z0-9+.-]*:\/\/|\.{0,2}\/|@\/)[\w.-]+[/?.:]|\$\{/i;

function secretName(name) {
  const words = name.replace(/([a-z\d])([A-Z])/g, "$1 $2").replace(/([A-Z])([A-Z][a-z])/g, "$1 $2").toLowerCase().split(/[^a-z]+/);
  return words.some((word) => secretWord.test(word)) && !publicKey.test(name);
}

/** Random text, as opposed to words: long, letters and digits together, and hardly any repeats. */
function random(value) {
  if (placeholder.test(value) || uuid.test(value) || address.test(value) || !/[a-z]/i.test(value) || !/\d/.test(value)) return false;
  const counts = Object.values(Object.groupBy(value, (letter) => letter)).map((same) => same.length / value.length);
  return -counts.reduce((sum, share) => sum + share * Math.log2(share), 0) >= 3.5;
}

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

  const findings = new Map();
  const report = (rule, at) => {
    const line = contents.slice(0, at).split("\n").length;
    if (!findings.has(line)) findings.set(line, { line, rule }); // the most exact rule comes first
  };
  for (const [rule, pattern] of signatures) for (const match of contents.matchAll(pattern)) report(rule, match.index);
  for (const match of contents.matchAll(jwt)) if (!isPublicSupabaseToken(match[0])) report("signed token", match.index);
  for (const match of contents.matchAll(prefixed)) if (random(match[1])) report("provider token", match.index);
  for (const match of contents.matchAll(named)) {
    const found = match[2] === undefined ? 3 : 2;
    if (match[found].length >= shortest && secretName(match[1]) && random(match[found])) report("hard-coded credential assignment", match.indices[found][0]);
  }
  const settings = name.startsWith(".env.") || /\.(?:ini|toml|ya?ml|properties)$/i.test(name);
  for (const pattern of settings ? [madeUp, madeUpSetting] : [madeUp]) for (const match of contents.matchAll(pattern)) {
    if (!placeholder.test(match[2]) && new Set(match[2]).size >= 10) report("hard-coded credential assignment", match.indices[2][0]);
  }
  return [...findings.values()].sort((a, b) => a.line - b.line);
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
