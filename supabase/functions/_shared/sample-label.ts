// unified_provider_tests.sample_type is a token (venous, capillary, ...), so
// readers and Claude get a label. capillary is the QuickDraw home device,
// never a blood draw. Mirrors src/lib/sampleType.ts.
const SAMPLE_LABELS: Record<string, string> = {
  venous: "Venous blood draw",
  finger_prick: "Finger-prick",
  capillary: "QuickDraw upper-arm device (no finger-prick)",
  saliva: "Saliva",
  stool: "Stool sample",
  nail: "Nail clipping",
  urine: "Urine",
  urine_or_swab: "Urine or swab",
  buccal_swab: "Cheek swab",
  multiple: "Multiple sample types",
};

export function sampleTypeLabel(raw: string | null): string {
  const token = (raw ?? "").trim();
  return token ? (SAMPLE_LABELS[token.toLowerCase()] ?? token) : "Not stated";
}
