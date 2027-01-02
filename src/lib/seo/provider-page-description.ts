/**
 * Title and meta description of a provider page. Neither names a rating or a
 * review: the site holds no reviews, most providers state no score, and a
 * search result cannot link to the page that states one.
 */
export const providerPageTitle = (providerName: string): string =>
  `${providerName} tests and prices | YourHealth Checkup`;

export const providerPageDescription = (providerName: string): string =>
  `Private health tests listed by ${providerName}, with prices, biomarkers, sample collection options, accreditation and typical result times.`;
