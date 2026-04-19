import { loadEnvConfig } from "@next/env";
import type { NextConfig } from "next";
import path from "path";
import { fileURLToPath } from "url";

const thisDir = path.dirname(fileURLToPath(import.meta.url));
const monorepoRoot = path.resolve(thisDir, "..", "..");

// Next only auto-loads `.env*` from `apps/web/`; load repo-root env the same way Next does internally.
const dev = process.env.NODE_ENV !== "production";
loadEnvConfig(monorepoRoot, dev, undefined, true);

const nextConfig: NextConfig = {
  transpilePackages: ["@trachun/shared"],
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;
