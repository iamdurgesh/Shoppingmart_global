import { build } from "esbuild";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { join } from "node:path";

// Keep bundled test files inside the project so Node resolves installed packages.
await mkdir(".angular", { recursive: true });
const directory = await mkdtemp(".angular/client-tests-");
try {
  const outfile = join(directory, "quote-form.test.mjs");
  await build({
    entryPoints: ["tests/quote-form.test.ts"],
    outfile,
    bundle: true,
    platform: "node",
    format: "esm",
    packages: "external",
  });
  const result = spawnSync(process.execPath, ["--test", outfile], { stdio: "inherit" });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} finally {
  await rm(directory, { recursive: true, force: true });
}
