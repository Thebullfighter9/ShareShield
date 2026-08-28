"use strict";

const fs = require("node:fs");
const path = require("node:path");

const projectRoot = path.resolve(__dirname, "..");
const sourceRoot = path.join(projectRoot, "src");
const distributionRoot = path.join(projectRoot, "dist");
const expectedDistribution = path.join(distributionRoot, "ShareShield.plugin.js");
const runtimeExtensions = new Set([".cjs", ".css", ".js", ".json", ".jsx", ".map", ".mjs"]);

const rules = [
  {
    id: "token-access",
    expression:
      /(?:\.\s*(?:authToken|token)\b|\[\s*["'](?:authToken|token)["']\s*\]|\bgetToken\s*\(|(?:["'](?:authToken|token)["']|\b(?:authToken|token))\s*:)/i,
  },
  {
    id: "authorization-access",
    expression:
      /(?:\.\s*authorization\b|\[\s*["']authorization["']\s*\]|(?:get|set|has|delete)\s*\(\s*["']authorization["']|(?:["']authorization["']|\bauthorization)\s*:)/i,
  },
  {
    id: "document-cookie",
    expression: /\bdocument\s*(?:\.\s*cookie\b|\[\s*["']cookie["']\s*\])/i,
  },
  {
    id: "network-api",
    expression:
      /(?:\bfetch\s*\(|\.\s*fetch\s*\(|\[\s*["']fetch["']\s*\]\s*\(|\bXMLHttpRequest\b|\bWebSocket\b|\bEventSource\b|\bsendBeacon\s*\()/,
  },
  {
    id: "network-module",
    expression: /(?:require\s*\(\s*["'](?:node:)?https?["']\s*\)|from\s*["'](?:node:)?https?["'])/,
  },
  {
    id: "eval",
    expression: /(?:\beval\s*(?:\?\.)?\s*\(|\[\s*["']eval["']\s*\]\s*\()/,
  },
  {
    id: "new-function",
    expression: /\bnew\s+Function\s*\(/,
  },
  {
    id: "child-process",
    expression: /\bchild_process\b/,
  },
  {
    id: "bdapi-net",
    expression: /\bBdApi\s*(?:\.\s*Net\b|\[\s*["']Net["']\s*\])/,
  },
  {
    id: "remote-script",
    expression:
      /(?:createElement\s*\(\s*["']script["']|<script\b|@require\s+https?:\/\/|(?:src|href)\s*=\s*["']https?:\/\/|import\s*\(\s*["']https?:\/\/)/i,
  },
  {
    id: "source-map-reference",
    expression: /[#@]\s*sourceMappingURL\s*=/,
  },
];

function collectFiles(root) {
  if (!fs.existsSync(root)) return [];

  const files = [];
  const pending = [root];

  while (pending.length > 0) {
    const current = pending.pop();

    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const absolutePath = path.join(current, entry.name);

      if (entry.isDirectory()) {
        pending.push(absolutePath);
        continue;
      }

      if (entry.isFile() && runtimeExtensions.has(path.extname(entry.name).toLowerCase())) {
        files.push(absolutePath);
      }
    }
  }

  return files.sort();
}

function getLineNumber(source, index) {
  return source.slice(0, index).split("\n").length;
}

const failures = [];

if (!fs.existsSync(sourceRoot)) {
  failures.push({ file: "src", line: 1, rule: "missing-runtime-source" });
}

if (!fs.existsSync(expectedDistribution)) {
  failures.push({
    file: "dist/ShareShield.plugin.js",
    line: 1,
    rule: "missing-distribution-build",
  });
}

const runtimeFiles = [...collectFiles(sourceRoot), ...collectFiles(distributionRoot)];

for (const filePath of runtimeFiles) {
  const relativePath = path.relative(projectRoot, filePath).replaceAll(path.sep, "/");

  if (path.extname(filePath).toLowerCase() === ".map") {
    failures.push({ file: relativePath, line: 1, rule: "source-map-artifact" });
    continue;
  }

  const source = fs.readFileSync(filePath, "utf8");

  for (const rule of rules) {
    const match = rule.expression.exec(source);
    if (!match) continue;

    failures.push({
      file: relativePath,
      line: getLineNumber(source, match.index),
      rule: rule.id,
    });
  }
}

if (failures.length > 0) {
  console.error("Privacy audit failed:");
  for (const failure of failures) {
    console.error(`- ${failure.file}:${failure.line} [${failure.rule}]`);
  }
  process.exitCode = 1;
} else {
  console.log(
    `Privacy audit checked ${runtimeFiles.length} runtime files and found no configured forbidden patterns.`,
  );
  console.log("This audit is a guardrail, not proof of security or complete visual protection.");
}
