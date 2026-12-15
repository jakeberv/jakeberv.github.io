import { createHash } from "node:crypto";
import { appendFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { collectionEntries, siteDate, siteRoutes } from "./site-routes.mjs";

const origin = "https://jakeberv.com";

// The same revision can produce different pages when a page or appointment becomes current.
// Publish only a digest, never the names or dates of upcoming entries.
export function fingerprint(sha, routes) {
  if (!sha) throw new Error("Missing GitHub commit SHA");
  return createHash("sha256").update(JSON.stringify([sha, routes.html, routes.search, routes.appointment.id])).digest("hex");
}

export async function needsBuild(expected, get = fetch) {
  try {
    const response = await get(origin + "/deployment-version.txt?expected=" + expected, {
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    return !response.ok || (await response.text()).trim() !== expected;
  } catch (error) {
    console.warn("Cannot confirm live version, rebuilding:", error.message);
    return true;
  }
}

// Opt-in after deployment. Keep network probes out of the artifact tests.
export async function verifyDeployment(version, root, date, get = fetch) {
  if (await needsBuild(version, get)) {
    throw new Error("Cannot confirm the deployed revision, profile and eligible routes.");
  }
  const paths = ["/", "/tags/", "/sitemap.xml", "/feed.xml", "/bifrost/"];
  for (const collection of ["news", "publications"]) {
    const recent = collectionEntries(root, "_" + collection, date)
      .filter(item => item.eligible)
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 2);
    paths.push("/feed/" + collection + ".xml", ...recent.map(item => item.url));
  }
  for (const route of paths) {
    const response = await get(origin + route, {
      cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(10000),
    });
    await response.body?.cancel();
    if (response.status !== 200) throw new Error(route + " returned HTTP " + response.status);
  }
  return paths.length;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL("../", import.meta.url));
  const date = process.env.SITE_DATE || siteDate();
  const version = fingerprint(process.env.GITHUB_SHA, siteRoutes(root, date));
  if (process.argv[2] === "--check") {
    const build = await needsBuild(version);
    console.log(build ? "Deployment needed." : "Live commit, profile and eligible routes are current.");
    appendFileSync(process.env.GITHUB_OUTPUT, "build=" + build + "\n");
  } else if (process.argv[2] === "--verify") {
    const count = await verifyDeployment(version, root, date);
    console.log("Verified the deployment version and " + count + " public URLs.");
  } else if (process.argv[2] === "--write") {
    writeFileSync("_site/deployment-version.txt", version + "\n");
  } else {
    throw new Error("Expected --check, --verify or --write");
  }
}
