/**
 * Who runs the site, as on the Companies House record for company 16589056
 * (owner, 02/01/2027). Pages, emails and structured data read it from here;
 * src/lib/ci/__tests__/policy-pages.test.tsx fails for a shortened address.
 */
export const COMPANY = {
  name: "YOURHEALTH CHECKUP LTD",
  number: "16589056",
  registeredOffice: "Flat 2, 369 Clapham Road, London, England, SW9 9BT",
  /** Not on the Companies House record: the number the fair trading page gives. */
  telephone: "07776330508",
  address: {
    "@type": "PostalAddress",
    streetAddress: "Flat 2, 369 Clapham Road",
    addressLocality: "London",
    postalCode: "SW9 9BT",
    addressCountry: "GB",
  },
} as const;

/** The details the law asks a company to put in its business emails. */
export const COMPANY_LINE = `${COMPANY.name}. Registered in England and Wales, company number ${COMPANY.number}. Registered office: ${COMPANY.registeredOffice}.`;
