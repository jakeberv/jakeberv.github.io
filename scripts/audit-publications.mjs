// Opt-in, read-only. This command is intentionally outside the build.
import { access } from "node:fs/promises";
import path from "node:path";
import { publicationLinks, publicationTargets } from "./publication-links.mjs";
import { validateSource, validateLocalPdf } from "./qa/publication-metadata.mjs";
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
  const print = dates["published-print"];
  if (print && paper.issue_date) {
    if (!print.startsWith(paper.issue_date) && !paper.issue_date.startsWith(print)) review.push("issue date differs");
  } else if (print && !print.startsWith(citationYear)) {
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

const headers = { "User-Agent": "jakeberv-publications-audit/1.1 (+https://jakeberv.com/)" };
const doiPath = doi => doi.split("/").map(encodeURIComponent).join("/");

async function registry(url) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { signal: AbortSignal.timeout(15000), headers });
    if (res.ok) return res.json();
    await res.body?.cancel();
    if (res.status === 404) return null;
    if ((res.status !== 429 && res.status < 500) || attempt === 2) throw new Error("HTTP " + res.status);
    await delay(1000 * (Number(res.headers.get("retry-after")) || 5 * (attempt + 1)));
  }
}

async function dataCite(doi) {
  const data = await registry("https://api.datacite.org/dois/" + doiPath(doi));
  const item = data?.data?.attributes;
  if (!item) return null;
  if (item.doi?.toLowerCase() !== doi.toLowerCase()) throw new Error("DataCite returned a different DOI");
  return {
    DOI: item.doi, title: item.titles.map(t => t.title), author: item.creators,
    year: item.publicationYear, publisher: item.publisher, type: item.types?.resourceTypeGeneral,
  };
}

const crossref = "https://api.crossref.org/works/";
async function compareMetadata(paper) {
  if (!paper.doi) return { review: ["no DOI"] };
  const work = (await registry(crossref + doiPath(paper.doi)))?.message;
  if (!work) {
    const item = await dataCite(paper.doi);
    if (!item) return { review: ["no Crossref or DataCite record"] };
    const result = compareRecord(paper, item);
    if (item.year && String(item.year) !== (paper.citation_date || paper.date).slice(0, 4)) {
      result.review.push("DataCite publication year " + item.year);
    }
    return { ...result, registry: "DataCite" };
  }
  const result = compareRecord(paper, work);
  for (const relation of ["is-preprint-of", "has-preprint"]) {
    for (const { id, "id-type": type } of work.relation?.[relation] || []) {
      if (type === "doi" && id.toLowerCase() !== paper.preprint_doi?.toLowerCase()) {
        result.review.push(relation + " " + id);
      }
    }
  }
  return result;
}

// Only suggest alternatives with a matching first author and substantial title overlap.
async function candidates(paper) {
  const surname = paper.authors[0].split(",")[0];
  const query = new URLSearchParams({ "query.title": paper.title, "query.author": surname, rows: "10" });
  if (paper.type === "preprint") query.set("filter", "type:journal-article");
  const result = await registry(crossref + "?" + query);
  const words = title => new Set(title.toLowerCase().match(/\p{L}{4,}/gu) || []);
  const expected = words(paper.title);
  return (result?.message?.items || []).filter(item => {
    if (!item.DOI || item.DOI.toLowerCase() === paper.preprint_doi?.toLowerCase()) return false;
    if (!item.title?.[0] || key(item.author?.[0]?.family) !== key(surname)) return false;
    const actual = words(item.title[0]);
    const common = [...expected].filter(word => actual.has(word)).length;
    return common >= 3 && 2 * common >= Math.max(expected.size, actual.size);
  }).map(item => ({ doi: item.DOI, title: item.title[0], type: item.type, venue: item["container-title"]?.[0] }));
}

async function probe(url, paper) {
  if (url.startsWith("/")) {
    if (url === paper.paperurl) await validateLocalPdf(root, url);
    else await access(path.join(root, new URL(url, "https://local.invalid").pathname));
    return { status: "local" };
  }
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(10000) });
  const http = response.status;
  try {
    if ([404, 410].includes(http)) return { http, status: "missing" };
    if (!response.ok || http === 202 || !response.body) return { http, status: "unverified" };
    // Read only a prefix, even when a server sends the full file.
    let prefix = "";
    for await (const chunk of response.body) {
      prefix += Buffer.from(chunk).toString("latin1", 0, 8192 - prefix.length);
      if (prefix.length >= 8192) break;
    }
    if (!prefix || /<title[^>]*>\s*(just a moment|attention required|client challenge|access denied|robot check|captcha|checking your browser)/i.test(prefix)) {
      return { http, status: "unverified" };
    }
    if ((url === paper.paperurl || /\.pdf$/i.test(new URL(url).pathname)) && !prefix.startsWith("%PDF-")) {
      return { http, status: "unverified", reason: "no PDF signature" };
    }
    if (url === paper.link && paper.version && paper.venue === "CRAN") {
      const version = prefix.replace(/<[^>]+>/g, " ").match(/Version:\s*(\d{4}-\d\d-\d\d)/i)?.[1];
      return { http, status: version ? "reachable" : "unverified", version };
    }
    return { http, status: "reachable" };
  } finally {
    if (!response.bodyUsed) await response.body?.cancel();
  }
}

async function inspectLink(url, paper) {
  const result = { url };
  try {
    Object.assign(result, await probe(url, paper));
  } catch (error) {
    result.status = error.code === "ENOENT" ? "missing" : "unverified";
    result.reason = error.message;
  }
  if (/^https:\/\/doi\.org\//i.test(url) && url !== "https://doi.org/" + paper.doi && url !== "https://doi.org/" + paper.preprint_doi) {
    try {
      const item = await dataCite(decodeURIComponent(new URL(url).pathname.slice(1)));
      result.archive = item ? { title: item.title[0], year: item.year, type: item.type } : { review: "no DataCite record" };
    } catch (error) {
      result.archive = { review: error.message };
    }
  }
  return result;
}

async function main(args) {
  const json = args.includes("--json");
  const maintenance = args.includes("--maintenance");
  const filters = args.filter(a => !["--json", "--maintenance"].includes(a));
  if (filters.length > 1 || filters[0]?.startsWith("-")) throw new Error("Usage: npm run audit:publications -- [DOI] [--maintenance] [--json]");
  const date = siteDate();
  const papers = collectionEntries(root, "_publications", date);
  const entries = papers.filter(p => p.eligible && (!filters.length || p.metadata.doi?.toLowerCase() === filters[0].toLowerCase()));
  if (!entries.length) throw new Error("No matching public record");
  const reports = [];
  const relations = maintenance && publicationLinks(root, date, papers);
  const collection = maintenance && !filters.length && { issues: relations.issues, unmatched: relations.unmatched };
  if (collection && !json) console.log("Collection", collection);
  for (const { file, metadata: paper, url } of entries) {
    const report = { file, doi: paper.doi, review: [] };
    try {
      validateSource(paper);
      if (maintenance) {
        if (paper.type === "article" && !paper.corresponding_author?.length) report.review.push("verify corresponding author");
        if (!relations.links.get(url).length) report.review.push("no incoming publication links");
        report.links = [];
        const targets = publicationTargets(paper);
        if (paper.status_source && !targets.includes(paper.status_source)) targets.push(paper.status_source);
        for (let i = 0; i < targets.length; i += 3) {
          report.links.push(...await Promise.all(targets.slice(i, i + 3).map(target => inspectLink(target, paper))));
        }
        const live = report.links.find(link => link.version)?.version;
        if (live && live !== paper.version) report.review.push("listed version " + paper.version + ", live " + live);
      }
      const { review, ...metadata } = await compareMetadata(paper);
      report.review.push(...review);
      Object.assign(report, metadata);
      if (maintenance && (paper.type === "preprint" || (!paper.doi && paper.type !== "software"))) {
        await delay(1000);
        report.candidates = await candidates(paper);
      }
    } catch (error) {
      report.error = error.message;
      process.exitCode = 1;
    }
    reports.push(report);
    if (!json) {
      const { links = [], ...summary } = report;
      console.log(file, JSON.stringify(summary));
      for (const link of links) {
        if (["missing", "unverified"].includes(link.status) || link.archive?.review) console.log(" ", JSON.stringify(link));
      }
    }
    if (paper.doi) await delay(1000);
  }
  if (json) console.log(JSON.stringify(collection ? { ...collection, reports } : reports, null, 2));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
