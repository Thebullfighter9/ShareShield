"use strict";

const fs = require("node:fs");
const path = require("node:path");

const distributionPath = path.resolve(__dirname, "..", "dist", "ShareShield.plugin.js");
const requiredMetadata = ["name", "author", "version", "description"];

if (!fs.existsSync(distributionPath)) {
  console.error("Distribution verification failed: dist/ShareShield.plugin.js does not exist.");
  process.exitCode = 1;
} else {
  const source = fs.readFileSync(distributionPath, "utf8");
  const failures = [];

  if (!source.startsWith("/**")) {
    failures.push("the metadata block is not the first content in the file");
  }

  for (const field of requiredMetadata) {
    if (!new RegExp(`^ \\* @${field} \\S`, "m").test(source)) {
      failures.push(`metadata is missing @${field}`);
    }
  }

  if (!source.includes("module.exports")) {
    failures.push("the bundle does not contain a CommonJS module export");
  }

  if (/sourceMappingURL\s*=/.test(source)) {
    failures.push("the bundle contains a source map reference");
  }

  if (failures.length > 0) {
    console.error("Distribution verification failed:");
    for (const failure of failures) console.error(`- ${failure}`);
    process.exitCode = 1;
  } else {
    console.log("Distribution metadata and CommonJS packaging checks passed.");
  }
}
