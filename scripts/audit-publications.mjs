// Opt-in, read-only. This command is intentionally outside the build.
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { collectionEntries, siteDate } from "./site-routes.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const key = value => String(value).replace(/<[^>]*>/g, "").replace(/&amp;/g, "&")
  .normalize("NFKD").toLowerCase().replace(/[^a-z0-9]/g, "");
const authorKey = name => {
  const [family, given = ""] = name.split(",");
  return key(family) + ":" + key(given).slice(0, 1);
};

export function compareRecord(paper, work) {
  if (!work.DOI || work.DOI.toLowerCase() !== paper.doi.toLowerCase()) {
    throw new Error("Crossref returned a different DOI");
  }
  const title = work.title?.[0] || "";
  if (!title || key(title) !== key(paper.title)) {
    return { review: ["title mismatch"], title, proposed: {} };
  }

  const review = [];
  const authors = (work.author || []).map(a => a.name || [a.family, a.given].filter(Boolean).join(", "));
  const local = paper.authors || [];
  if (!authors.length || authors.length !== local.length ||
      authors.some((a, i) => authorKey(a) !== authorKey(local[i]))) {
    review.push("author count, order or name");
  }
  const venue = work["container-title"]?.[0];
  if (venue && key(venue) !== key(paper.venue)) review.push("venue");
  const dates = {};
  for (const field of ["published-print", "published-online", "posted"]) {
    const parts = work[field]?.["date-parts"]?.[0];
    if (parts?.length) dates[field] = parts.map(n => String(n).padStart(2, "0")).join("-");
  }
  const citationYear = (paper.citation_date || paper.date).slice(0, 4);
  if (dates["published-print"] && !dates["published-print"].startsWith(citationYear)) {
    review.push("issue year differs from citation year");
  }
  const release = dates["published-online"] || dates.posted;
  if (release && !(paper.citation_date?.length === 10 ? paper.citation_date : paper.date).startsWith(release)) review.push("release date differs");

  const proposed = {};
  function suggest(field, value) {
    if (value && String(value) !== String(paper[field] ?? "")) proposed[field] = String(value);
  }
  suggest("volume", work.volume);
  suggest("issue", work.issue);
  const range = work.page?.match(/^([a-z0-9.]+)\s*[-–]\s*([a-z0-9.]+)$/i);
  if (range) {
    suggest("first_page", range[1]);
    suggest("last_page", range[2]);
    if (paper.article_number) review.push("check existing article number");
  } else if (work["article-number"]) {
    suggest("article_number", work["article-number"]);
    if (paper.first_page || paper.last_page) review.push("check existing page range");
  } else if (work.page) review.push("check pagination");
  return { review, proposed, dates, venue, page: work.page, ...(review.includes("author count, order or name") && { authors }) };
}

async function lookup(doi) {
  const url = "https://api.crossref.org/works/" + doi.split("/").map(encodeURIComponent).join("/");
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(20000),
      headers: { "User-Agent": "jakeberv-publications-audit/1.0 (+https://jakeberv.com/)" },
    });
    if (res.ok) return (await res.json()).message;
    await res.body?.cancel();
    if (res.status === 404) return null;
    if ((res.status !== 429 && res.status < 500) || attempt === 2) throw new Error("HTTP " + res.status);
    await delay(1000 * (Number(res.headers.get("retry-after")) || 5 * (attempt + 1)));
  }
}

async function main(args) {
  const json = args.includes("--json");
  const filters = args.filter(a => a !== "--json");
  if (filters.length > 1 || filters[0]?.startsWith("-")) throw new Error("Usage: npm run audit:publications -- [DOI] [--json]");
  const entries = collectionEntries(root, "_publications", siteDate()).filter(
    p => p.eligible && (!filters.length || p.metadata.doi?.toLowerCase() === filters[0].toLowerCase()),
  );
  if (!entries.length) throw new Error("No matching public record");
  const reports = [];
  for (const { file, metadata } of entries) {
    const report = { file, doi: metadata.doi };
    if (!metadata.doi) report.review = ["no DOI"];
    else {
      try {
        const work = await lookup(metadata.doi);
        if (work) Object.assign(report, compareRecord(metadata, work));
        else report.review = ["not registered at Crossref"];
      } catch (error) {
        report.error = error.message;
        process.exitCode = 1;
      }
      await delay(1000);
    }
    reports.push(report);
    if (!json) console.log(file, JSON.stringify(report));
  }
  if (json) console.log(JSON.stringify(reports, null, 2));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
