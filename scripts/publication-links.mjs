// One source for relation validation and the optional maintenance report.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { parse } from "yaml";
import { collectionEntries } from "./site-routes.mjs";

export function publicationLinks(root, date, papers) {
  const news = collectionEntries(root, "_news", date);
  const research = readdirSync(path.join(root, "_research")).filter(file => file.endsWith(".md")).map(file => {
    const source = "_research/" + file;
    const raw = readFileSync(path.join(root, source), "utf8");
    const metadata = parse(raw.match(/^---\r?\n([\s\S]*?)\r?\n---/)[1]);
    const url = metadata.permalink || "/research/" + file.slice(0, -3) + "/";
    return { source, metadata, url, eligible: metadata.published !== false };
  });
  const links = new Map(papers.map(p => [p.url, []]));
  const issues = [];
  const ids = new Map();
  for (const paper of papers) {
    const { doi, preprint_doi, software_id, software_role, type, link } = paper.metadata;
    for (const id of [doi, preprint_doi].filter(Boolean)) {
      if (ids.has(id.toLowerCase())) issues.push(paper.source + " duplicates DOI in " + ids.get(id.toLowerCase()));
      ids.set(id.toLowerCase(), paper.source);
    }
    if (preprint_doi && (!(doi || link) || !/^10\.\d{4,9}\/\S+$/.test(preprint_doi) ||
        !["article", "chapter"].includes(type))) {
      issues.push(paper.source + " needs a published article or chapter and a valid preprint DOI");
    }
    if (software_id || software_role) {
      if (!/^[a-z0-9-]+$/.test(software_id || "") || !software_role) issues.push(paper.source + " needs software_id and software_role");
      links.get(paper.url).push("/software/#" + software_id);
    }
  }
  for (const item of [...news, ...research]) {
    const refs = item.metadata.related_publications ?? [];
    if (!Array.isArray(refs) || new Set(refs).size !== refs.length) {
      issues.push(item.source + " needs a list of unique related_publications");
      continue;
    }
    for (const ref of refs) {
      if (!links.has(ref)) issues.push(item.source + " points to unknown publication " + ref);
      else if (item.eligible) links.get(ref).push(item.url);
    }
  }
  const unmatched = news.filter(n => n.eligible && n.metadata.tags?.includes("publication") &&
    !n.metadata.related_publications?.length).map(n => n.source);
  return { links, issues, unmatched };
}

const actions = parse(readFileSync(new URL("../_data/publication_actions.yml", import.meta.url), "utf8"));

export function publicationTargets(paper) {
  const fields = { ...paper, slidesurl: paper.slidesurl || paper.slides_url };
  if (paper.doi) fields.link = "https://doi.org/" + paper.doi;
  return [...new Set([
    ...actions.map(action => fields[action.field]),
    paper.preprint_doi && "https://doi.org/" + paper.preprint_doi,
    paper.bibtexurl || paper.bibtex_url,
    ...(paper.resources || []).map(item => item.url),
  ].filter(Boolean))];
}
