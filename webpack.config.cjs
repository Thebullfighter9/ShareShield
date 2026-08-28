"use strict";

const path = require("node:path");
const webpack = require("webpack");

const packageJson = require("./package.json");
const metadata = require("./src/meta.json");

const metadataFields = [
  ["name", metadata.name],
  ["author", metadata.author],
  ["version", packageJson.version],
  ["description", metadata.description],
];

const metadataBanner = [
  "/**",
  ...metadataFields.map(([key, value]) => ` * @${key} ${String(value).replace(/[\r\n]+/g, " ")}`),
  " */",
].join("\n");

module.exports = {
  mode: "production",
  target: "node",
  entry: path.resolve(__dirname, "src/index.js"),
  devtool: false,
  output: {
    path: path.resolve(__dirname, "dist"),
    filename: "ShareShield.plugin.js",
    library: {
      type: "commonjs2",
      export: "default",
    },
    compareBeforeEmit: true,
  },
  module: {
    rules: [
      {
        test: /\.css$/i,
        type: "asset/source",
      },
    ],
  },
  optimization: {
    concatenateModules: false,
    minimize: false,
    moduleIds: "named",
  },
  plugins: [
    new webpack.BannerPlugin({
      banner: metadataBanner,
      raw: true,
      entryOnly: true,
    }),
  ],
  performance: {
    hints: false,
  },
  stats: "errors-warnings",
};
