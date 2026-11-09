import type { DocumentModule } from "@/types";

export interface ModuleBadgeConfig {
  label: string;
  className: string;
}

export const MODULE_BADGE_MAP: Record<DocumentModule, ModuleBadgeConfig> = {
  program: {
    label: "PROGRAM",
    className: "bg-[#88AE41]/10 text-[#366B14] border-[#88AE41]/30",
  },
  knowledge_center: {
    label: "KNOWLEDGE CENTER",
    className: "bg-sky-50 text-sky-800 border-sky-200",
  },
  sop: {
    label: "SOP & GUIDELINES",
    className: "bg-amber-50 text-amber-800 border-amber-200",
  },
};

export function getModuleBadgeConfig(
  moduleKey?: DocumentModule | string | null
): ModuleBadgeConfig {
  if (moduleKey && moduleKey in MODULE_BADGE_MAP) {
    return MODULE_BADGE_MAP[moduleKey as DocumentModule];
  }

  return {
    label: "DOKUMEN",
    className: "bg-gray-100 text-gray-700 border-gray-200",
  };
}

/**
 * Converts a raw cosine similarity score (0..1) into a display percentage (1..100).
 * - Returns null for non-number, NaN, non-finite, or <= 0 scores.
 * - Uses ceiling rounding with floating-point precision normalization so any
 *   positive score > 0 displays at least 1% and never 0%.
 */
export function formatRelevancePercentage(
  score?: number | null
): number | null {
  if (typeof score !== "number" || !Number.isFinite(score) || score <= 0) {
    return null;
  }

  const normalizedPercentage = Number((score * 100).toPrecision(12));
  if (!Number.isFinite(normalizedPercentage) || normalizedPercentage <= 0) {
    return 1;
  }

  return Math.min(100, Math.max(1, Math.ceil(normalizedPercentage)));
}

