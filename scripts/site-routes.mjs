import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse, stringify } from "yaml";

const root = fileURLToPath(new URL("../", import.meta.url));

const searchTypes = new Set(["News", "Publications", "Research", "Software", "Talks", "Teaching", "Pages"]);

function validateType(type, source) {
  if (!searchTypes.has(type)) throw new Error(source + ": unsupported search type " + type);
  return type;
}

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

// The first profile is the undated baseline. Keep later switches explicit
// and ordered so a typo cannot quietly select the wrong public contact.
function activeAppointment(directory, asOf) {
  const source = "_data/appointments.yml";
  const profiles = parse(readFileSync(path.join(directory, source), "utf8"));
  const entries = Object.entries(profiles);
  if (!entries.length || entries[0][1].effective_date != null) {
    throw new Error(source + ": expected an undated baseline profile");
  }
  let active = entries[0][0];
  let previous = "";
  for (const [id, profile] of entries.slice(1)) {
    const start = day(profile.effective_date, source + ": " + id);
    if (start <= previous) throw new Error(source + ": activation dates must increase");
    if (start <= asOf) active = id;
    previous = start;
  }
  return { id: active, description: profiles[active].description };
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
    const aliases = [metadata.redirect_from ?? []].flat().map(alias => {
      const allowed = news ? /^\/news\/[\w-]+\/$/ : /^\/publication\/(?:[\w-]+\/)*[\w-]+$/;
      if (typeof alias !== "string" || !allowed.test(alias)) {
        throw new Error(source + ": invalid redirect_from " + alias);
      }
      return alias.slice(1) + (news ? "index.html" : ".html");
    });
    return {
      file, source, route, date, raw, metadata, url, aliases,
      eligible: metadata.published !== false && date <= asOf,
      searchable: metadata.search !== false,
      type: validateType(metadata.search_type ?? (news ? "News" : "Publications"), source),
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
    types.set(route, validateType(type, route));
  }
  const excluded = [];
  for (const collection of ["_news", "_publications"]) {
    for (const item of collectionEntries(directory, collection, asOf)) {
      reserve(item.route);
      item.aliases.forEach(reserve);
      if (!item.eligible) {
        excluded.push(item.source);
        continue;
      }
      html.push(item.route, ...item.aliases);
      if (item.searchable) types.set(item.route, item.type);
    }
  }
  return { appointment: activeAppointment(directory, asOf), html: html.sort(), search: [...types.keys()].sort(), types, excluded };
}

// Jekyll 3 suppresses future output files but can still expose documents in
// Liquid collections and Atom feeds. Exclude them before Jekyll reads them.
export function buildOverlay(directory, asOf, mentionsPath) {
  const { excluded, appointment } = siteRoutes(directory, asOf);
  // Jekyll copies raw CSVs as static files. Only publish sources present
  // in the freshly filtered export when a publication is withheld.
  if (excluded.some(file => file.startsWith("_publications/"))) {
    const raw = "data/altmetric/raw";
    if (mentionsPath) {
      const mentions = JSON.parse(readFileSync(mentionsPath, "utf8"));
      const allowed = new Set(mentions.map(row => row.source_file));
      for (const file of readdirSync(path.join(directory, raw))) {
        if (!allowed.has(file)) excluded.push(raw + "/" + file);
      }
    } else {
      excluded.push(raw);
    }
  }
  return stringify({
    appointment_id: appointment.id,
    description: appointment.description, // Collection feed subtitles use site.description.
    exclude: [...readConfig(directory).exclude, ...excluded],
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const asOf = process.env.SITE_DATE || siteDate();
  if (process.argv[2] === "--date") console.log(day(asOf, "Build date"));
  else if (process.argv[2] === "--config") process.stdout.write(buildOverlay(root, asOf, process.argv[3]));
  else if (process.argv[2] === "--publications") {
    // The impact builder needs withheld identities as well as public records.
    const entries = collectionEntries(process.argv[3] || root, "_publications", asOf);
    process.stdout.write(JSON.stringify(entries.map(({ metadata, eligible }) => ({ metadata, eligible }))));
  } else throw new Error("Expected --date, --config or --publications");
}
