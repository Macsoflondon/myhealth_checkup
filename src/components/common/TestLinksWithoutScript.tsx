import { baseTestId } from "@/lib/collectionVariants";
import { getTestDetailUrl } from "@/utils/providerRoutes";

interface LinkedTest {
  id: string | number;
  providerId: string;
  name: string;
}

/**
 * A listing shows its first tests and adds the rest with a script. Without
 * one this list still leads to every other test: a name and a link each,
 * which costs far less than a card.
 */
export function TestLinksWithoutScript({
  tests,
  title = "More tests",
}: {
  tests: readonly LinkedTest[];
  title?: string;
}) {
  if (tests.length === 0) return null;
  // A test sold two ways has two cards and one page.
  const pages = new Map(
    tests.map((test) => [baseTestId(String(test.id)), test]),
  );
  return (
    <noscript>
      <h2>{title}</h2>
      <ul>
        {[...pages].map(([id, test]) => (
          <li key={id}>
            <a href={getTestDetailUrl(test.providerId, id)}>{test.name}</a>
          </li>
        ))}
      </ul>
    </noscript>
  );
}
