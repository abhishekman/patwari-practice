import { defineConfig } from "@trigger.dev/sdk";
import { aptGet } from "@trigger.dev/build/extensions/core";

/**
 * Trigger.dev runs the long PDF/OCR jobs from src/trigger/ in a container with the
 * system tools the extractor needs. Same repository, same code; deploy with
 * `npm run trigger:deploy` (or the GitHub Action in .github/workflows/trigger.yml).
 */
export default defineConfig({
  project: process.env.TRIGGER_PROJECT_REF ?? "proj_replace_me",
  dirs: ["./src/trigger"],
  runtime: "node",
  maxDuration: 60 * 60 * 6,
  build: {
    extensions: [aptGet({ packages: ["poppler-utils", "tesseract-ocr", "tesseract-ocr-hin", "tesseract-ocr-eng"] })],
  },
});
