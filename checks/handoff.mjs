import { readRepoFile } from "./repo-files.mjs";

const isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const hasText = (value) => typeof value === "string" && Boolean(value.trim());
const featureId = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const statuses = new Set(["pending", "in-progress", "blocked", "complete"]);

function validDay(day) {
  if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const parsed = new Date(day + "T00:00:00Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === day;
}

export function validateHandoff(list, handoff, progress) {
  if (!isRecord(list) || !Array.isArray(list.features) || !list.features.length) {
    throw new Error("feature_list.json must contain a nonempty features array.");
  }
  const features = new Map();
  for (const feature of list.features) {
    if (!isRecord(feature) || typeof feature.id !== "string" || !featureId.test(feature.id)
      || !hasText(feature.title) || !statuses.has(feature.status)) {
      throw new Error("Each feature needs a lowercase id, title and valid status.");
    }
    if (features.has(feature.id)) throw new Error("Duplicate feature id: " + feature.id);
    features.set(feature.id, feature.status);
  }

  if (!isRecord(handoff) || !validDay(handoff.updated) || !features.has(handoff.focus)
    || !Array.isArray(handoff.nextSteps) || !handoff.nextSteps.every(hasText)) {
    throw new Error("handoff_state.json needs an updated date, known focus and a nextSteps array.");
  }
  if (features.get(handoff.focus) !== "complete" && !handoff.nextSteps.length) {
    throw new Error("Unfinished work needs a next step.");
  }

  const history = new Set();
  let lastDate = "";
  const lines = progress.trim().split(/\r?\n/);
  for (const [index, line] of lines.entries()) {
    const entry = /^(\d{4}-\d{2}-\d{2}) \| ([a-z0-9-]+) \| (.+)$/.exec(line);
    if (!entry || !validDay(entry[1]) || entry[1] < lastDate
      || !features.has(entry[2]) || !hasText(entry[3])) {
      throw new Error("Invalid progress.txt line " + (index + 1) + ". Use YYYY-MM-DD | feature-id | summary in date order.");
    }
    lastDate = entry[1];
    history.add(entry[2]);
  }
  if (lastDate !== handoff.updated) throw new Error("The latest progress date must match handoff_state.json.");
  for (const [id, status] of features) {
    if (status === "complete" && !history.has(id)) throw new Error("Completed feature has no progress entry: " + id);
  }
  return features.size;
}

export function checkHandoff() {
  function read(path) {
    const bytes = readRepoFile(path);
    if (!bytes) throw new Error("Missing " + path);
    return bytes.toString("utf8");
  }
  function readJson(path) {
    try {
      return JSON.parse(read(path));
    } catch {
      throw new Error(path + " is missing or contains invalid JSON.");
    }
  }
  const count = validateHandoff(readJson("feature_list.json"), readJson("handoff_state.json"), read("progress.txt"));
  console.log("Handoff passed (" + count + " features).");
}
