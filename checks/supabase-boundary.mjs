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
// Everything the running app may read from its settings. A key or an operator setting is refused because it is not here,
// whatever it is called. Add a name only when it is safe in the hands of the public site.
const appSettings = new Set([
  "NODE_ENV", "CAFE_SITE", "CAFE_ORIGIN", "CAFE_LISTED", "CAFE_BUILT_FOR", "CAFE_NEXT_DIST",
  "CAFE_BUILT_SITE", "CAFE_TEAM_ORIGIN", "CAFE_CUSTOMER_ORIGIN", "VERCEL",
  "NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
]);
const scriptExtension = /\.(?:[cm]?[jt]s|[jt]sx)$/i;

function moduleReference(node) {
  if (ts.isImportDeclaration(node) && !node.importClause?.isTypeOnly) return node.moduleSpecifier;
  if (ts.isExportDeclaration(node) && !node.isTypeOnly) return node.moduleSpecifier;
  if (ts.isExternalModuleReference(node) && !node.parent.isTypeOnly) return node.expression;
  if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword
    || (ts.isIdentifier(node.expression) && node.expression.text === "require"))) return node.arguments[0];
}

/** The name an expression, a key in brackets or a destructured field stands for, or undefined when it is worked out later. */
function writtenName(node) {
  if (!node) return undefined;
  if (ts.isComputedPropertyName(node)) return writtenName(node.expression);
  if (ts.isParenthesizedExpression(node)) return writtenName(node.expression);
  return ts.isIdentifier(node) || ts.isPrivateIdentifier(node) || ts.isStringLiteralLike(node) ? node.text : undefined;
}

/** The part of an access after the dot or inside the brackets. */
function accessed(node) {
  if (ts.isPropertyAccessExpression(node)) return node.name.text;
  if (ts.isElementAccessExpression(node)) return ts.isIdentifier(node.argumentExpression) ? undefined : writtenName(node.argumentExpression);
}

/** Steps out of brackets, "!" and "as" so (process.env as Settings).NAME is read like process.env.NAME. */
function outer(node) {
  while (ts.isParenthesizedExpression(node.parent) || ts.isNonNullExpression(node.parent) || ts.isAsExpression(node.parent)
    || ts.isSatisfiesExpression(node.parent) || ts.isTypeAssertionExpression(node.parent)) node = node.parent;
  return node;
}

/** Every name this file has for the process: the global, an import of it, or a copy. */
function processNames(tree) {
  const names = new Set(["process"]);
  (function look(node) {
    if (ts.isImportClause(node) && /^(?:node:)?process$/.test(node.parent.moduleSpecifier.text)) {
      if (node.name) names.add(node.name.text);
      if (node.namedBindings && ts.isNamespaceImport(node.namedBindings)) names.add(node.namedBindings.name.text);
    }
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer && isProcess(node.initializer, names)) names.add(node.name.text);
    ts.forEachChild(node, look);
  })(tree);
  return names;
}

function isProcess(node, names) {
  while (ts.isParenthesizedExpression(node) || ts.isNonNullExpression(node) || ts.isAsExpression(node)) node = node.expression;
  return (ts.isIdentifier(node) && names.has(node.text)) || accessed(node) === "process" || ts.isMetaProperty(node);
}

/**
 * The settings a piece of code takes from the environment, as [node, name]. The name is undefined when the code hands
 * the whole environment on or works the name out later, because nothing can say what is read then.
 */
function settingsRead(node, names) {
  const fields = (pattern, own) => ts.isObjectBindingPattern(pattern)
    ? pattern.elements.map((field) => [field, field.dotDotDotToken ? undefined : writtenName(field.propertyName ?? field.name)])
    : ts.isObjectLiteralExpression(pattern)
      ? pattern.properties.map((field) => [field, ts.isSpreadAssignment(field) ? undefined : writtenName(field.name)])
      : [[own, undefined]];
  // process.env, globalThis.process.env, process["env"], import.meta.env
  if (accessed(node) === "env" && isProcess(node.expression, names)) {
    const whole = outer(node);
    const { parent } = whole;
    if ((ts.isPropertyAccessExpression(parent) || ts.isElementAccessExpression(parent)) && parent.expression === whole) return [[parent, accessed(parent)]];
    if (ts.isVariableDeclaration(parent) || ts.isParameter(parent)) return fields(parent.name, node);
    if (ts.isBinaryExpression(parent) && parent.right === whole) {
      if (parent.operatorToken.kind === ts.SyntaxKind.InKeyword) return [[parent, writtenName(parent.left)]];
      if (parent.operatorToken.kind === ts.SyntaxKind.EqualsToken) return fields(outer(parent.left), node);
    }
    return [[node, undefined]];
  }
  // const { env } = process and const { env: { NAME } } = process
  if (ts.isBindingElement(node) && writtenName(node.propertyName ?? node.name) === "env") {
    const from = node.parent.parent.initializer;
    return from && isProcess(from, names) ? fields(node.name, node) : [];
  }
  // import { env } from "node:process"
  if (ts.isImportSpecifier(node) && (node.propertyName ?? node.name).text === "env"
    && /^(?:node:)?process$/.test(node.parent.parent.parent.moduleSpecifier.text)) return [[node, undefined]];
  return [];
}

function localTarget(path, specifier) {
  if (specifier.startsWith("@/")) return normalize("web/" + specifier.slice(2));
  if (specifier.startsWith(".")) return normalize(dirname(path) + "/" + specifier);
  return "";
}

export function boundaryFindings(path, source) {
  const tree = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true);
  const names = processNames(tree);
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
    for (const [read, name] of settingsRead(node, names)) {
      if (name === undefined) report(read, "Read each setting from process.env by its written name, so this check can see which one it is.");
      else if (!appSettings.has(name) && !privilegedKey.test(name)) report(read, name + " is not a setting the app may read. Keep keys and operator settings in web/scripts.");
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
    // Settings files of development tools never run in the app. next.config.ts does.
    && !/^web\/(?!next\.)[\w-]+\.config\.[cm]?[jt]s$/.test(path)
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
