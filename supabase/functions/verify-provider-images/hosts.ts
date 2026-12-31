/**
 * Where a provider's picture may be. The address comes from a provider's page,
 * so the host is read from the parsed address, never searched for in its text:
 * "https://other.example/medichecks.com.png" is not Medichecks. A subdomain of
 * a listed host counts.
 */
const PROVIDER_HOSTS: Record<string, readonly string[]> = {
  randox: [
    "randoxhealth.com",
    "randox.com",
    "rdxhealthfrontdoor-hncxg6h5atakbrfz.a03.azurefd.net",
    "stesrhplatforma071.blob.core.windows.net",
  ],
  medichecks: ["medichecks.com", "res.cloudinary.com"],
  "goodbody-clinic": ["goodbodyclinic.com", "cdn.shopify.com"],
  clinilabs: ["clinilabs.co.uk", "cdn.shopify.com"],
  "lola-health": ["lolahealth.com", "lola.health"],
  "london-health-company": ["londonhealthcompany.co.uk", "cdn.shopify.com"],
  "london-medical-laboratory": [
    "londonmedicallaboratory.com",
    "londonmedicallaboratory.co.uk",
    "s3.eu-west-2.amazonaws.com/images.londonmedicallaboratory.co.uk/",
  ],
  "medical-diagnosis": ["medical-diagnosis.co.uk"],
  "sports-blood-tests": ["sportsbloodtests.co.uk"],
};

/** Our own copies, good for every provider. */
const OWN_STORAGE = "clvuioagsgfadynuvodj.supabase.co/storage/";

function matches(url: URL, place: string): boolean {
  const slash = place.indexOf("/");
  if (slash >= 0)
    return (
      url.hostname === place.slice(0, slash) &&
      url.pathname.startsWith(place.slice(slash))
    );
  return url.hostname === place || url.hostname.endsWith(`.${place}`);
}

/** The parsed address when it is a place this provider's pictures may be. */
export function allowedPicture(
  providerId: string,
  address: string,
  base?: URL,
): URL | null {
  let url: URL;
  try {
    url = new URL(address, base);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.port || url.username || url.password)
    return null;
  const places = [
    OWN_STORAGE,
    ...(Object.hasOwn(PROVIDER_HOSTS, providerId)
      ? (PROVIDER_HOSTS[providerId] ?? [])
      : []),
  ];
  return places.some((place) => matches(url, place)) ? url : null;
}
