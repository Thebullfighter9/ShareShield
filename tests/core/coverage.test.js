import { describe, expect, it } from "vitest";

import {
  COVERAGE_STATUS,
  COVERAGE_STATUSES,
  normalizeCoverageStatus,
  reduceCoverage,
  summarizeCoverage,
} from "../../src/core/coverage.js";

describe("coverage status normalization", () => {
  it("uses the complete honest status vocabulary", () => {
    expect(COVERAGE_STATUSES).toEqual([
      "Protected",
      "Partially protected",
      "Not present",
      "Unsupported",
      "Disabled",
      "Error",
    ]);
    expect(normalizeCoverageStatus(" protected ")).toBe(COVERAGE_STATUS.PROTECTED);
    expect(normalizeCoverageStatus({ status: "UNSUPPORTED" })).toBe(COVERAGE_STATUS.UNSUPPORTED);
  });

  it("turns malformed observations into Error rather than Protected", () => {
    expect(normalizeCoverageStatus(undefined)).toBe(COVERAGE_STATUS.ERROR);
    expect(normalizeCoverageStatus("enabled")).toBe(COVERAGE_STATUS.ERROR);
    expect(normalizeCoverageStatus({ protected: true })).toBe(COVERAGE_STATUS.ERROR);
  });
});

describe("reduceCoverage", () => {
  it("never infers protection merely from an enabled setting", () => {
    expect(reduceCoverage([], { enabled: true })).toBe(COVERAGE_STATUS.NOT_PRESENT);
    expect(reduceCoverage(undefined, { enabled: true })).toBe(COVERAGE_STATUS.NOT_PRESENT);
    expect(reduceCoverage([], { enabled: false })).toBe(COVERAGE_STATUS.DISABLED);
  });

  it("requires every observation to be protected for Protected", () => {
    expect(reduceCoverage(["Protected", "Protected"])).toBe(COVERAGE_STATUS.PROTECTED);
    expect(reduceCoverage(["Protected", "Not present"])).toBe(COVERAGE_STATUS.PARTIALLY_PROTECTED);
    expect(reduceCoverage(["Not present", "Not present"])).toBe(COVERAGE_STATUS.NOT_PRESENT);
  });

  it("reports mixed or explicit partial results honestly", () => {
    expect(reduceCoverage(["Protected", "Error"])).toBe(COVERAGE_STATUS.PARTIALLY_PROTECTED);
    expect(reduceCoverage(["Protected", "Unsupported"])).toBe(COVERAGE_STATUS.PARTIALLY_PROTECTED);
    expect(reduceCoverage(["Partially protected"])).toBe(COVERAGE_STATUS.PARTIALLY_PROTECTED);
  });

  it("preserves useful failure status when nothing was protected", () => {
    expect(reduceCoverage(["Error", "Unsupported"])).toBe(COVERAGE_STATUS.ERROR);
    expect(reduceCoverage(["Unsupported", "Disabled"])).toBe(COVERAGE_STATUS.UNSUPPORTED);
    expect(reduceCoverage(["Disabled", "Not present"])).toBe(COVERAGE_STATUS.DISABLED);
  });
});

describe("summarizeCoverage", () => {
  it("normalizes per-surface statuses, counts them, and reduces an overall status", () => {
    const summary = summarizeCoverage({
      identities: "Protected",
      messages: { status: "unsupported" },
      media: "an invented success state",
    });

    expect(summary.statuses).toEqual({
      identities: "Protected",
      messages: "Unsupported",
      media: "Error",
    });
    expect(summary.counts.Protected).toBe(1);
    expect(summary.counts.Unsupported).toBe(1);
    expect(summary.counts.Error).toBe(1);
    expect(summary.overall).toBe(COVERAGE_STATUS.PARTIALLY_PROTECTED);
  });

  it("reports an empty report as Not present", () => {
    expect(summarizeCoverage({}).overall).toBe(COVERAGE_STATUS.NOT_PRESENT);
  });
});
