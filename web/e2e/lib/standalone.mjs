import { cpSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const WEB_ROOT = fileURLToPath(new URL("../../", import.meta.url));
export const standaloneServerPath = join(WEB_ROOT, ".next", "standalone", "server.js");

/** Prepare the exact Next.js standalone runtime used by production deployment. */
export function prepareStandaloneAssets() {
  if (!existsSync(standaloneServerPath)) {
    throw new Error("Next.js standalone server is missing: " + standaloneServerPath + "; run npm run build first.");
  }
  const standaloneRoot = join(WEB_ROOT, ".next", "standalone");
  const staticSource = join(WEB_ROOT, ".next", "static");
  const staticTarget = join(standaloneRoot, ".next", "static");
  if (existsSync(staticSource) && !existsSync(staticTarget)) {
    mkdirSync(dirname(staticTarget), { recursive: true });
    cpSync(staticSource, staticTarget, { recursive: true });
  }
  const publicSource = join(WEB_ROOT, "public");
  const publicTarget = join(standaloneRoot, "public");
  if (existsSync(publicSource) && !existsSync(publicTarget)) {
    cpSync(publicSource, publicTarget, { recursive: true });
  }
  return standaloneServerPath;
}
