import { cn } from "@/lib/utils";
import {
  otherRoutes,
  priceHeadline,
  routePriceText,
  type PricedTest,
} from "@/lib/collection-routes";

interface RoutePricesProps {
  test: PricedTest;
  priceClassName?: string;
}

/** A table cell's prices: the cheapest collection route, named, then the rest. */
export const RoutePrices = ({ test, priceClassName }: RoutePricesProps) => {
  const headline = priceHeadline(test);
  return (
    <>
      <span className={cn("block font-bold", priceClassName)}>
        {headline.text}
      </span>
      <span className="block text-xs font-medium">{headline.label}</span>
      {headline.note && (
        <span className="block text-xs text-muted-foreground">
          {headline.note}
        </span>
      )}
      {otherRoutes(test).map((offer) => (
        <span key={offer.route} className="mt-1 block text-xs">
          <strong>{routePriceText(offer)}</strong> {offer.label}
        </span>
      ))}
    </>
  );
};
