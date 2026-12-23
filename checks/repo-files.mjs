import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));

export function repoFiles() {
  const paths = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "-z"], {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  });
  return [...new Set(paths.split("\0").filter(Boolean))].sort();
}

export function readRepoFile(path) {
  try {
    return readFileSync(resolve(root, path));
  } catch (error) {
    // A tracked file can be deleted in the working tree before it is staged.
    if (error.code !== "ENOENT") throw error;
    return null;
  }
}
