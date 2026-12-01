// Post-export HTML fix-ups for the web build.
//
// Expo Router's app/+html.tsx is only honoured for static/server
// web output; this app ships web.output "single" (SPA), where the
// generated index.html comes from the default template and never
// picks up the apple-touch-icon link. Without that link iOS shows
// a generic letter tile for the Home Screen / app-switcher icon.
// This script injects the link into dist/index.html after export.
// It is idempotent and runs as part of deploy:prepare.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const indexPath = path.join(root, "dist", "index.html");
const LINK = '<link rel="apple-touch-icon" href="/apple-touch-icon.png" />';

let html = fs.readFileSync(indexPath, "utf8");
if (html.includes("apple-touch-icon")) {
  console.log("inject-web-html: apple-touch-icon link already present, skipping");
} else if (!html.includes("</head>")) {
  throw new Error("inject-web-html: dist/index.html has no </head> to inject into");
} else {
  html = html.replace("</head>", `  ${LINK}</head>`);
  fs.writeFileSync(indexPath, html);
  console.log("inject-web-html: apple-touch-icon link injected into dist/index.html");
}
