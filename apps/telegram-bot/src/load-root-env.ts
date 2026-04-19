import { config } from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

/** Repo root `.env` — same file Next.js loads via `apps/web/next.config.ts`. */
const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../../..");
config({ path: path.join(repoRoot, ".env") });
