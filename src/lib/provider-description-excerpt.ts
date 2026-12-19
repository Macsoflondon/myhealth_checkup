/** Complete opening sentences only; never rewrites or generates provider copy. */
export const providerDescriptionExcerpt = (
  description: string | null | undefined,
): string => {
  const full = description?.trim() ?? "";
  if (!full) return "";
  const sentences = Array.from(
    new Intl.Segmenter("en-GB", { granularity: "sentence" }).segment(full),
    ({ segment }) => segment,
  );
  const first = sentences[0] ?? full;
  const second = sentences[1] ?? "";
  return (
    second && first.length + second.length <= 320 ? first + second : first
  ).trim();
};
