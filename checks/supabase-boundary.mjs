import { createRequire } from "node:module";
import { dirname, normalize } from "node:path/posix";
import { readRepoFile, repoFiles } from "./repo-files.mjs";

const require = createRequire(new URL("../web/package.json", import.meta.url));
const ts = require("typescript");

const onlySsrFactories = new Set([
  "web/lib/supabase/client.ts",
  "web/lib/supabase/server.ts",
  "web/lib/supabase/proxy.ts",
]);
const serverModules = new Set(["web/lib/supabase/server", "web/lib/supabase/proxy"]);
const privilegedKey = /^(?:NEXT_PUBLIC_)?(?:SUPABASE_(?:SERVICE_ROLE(?:_KEY)?|SECRET_KEY|ADMIN_KEY|DB_PASSWORD)|SERVICE_ROLE_KEY)$/i;
const scriptExtension = /\.(?:[cm]?[jt]s|[jt]sx)$/i;

function moduleReference(node) {
  if (ts.isImportDeclaration(node) && !node.importClause?.isTypeOnly) return node.moduleSpecifier;
  if (ts.isExportDeclaration(node) && !node.isTypeOnly) return node.moduleSpecifier;
  if (ts.isExternalModuleReference(node) && !node.parent.isTypeOnly) return node.expression;
  if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword
    || (ts.isIdentifier(node.expression) && node.expression.text === "require"))) return node.arguments[0];
}

function localTarget(path, specifier) {
  if (specifier.startsWith("@/")) return normalize("web/" + specifier.slice(2));
  if (specifier.startsWith(".")) return normalize(dirname(path) + "/" + specifier);
  return "";
}

export function boundaryFindings(path, source) {
  const tree = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true);
  const issues = [];
  const isClient = tree.statements.some((node, i) => {
    const directive = (stmt) => ts.isExpressionStatement(stmt) && ts.isStringLiteral(stmt.expression);
    return directive(node) && node.expression.text === "use client" && tree.statements.slice(0, i).every(directive);
  });
  function report(node, message) {
    const { line } = tree.getLineAndCharacterOfPosition(node.getStart(tree));
    issues.push({ line: line + 1, message });
  }

  function visit(node) {
    const specifier = moduleReference(node);
    if (specifier && ts.isStringLiteralLike(specifier)) {
      const name = specifier.text;
      const target = localTarget(path, name).replace(scriptExtension, "");
      if (/^(?:@supabase\/|pg(?:\/|$)|postgres(?:\/|$))/.test(name)
        && !(name === "@supabase/ssr" && onlySsrFactories.has(path))) {
        report(specifier, "Use the approved session-scoped Supabase factories for runtime database access.");
      }
      if (/^(?:web\/(?:scripts|tests)|checks)(?:\/|$)/.test(target)) {
        report(specifier, "Keep local tooling and tests outside application runtime imports.");
      }
      if (isClient && serverModules.has(target)) {
        report(specifier, "Use the browser auth client or the validated Café operations route from Client Components.");
      }
    }
    if ((ts.isIdentifier(node) || ts.isStringLiteralLike(node)) && privilegedKey.test(node.text)) {
      report(node, "Keep privileged Supabase credentials outside application runtime.");
    }
    ts.forEachChild(node, visit);
  }
  visit(tree);
  return issues;
}

export function checkSupabaseBoundary() {
  const issues = [];
  const paths = repoFiles().filter((path) =>
    path.startsWith("web/") && scriptExtension.test(path)
    && !/^web\/(?:scripts|tests|supabase)\//.test(path)
  );
  for (const path of paths) {
    const bytes = readRepoFile(path);
    if (!bytes) continue;
    for (const { line, message } of boundaryFindings(path, bytes.toString("utf8"))) {
      issues.push(path + ":" + line + ": " + message);
    }
  }
  if (issues.length) throw new Error(issues.join("\n"));
  console.log("Supabase runtime boundary passed (" + paths.length + " source files).");
}
