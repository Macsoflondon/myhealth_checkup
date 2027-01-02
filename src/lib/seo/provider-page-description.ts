/**
 * Title of a provider page, before the brand is added (withBrand in
 * route-head.ts). It names what the page holds: the provider's tests and
 * their prices. The site holds no reviews of its own, so the title does not
 * promise any.
 */
export const providerPageTitle = (providerName: string): string =>
  `${providerName} tests and prices`;

/**
 * Meta description of a provider page. It carries no rating: a search result
 * cannot link to the page that states one, and keeps an old score after the
 * provider has changed it. It says nothing about what a provider holds: the
 * page shows that from the record, and only for a provider the record shows.
 */
export function providerPageDescription(providerName: string): string {
  return `${providerName} private health tests compared. See each test with its price, collection fee, sample options and result time.`;
}
