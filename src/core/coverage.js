export const COVERAGE_STATUS = Object.freeze({
  PROTECTED: "Protected",
  PARTIALLY_PROTECTED: "Partially protected",
  NOT_PRESENT: "Not present",
  UNSUPPORTED: "Unsupported",
  DISABLED: "Disabled",
  ERROR: "Error",
});

export const COVERAGE_STATUSES = Object.freeze(Object.values(COVERAGE_STATUS));

const NORMALIZED_STATUS = new Map(
  COVERAGE_STATUSES.map((status) => [status.toLowerCase(), status]),
);

export function normalizeCoverageStatus(value) {
  const candidate =
    typeof value === "string"
      ? value
      : value !== null && typeof value === "object"
        ? value.status
        : undefined;

  if (typeof candidate !== "string") return COVERAGE_STATUS.ERROR;
  return NORMALIZED_STATUS.get(candidate.trim().toLowerCase()) ?? COVERAGE_STATUS.ERROR;
}

function observationList(observations) {
  if (observations === undefined || observations === null) return [];
  return Array.isArray(observations) ? observations : [observations];
}

/**
 * Reduces observed surface outcomes. An enabled setting is never treated as
 * evidence that a surface was actually protected.
 */
export function reduceCoverage(observations, { enabled = true } = {}) {
  if (!enabled) return COVERAGE_STATUS.DISABLED;

  const statuses = observationList(observations).map(normalizeCoverageStatus);
  if (statuses.length === 0) return COVERAGE_STATUS.NOT_PRESENT;

  const presentStatuses = statuses.filter((status) => status !== COVERAGE_STATUS.NOT_PRESENT);
  if (presentStatuses.length === 0) return COVERAGE_STATUS.NOT_PRESENT;

  if (presentStatuses.includes(COVERAGE_STATUS.PARTIALLY_PROTECTED)) {
    return COVERAGE_STATUS.PARTIALLY_PROTECTED;
  }

  const protectedCount = presentStatuses.filter(
    (status) => status === COVERAGE_STATUS.PROTECTED,
  ).length;
  if (protectedCount === presentStatuses.length) return COVERAGE_STATUS.PROTECTED;
  if (protectedCount > 0) return COVERAGE_STATUS.PARTIALLY_PROTECTED;

  if (presentStatuses.includes(COVERAGE_STATUS.ERROR)) return COVERAGE_STATUS.ERROR;
  if (presentStatuses.includes(COVERAGE_STATUS.UNSUPPORTED)) return COVERAGE_STATUS.UNSUPPORTED;
  if (presentStatuses.includes(COVERAGE_STATUS.DISABLED)) return COVERAGE_STATUS.DISABLED;
  return COVERAGE_STATUS.NOT_PRESENT;
}

export function summarizeCoverage(report) {
  const entries =
    report !== null && typeof report === "object"
      ? Array.isArray(report)
        ? report.map((status, index) => [String(index), status])
        : Object.entries(report)
      : [];
  const statuses = Object.fromEntries(
    entries.map(([surface, status]) => [surface, normalizeCoverageStatus(status)]),
  );
  const counts = Object.fromEntries(COVERAGE_STATUSES.map((status) => [status, 0]));

  for (const status of Object.values(statuses)) counts[status] += 1;

  return {
    overall: reduceCoverage(Object.values(statuses)),
    counts,
    statuses,
  };
}
