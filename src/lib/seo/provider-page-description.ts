/**
 * Meta description of a provider page. It carries no rating: a search result
 * cannot link to the page that states one, and keeps an old score after the
 * provider has changed it.
 */
export function providerPageDescription(providerName: string): string {
  return `${providerName} private health tests reviewed and compared. Browse the full test range, prices, accreditations and turnaround times.`;
}
