/**
 * True for a full web address (http or https). An address from a stored row
 * is only ever put in a link after this: a `javascript:` or `data:` address
 * would run in the page.
 */
export function isWebAddress(url: string | null | undefined): url is string {
  if (!url) return false;
  try {
    const { protocol } = new URL(url);
    return protocol === "https:" || protocol === "http:";
  } catch {
    return false;
  }
}
