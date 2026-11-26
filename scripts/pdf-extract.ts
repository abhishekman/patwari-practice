/**
 * Local bulk extraction (step 1 of the offline import), using the same code as the
 * background job. Writes one JSON file per page so it can resume after interruption.
 *
 *   npx tsx scripts/pdf-extract.ts <file.pdf> <outDir> [--from 1] [--to N] [--concurrency 2]
 */
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { cpus } from "node:os";
import path from "node:path";
import { extractPage, getPageCount } from "../src/lib/pdf/extract";

function arg(name: string, fallback?: number) {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? Number(process.argv[i + 1]) : fallback;
}

async function main() {
  const [pdf, outDir] = process.argv.slice(2);
  if (!pdf || !outDir) throw new Error("usage: pdf-extract.ts <file.pdf> <outDir>");
  await mkdir(outDir, { recursive: true });
  const total = await getPageCount(pdf);
  const from = arg("from", 1)!;
  const to = Math.min(arg("to", total)!, total);
  const concurrency = arg("concurrency", cpus().length)!;

  const queue: number[] = [];
  for (let p = from; p <= to; p++) {
    if (!existsSync(path.join(outDir, `${String(p).padStart(5, "0")}.json`))) queue.push(p);
  }
  console.log(`Pages ${from}-${to}: ${queue.length} to extract (${concurrency} workers)`);
  let done = 0;
  const started = Date.now();
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      for (let p = queue.shift(); p !== undefined; p = queue.shift()) {
        try {
          const page = await extractPage(pdf, p);
          await writeFile(path.join(outDir, `${String(p).padStart(5, "0")}.json`), JSON.stringify(page));
        } catch (e) {
          console.error(`page ${p} failed:`, (e as Error).message);
        }
        if (++done % 25 === 0) {
          const rate = (Date.now() - started) / done / 1000;
          console.log(`${done} pages · ${rate.toFixed(1)}s/page · ~${Math.round((queue.length * rate) / 60)} min left`);
        }
      }
    }),
  );
  console.log("done");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
