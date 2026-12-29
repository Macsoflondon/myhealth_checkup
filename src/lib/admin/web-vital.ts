import { formatInt } from "@/lib/os/format";

/**
 * A Core Web Vital with its unit. Layout shift (CLS) is a score, usually under
 * 1: rounded like the others it always read 0.
 */
export function formatVital(metric: string, value: number): string {
  return metric.toUpperCase() === "CLS"
    ? value.toFixed(3)
    : `${formatInt(Math.round(value))} ms`;
}
