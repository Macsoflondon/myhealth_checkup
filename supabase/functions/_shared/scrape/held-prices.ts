// Writes that wait until a run knows whether its prices are in the unit we hold.
//
// A page sync reads one test at a time, so the first page cannot say whether
// its price is right. Every write waits here. When most prices of the run are
// over three times higher or lower than the stored ones (pricesInDoubt), their
// format has changed or we read the wrong amount, and none is written. The
// store feeds are read whole before the first write, so store-sync.ts needs no
// such queue.
//
// Imports nothing from Deno, npm or esm.sh, so Vitest can load it too.
import {
  NEW_PRICE_IN_DOUBT,
  newPriceInDoubt,
  type PricePair,
  priceRefused,
  pricesInDoubt,
} from "./listing-rules.ts";
import type { RunOutcome } from "./run-outcome.ts";

interface HeldWrite {
  write: () => Promise<void>;
  /**
   * Called instead when the prices of the run are in doubt, or with a sentence
   * for a person when only this one is.
   */
  leave?: (why?: string) => void;
}

export class HeldPrices {
  private held: Array<HeldWrite & { refused: string | null }> = [];
  private readonly pairs: PricePair[] = [];
  /** Why no price of this run is written, once settle() has decided. */
  doubt: string | null = null;

  /** Listed tests whose page gave a price. */
  get read(): number {
    return this.pairs.length;
  }

  /**
   * Why a product we do not list waits, or null when it may be added. The tests
   * read so far must not be in doubt, and one that is read beside none is
   * compared with every price we hold for the provider.
   */
  refusesNew(
    price: number,
    catalogue: ReadonlyArray<{ price?: unknown }>,
  ): string | null {
    if (pricesInDoubt(this.pairs))
      return "the prices read in this run are in doubt";
    return newPriceInDoubt(
      price,
      this.read,
      catalogue.map((row) => Number(row.price)),
    )
      ? NEW_PRICE_IN_DOUBT
      : null;
  }

  take(stored: unknown, next: number, held: HeldWrite): void {
    const pair = { held: stored, next };
    this.pairs.push(pair);
    this.held.push({ ...held, refused: priceRefused(pair) });
  }

  /**
   * Runs what waits while nothing read so far is in doubt, so a long run that
   * is cut off has still stored most of its work. The first prices of a run
   * stay until there are this many of them to judge by.
   */
  async release(atLeast: number): Promise<void> {
    if (this.held.length < atLeast || pricesInDoubt(this.pairs)) return;
    await this.run();
  }

  /** Decides, and runs or leaves what still waits. True when it may be written. */
  async settle(outcome: Pick<RunOutcome, "problem">): Promise<boolean> {
    this.doubt = pricesInDoubt(this.pairs);
    if (!this.doubt) {
      await this.run();
      return true;
    }
    outcome.problem({ message: this.doubt });
    for (const { leave } of this.held) leave?.();
    this.held = [];
    return false;
  }

  private async run(): Promise<void> {
    const { held } = this;
    this.held = [];
    for (const { write, leave, refused } of held)
      if (refused) leave?.(refused);
      else await write();
  }
}
