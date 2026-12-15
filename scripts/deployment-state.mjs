import { createHash } from "node:crypto";
import { appendFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { siteRoutes } from "./site-routes.mjs";

// The same revision can produce different pages when a publication date arrives.
// Publish only a digest, never the names or dates of upcoming entries.
export function fingerprint(sha, routes) {
  if (!sha) throw new Error("Missing GitHub commit SHA");
  return createHash("sha256").update(JSON.stringify([sha, routes.html, routes.search])).digest("hex");
}

export async function needsBuild(expected, get = fetch) {
  try {
    const response = await get("https://jakeberv.com/deployment-version.txt?expected=" + expected, {
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    return !response.ok || (await response.text()).trim() !== expected;
  } catch (error) {
    console.warn("Cannot confirm live version, rebuilding:", error.message);
    return true;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const version = fingerprint(process.env.GITHUB_SHA, siteRoutes());
  if (process.argv[2] === "--check") {
    const build = await needsBuild(version);
    console.log(build ? "Deployment needed." : "Live commit and eligible routes are current.");
    appendFileSync(process.env.GITHUB_OUTPUT, "build=" + build + "\n");
  } else if (process.argv[2] === "--write") {
    writeFileSync("_site/deployment-version.txt", version + "\n");
  } else {
    throw new Error("Expected --check or --write");
  }
}
