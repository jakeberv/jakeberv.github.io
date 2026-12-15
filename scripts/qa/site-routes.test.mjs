import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { parse } from "yaml";
import { siteRoutes, siteDate, buildOverlay } from "../site-routes.mjs";
import { fingerprint, needsBuild, verifyDeployment } from "../deployment-state.mjs";

function fixture(t) {
  const root = mkdtempSync(path.join(tmpdir(), "site-routes-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const dir of ["_data", "_news", "_publications", "scripts/qa"]) {
    mkdirSync(path.join(root, dir), { recursive: true });
  }
  const write = (name, text) => writeFileSync(path.join(root, name), text);
  write("_data/appointments.yml", "baseline: {}\n");
  write("_config.yml", "exclude: [scripts, agents]\n");
  write("scripts/qa/expected-html-routes.txt", "index.html\r\nnews/index.html\r\n");
  write("scripts/qa/expected-search-routes.txt", "Pages index.html\r\nNews news/index.html\r\n");
  write("_news/2026-01-01-early.md", "---\ndate: 2026-01-01\nsearch: false\n---\n");
  write("_news/2026-05-01-new.md", "---\r\ndate: '2026-05-01'\r\n---\r\n");
  write("_news/2025-01-01-draft.md", "---\ndate: 2025-01-01\npublished: false\n---\n");
  write("_publications/2024-preprint.md", "---\ndate: 2026-05-01\npermalink: /publication/old_ID\n---\n");
  return { root, write };
}

test("publication dates follow Chicago midnight in both winter and summer", () => {
  assert.equal(siteDate(new Date("2026-01-02T05:59Z")), "2026-01-01");
  assert.equal(siteDate(new Date("2026-01-02T06:00Z")), "2026-01-02");
  assert.equal(siteDate(new Date("2026-07-02T04:59Z")), "2026-07-01");
  assert.equal(siteDate(new Date("2026-07-02T05:00Z")), "2026-07-02");
});

test("only due pages enter HTML and search, with stable case-sensitive permalinks", t => {
  const { root } = fixture(t);
  const before = siteRoutes(root, "2026-04-30");
  assert.deepEqual(before.html, ["index.html", "news/2026-01-01-early/index.html", "news/index.html"]);
  assert.deepEqual(before.search, ["index.html", "news/index.html"]);
  assert.deepEqual(parse(buildOverlay(root, "2026-04-30")).exclude, [
    "scripts", "agents", "_news/2025-01-01-draft.md", "_news/2026-05-01-new.md",
    "_publications/2024-preprint.md", "data/altmetric/raw",
  ]);
  const due = siteRoutes(root, "2026-05-01");
  assert.deepEqual(due.excluded, ["_news/2025-01-01-draft.md"]);
  assert.equal(due.types.get("publication/old_ID.html"), "Publications");
  assert.equal(due.types.get("news/2026-05-01-new/index.html"), "News");
  assert.equal(due.search.length, before.search.length + 2);
  assert.equal(due.html.length, before.html.length + 2);
});

test("invalid dates, unsafe paths, and collisions fail even before a release", t => {
  const { root, write } = fixture(t);
  const routes = () => siteRoutes(root, "2026-04-30");
  const add = (date, url) => write("_publications/second.md", `---\ndate: ${date}\npermalink: ${url}\n---\n`);
  add("2026-02-30", "/publication/other");
  assert.throws(routes, /valid YYYY-MM-DD/);
  add("2026-05-01", "/publication/../escape");
  assert.throws(routes, /invalid or missing permalink/);
  add("2026-05-01", "/publication/old_ID");
  assert.throws(routes, /duplicate expected HTML route/);
  add("2026-05-01", "/publication/other");
  write("scripts/qa/expected-search-routes.txt", "Pages index.html\nPages index.html\n");
  assert.throws(routes, /duplicate search route/);
});

test("unchanged deployments skip, changed revisions and newly due pages rebuild", async t => {
  const { root } = fixture(t);
  const version = fingerprint("a", siteRoutes(root, "2026-04-29"));
  const current = async () => new Response(version + "\n");
  assert.equal(await needsBuild(fingerprint("a", siteRoutes(root, "2026-04-30")), current), false);
  assert.equal(await needsBuild(fingerprint("b", siteRoutes(root, "2026-04-30")), current), true);
  assert.equal(await needsBuild(fingerprint("a", siteRoutes(root, "2026-05-01")), current), true);
  assert.equal(await needsBuild(version, async () => new Response("", { status: 404 })), true);
  assert.equal(await needsBuild(version, async () => { throw new Error("test timeout"); }), true);
});

test("automatic checks only follow the two master refreshes and the daily schedule", () => {
  const workflow = name => parse(readFileSync(new URL("../../.github/workflows/" + name + ".yml", import.meta.url), "utf8"));
  const { on, jobs, permissions } = workflow("deploy_site");
  assert.deepEqual(on.workflow_run, {
    workflows: [workflow("fetch_scholar_data").name, workflow("refresh_impact_reach_data").name],
    branches: ["master"], types: ["completed"],
  });
  assert.deepEqual(on.push.branches, ["master"]);
  assert.equal(on.schedule.length, 1);
  assert.deepEqual(permissions, { contents: "read" });
  assert.match(jobs.check.if, /workflow_run.conclusion == 'success'/);
  assert.match(jobs.build.if, /needs.check.outputs.build == 'true'/);
  assert.match(jobs.deploy.if, /needs.build.result == 'success'/);
  assert.match(jobs.deploy.if, /github.ref == 'refs\/heads\/master'/);
  assert.match(jobs.deploy.if, /github.event_name != 'pull_request'/);
  assert.ok(jobs.build.steps.some(step => step.run === "node scripts/deployment-state.mjs --write"));
});

test("reach refresh and Pages both use freshly filtered impact exports", () => {
  const steps = (file, job) => parse(readFileSync(
    new URL("../../.github/workflows/" + file + ".yml", import.meta.url), "utf8",
  )).jobs[job].steps.map(step => step.run).join("\n");
  const refresh = steps("refresh_impact_reach_data", "refresh-reach");
  assert.match(refresh, /npm ci[\s\S]*build-impact-dashboard-data\.py --out-dir "\$RUNNER_TEMP\/impact"/);
  assert.ok(refresh.includes('--input-json "$RUNNER_TEMP/impact/exports/news_mentions_clean.json"'));
  const build = steps("deploy_site", "build");
  assert.match(build, /build-impact-dashboard-data\.py[\s\S]*--config data\/impact\/exports\/mentions_all_clean.json/);
  assert.match(build, /jekyll build[\s\S]*--snapshot-dir data\/impact\/reach --out-dir _site\/data\/impact\/reach/);
});

test("search types honor collection overrides without changing eligibility or opt-outs", t => {
  const { root, write } = fixture(t);
  write("_news/example.md", "---\ndate: 2026-01-01\nsearch_type: Research # override\n---\n");
  write("_publications/second.md", "---\ndate: 2026-01-01\npermalink: /publication/demo\nsearch_type: Software\n---\n");
  write("_news/private.md", "---\ndate: 2026-01-01\nsearch: false\nsearch_type: Research\n---\n");
  const { types } = siteRoutes(root, "2026-01-01");
  assert.equal(types.get("news/example/index.html"), "Research");
  assert.equal(types.get("publication/demo.html"), "Software");
  assert.equal(types.has("news/private/index.html"), false);
  write("_news/example.md", "---\ndate: 2026-01-01\nsearch_type: Surprise\n---\n");
  assert.throws(() => siteRoutes(root, "2026-01-01"), /example.md.*unsupported search type/);
});

test("the Jekyll overlay keeps eligible Altmetric files and excludes withheld sources", t => {
  const { root, write } = fixture(t);
  mkdirSync(path.join(root, "data/altmetric/raw"), { recursive: true });
  write("data/altmetric/raw/open.csv", "");
  write("data/altmetric/raw/later.csv", "");
  write("mentions.json", JSON.stringify([{ source_file: "open.csv" }]));
  const { exclude } = parse(buildOverlay(root, "2026-04-30", path.join(root, "mentions.json")));
  assert.ok(exclude.includes("data/altmetric/raw/later.csv"));
  assert.ok(!exclude.includes("data/altmetric/raw/open.csv"));
});

test("historical paths follow their destination's release date and never enter search", t => {
  const { root, write } = fixture(t);
  write("_news/2026-05-01-new.md", "---\ndate: 2026-05-01\nredirect_from: /news/original/\n---\n");
  write("_publications/2024-preprint.md",
    "---\ndate: 2026-05-01\npermalink: /publication/paper\nredirect_from: [/publication/1/old, /publication/earlier]\n---\n");
  const before = siteRoutes(root, "2026-04-30");
  const after = siteRoutes(root, "2026-05-01");
  for (const alias of ["news/original/index.html", "publication/1/old.html", "publication/earlier.html"]) {
    assert.ok(!before.html.includes(alias));
    assert.ok(after.html.includes(alias));
    assert.ok(!after.search.includes(alias));
  }
  for (const alias of ["/news/../", "https://example.org", "/publication/wrong"]) {
    write("_news/2026-05-01-new.md", "---\ndate: 2026-05-01\nredirect_from: " + alias + "\n---\n");
    assert.throws(() => siteRoutes(root, "2026-04-30"), /invalid redirect_from/);
  }
  write("_news/2026-05-01-new.md", "---\ndate: 2026-05-01\nredirect_from: /news/2026-01-01-early/\n---\n");
  assert.throws(() => siteRoutes(root, "2026-04-30"), /duplicate expected HTML route/);
});

test("live probes require the deployed version and sample only released URLs", async t => {
  const { root } = fixture(t);
  const paths = [];
  const get = async url => {
    const { pathname } = new URL(url);
    paths.push(pathname);
    return new Response(pathname === "/deployment-version.txt" ? "expected" : "ok");
  };
  await assert.rejects(verifyDeployment("stale", root, "2026-04-30", get), /deployed revision/);
  assert.deepEqual(paths, ["/deployment-version.txt"]);
  await verifyDeployment("expected", root, "2026-04-30", get);
  assert.ok(paths.includes("/news/2026-01-01-early/"));
  assert.ok(!paths.includes("/publication/old_ID"));
  assert.ok(!paths.includes("/news/2026-05-01-new/"));
  await verifyDeployment("expected", root, "2026-05-01", get);
  assert.ok(paths.includes("/publication/old_ID"));
  assert.ok(paths.includes("/news/2026-05-01-new/"));
  assert.ok(!paths.includes("/news/2025-01-01-draft/"));
  const broken = url => url.endsWith("/tags/") ? new Response("", { status: 404 }) : get(url);
  await assert.rejects(verifyDeployment("expected", root, "2026-05-01", broken), /tags.*HTTP 404/);
});

test("the Charlotte switch changes the deployment marker once without changing routes", t => {
  const { root, write } = fixture(t);
  write("_data/appointments.yml", readFileSync(new URL("../../_data/appointments.yml", import.meta.url)));
  const before = siteRoutes(root, "2027-01-03");
  const launch = siteRoutes(root, "2027-01-04");
  const after = siteRoutes(root, "2027-01-05");
  assert.deepEqual(before.html, launch.html);
  assert.deepEqual(before.search, launch.search);
  assert.notEqual(fingerprint("same", before), fingerprint("same", launch));
  assert.equal(fingerprint("same", launch), fingerprint("same", after));
  for (const [date, expected] of [["03", "michigan"], ["04", "charlotte"], ["05", "charlotte"]]) {
    const overlay = parse(buildOverlay(root, "2027-01-" + date));
    assert.equal(overlay.appointment_id, expected);
    assert.match(overlay.description, expected === "michigan" ? /University of Michigan/ : /UNC Charlotte/);
  }
});

test("invalid or ambiguous profile activation dates cannot silently switch contacts", t => {
  const { root, write } = fixture(t);
  const overlay = () => buildOverlay(root, "2027-01-03");
  write("_data/appointments.yml", "first: {effective_date: 2027-01-04}");
  assert.throws(overlay, /undated baseline/);
  write("_data/appointments.yml", "first: {}\nsecond: {effective_date: 2027-02-30}");
  assert.throws(overlay, /valid YYYY-MM-DD/);
  for (const date of ["2027-01-04", "2027-01-03"]) {
    write("_data/appointments.yml",
      "first: {}\nsecond: {effective_date: 2027-01-04}\nthird: {effective_date: " + date + "}");
    assert.throws(overlay, /must increase/);
  }
});
