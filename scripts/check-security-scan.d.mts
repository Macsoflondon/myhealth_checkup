export function judgeScan(
  scan: unknown,
  rows: unknown,
  accepted: Record<string, string>,
): { problems: string[]; gone: string[] };
