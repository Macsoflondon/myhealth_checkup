export function sqlStatements(
  sql: string,
): { text: string; strings: string[]; bodies: string[] }[];
