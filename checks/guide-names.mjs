import { readRepoFile, repoFiles } from "./repo-files.mjs";

// A guide puts the name of every button, page and choice in bold, exactly as the screen shows it.
// local-audit-repairs.md records how the screens once were, and design.md is about building them, not using them.
const isGuide = (path) => /^(?:README\.md|docs\/(?!local-audit-repairs|design)[\w-]+\.md)$/.test(path);
const isScreen = (path) => /^web\/(?:app|components|features)\/.*\.tsx?$/.test(path);
// Labels the code puts together from parts, so no file holds them in one piece.
const assembled = new Set(["Enable local simulation"]);

/** Every piece of text a screen file can show as it stands: quoted, or between two tags. */
export function screenNames(sources) {
  const names = new Set(assembled);
  for (const source of sources) {
    for (const [, , quoted, between] of source.matchAll(/(["'`])((?:(?!\1)[^\n$]){2,80})\1|(?<=>)\s*([^<>{}]{2,80}?)\s*(?=<)/g)) {
      names.add((quoted ?? between).replaceAll("&amp;", "&").replace(/\s+/g, " "));
    }
  }
  return names;
}

export function guideFindings(text, names) {
  return text.split(/\r?\n/).flatMap((line, index) => [...line.matchAll(/\*\*([^*]+)\*\*/g)]
    .flatMap(([, bold]) => bold.split("→").map((name) => name.trim()))
    // A measured figure or a run-in heading such as "Not ready yet:" names nothing on a screen.
    .filter((name) => !/^\d|[.:]$/.test(name) && !names.has(name))
    .map((name) => ({ line: index + 1, name })));
}

export function checkGuideNames() {
  const read = (path) => readRepoFile(path)?.toString("utf8") ?? "";
  const paths = repoFiles();
  const names = screenNames(paths.filter(isScreen).map(read));
  const guides = paths.filter(isGuide);
  const issues = guides.flatMap((path) => guideFindings(read(path), names)
    .map(({ line, name }) => path + ":" + line + ': no screen shows "' + name + '". Use the name people see, or drop the bold if it is not a name on a screen.'));
  if (issues.length) throw new Error(issues.join("\n"));
  console.log("Guide names passed (" + guides.length + " guides).");
}
