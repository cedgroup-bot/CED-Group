import { readFileSync, existsSync } from "node:fs";
import { resolve, extname } from "node:path";

const root = process.cwd();
const html = readFileSync(resolve(root, "index.html"), "utf8");
const errors = [];
const ids = new Set();

for (const match of html.matchAll(/\\bid\\s*=\\s*["']([^"']+)["']/gi)) {
  if (ids.has(match[1])) errors.push(`Duplicate id: ${match[1]}`);
  ids.add(match[1]);
}

for (const match of html.matchAll(/\\bhref\\s*=\\s*["']#([^"']+)["']/gi)) {
  if (!ids.has(match[1])) errors.push(`Broken section link: #${match[1]}`);
}

for (const match of html.matchAll(/<(?:img|input|meta|link|script|source)\\b[^>]*>/gi)) {
  const tag = match[0];
  const name = tag.match(/^<([a-z]+)/i)?.[1]?.toLowerCase();
  if (name === "img" && !/\\balt\\s*=/.test(tag)) errors.push("Image is missing an alt attribute: " + tag.slice(0, 100));
}

for (const match of html.matchAll(/\\b(?:src|href)\\s*=\\s*["']([^"']+)["']/gi)) {
  const value = match[1].trim();
  if (!value || /^(?:https?:|mailto:|tel:|data:|javascript:|#|\\/\\/)/i.test(value)) continue;
  const path = value.split(/[?#]/)[0];
  if (!path) continue;
  const target = resolve(root, path.startsWith("/") ? "." + path : path);
  if (!existsSync(target)) errors.push(`Missing local asset or page: ${value}`);
}

for (const file of ["index.html", "styles.css", "script.js", "favicon.svg", "404.html"]) {
  if (!existsSync(resolve(root, file))) errors.push(`Required site file missing: ${file}`);
}

if (errors.length) {
  console.error("Site validation failed:");
  for (const error of errors) console.error(" - " + error);
  process.exit(1);
}
console.log("Site validation passed: required files, local references, section links, unique IDs, and image alt attributes.");
