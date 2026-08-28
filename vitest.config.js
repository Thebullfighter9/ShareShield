"use strict";

/** @type {import("vitest/config").UserConfig} */
module.exports = {
  test: {
    environment: "jsdom",
    globals: true,
    clearMocks: true,
    mockReset: true,
    restoreMocks: true,
    unstubEnvs: true,
    unstubGlobals: true,
  },
};
