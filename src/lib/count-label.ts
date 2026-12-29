/** "1 biomarker", "12 biomarkers", "1,204 biomarkers". */
export const countLabel = (
  count: number,
  singular: string,
  plural = `${singular}s`,
): string =>
  `${count.toLocaleString("en-GB")} ${count === 1 ? singular : plural}`;
