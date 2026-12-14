// Review items are differences a person may want to look at (a provider
// stating one biomarker count while its page lists another, or a page list
// that differs from the stored list). They are not failures: the run still
// counts as a success, so they live in scrape_runs.metadata, never in errors.
//
// Imports nothing, so it can be unit-tested anywhere.

export const MAX_REVIEW_ITEMS = 50;

export interface ReviewItem {
  url?: string;
  message: string;
}

export class ReviewItems {
  private readonly items: ReviewItem[] = [];
  private total = 0;

  add(item: ReviewItem | string): void {
    this.total++;
    if (this.items.length < MAX_REVIEW_ITEMS)
      this.items.push(typeof item === "string" ? { message: item } : item);
  }

  get count(): number {
    return this.total;
  }

  /** Merge into scrape_runs.metadata: at most 50 items plus the full count. */
  metadata(): { review_items: ReviewItem[]; review_count: number } {
    return { review_items: [...this.items], review_count: this.total };
  }
}

/** Run status from real failures only. Review items never make a run partial. */
export const statusFromErrors = (errorCount: number): "success" | "partial" =>
  errorCount > 0 ? "partial" : "success";
