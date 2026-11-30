import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { getOpenApiYaml } from "../functions/src/app";

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUTPUT_PATH = resolve(__dirname, "../openapi/boxwise-v1.openapi.yaml");

const checkOnly = process.argv.includes("--check");
const generated = getOpenApiYaml();

if (checkOnly) {
  let existing = "";
  try {
    existing = readFileSync(OUTPUT_PATH, "utf8");
  } catch {
    console.error(`Missing OpenAPI file at ${OUTPUT_PATH}. Run: npm run openapi:generate`);
    process.exit(1);
  }
  if (existing !== generated) {
    console.error(
      `OpenAPI drift detected in ${OUTPUT_PATH}. Run 'npm run openapi:generate' and commit the updated YAML.`,
    );
    process.exit(1);
  }
  console.log(`OpenAPI spec matches ${OUTPUT_PATH}`);
} else {
  mkdirSync(dirname(OUTPUT_PATH), { recursive: true });
  writeFileSync(OUTPUT_PATH, generated, "utf8");
  console.log(`Generated ${OUTPUT_PATH}`);
}
