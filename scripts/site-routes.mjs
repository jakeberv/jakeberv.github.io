import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse, stringify } from "yaml";

const root = fileURLToPath(new URL("../", import.meta.url));

function readConfig(directory) {
  return parse(readFileSync(path.join(directory, "_config.yml"), "utf8"));
}

export function siteDate(now = new Date(), timezone = readConfig(root).timezone) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: timezone }).format(now);
}

function day(value, source) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
      !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value) {
    throw new Error(source + ": expected a valid YYYY-MM-DD date");
  }
  return value;
}

export function collectionEntries(directory, collection, asOf) {
  day(asOf, "Build date");
  const folder = path.join(directory, collection);
  return readdirSync(folder).filter(file => file.endsWith(".md")).sort().map(file => {
    const source = collection + "/" + file;
    const raw = readFileSync(path.join(folder, file), "utf8");
    const header = raw.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
    if (!header) throw new Error(source + ": missing front matter");
    const metadata = parse(header[1]);
    const date = day(metadata.date, source);
    const news = collection === "_news";
    const url = metadata.permalink ?? (news ? "/news/" + file.slice(0, -3) + "/" : null);
    const pattern = news ? /^\/news\/[\w-]+\/$/ : /^\/publication\/[\w-]+$/;
    if (!pattern.test(url)) throw new Error(source + ": invalid or missing permalink " + url);
    const route = url.slice(1) + (news ? "index.html" : ".html");
    return {
      file, source, route, date, raw, metadata, url,
      eligible: metadata.published !== false && date <= asOf,
      searchable: metadata.search !== false,
      type: news ? "News" : "Publications",
    };
  });
}

function manifest(directory, name) {
  return readFileSync(path.join(directory, "scripts/qa", name), "utf8").trim().split(/\r?\n/).filter(Boolean);
}

// Keep fixed pages explicit. Never infer the allowlist from the built artifact.
export function siteRoutes(directory = root, asOf = process.env.SITE_DATE || siteDate()) {
  const html = manifest(directory, "expected-html-routes.txt");
  const types = new Map();
  const reserved = new Set();
  function reserve(route) {
    if (reserved.has(route)) throw new Error("duplicate expected HTML route: " + route);
    reserved.add(route);
  }
  html.forEach(reserve);
  for (const line of manifest(directory, "expected-search-routes.txt")) {
    const [type, route] = line.split(" ");
    if (line !== type + " " + route) throw new Error("invalid search manifest entry: " + line);
    if (!reserved.has(route)) throw new Error("unknown search route: " + line);
    if (types.has(route)) throw new Error("duplicate search route: " + route);
    types.set(route, type);
  }
  const excluded = [];
  for (const collection of ["_news", "_publications"]) {
    for (const item of collectionEntries(directory, collection, asOf)) {
      reserve(item.route);
      if (!item.eligible) {
        excluded.push(item.source);
        continue;
      }
      html.push(item.route);
      if (item.searchable) types.set(item.route, item.type);
    }
  }
  return { html: html.sort(), search: [...types.keys()].sort(), types, excluded };
}

// Jekyll 3 suppresses future output files but can still expose documents in
// Liquid collections and Atom feeds. Exclude them before Jekyll reads them.
export function buildOverlay(directory, asOf) {
  const { excluded } = siteRoutes(directory, asOf);
  return stringify({ exclude: [...readConfig(directory).exclude, ...excluded] });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const asOf = process.env.SITE_DATE || siteDate();
  if (process.argv[2] === "--date") console.log(day(asOf, "Build date"));
  else if (process.argv[2] === "--config") process.stdout.write(buildOverlay(root, asOf));
  else throw new Error("Expected --date or --config");
}
