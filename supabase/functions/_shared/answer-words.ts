/**
 * What an HTTP answer means, for a sentence an admin reads: "The page " and
 * these words. No status code: it says nothing to the reader.
 *
 * private.answer_in_words() (migration *_price_sync_queue_and_status) says the same in the
 * database. src/lib/ci/__tests__/answer-words.test.ts holds the two together.
 */
export function answerInWords(status: number): string {
  if ([401, 403].includes(status)) return "refused the request";
  if ([404, 410].includes(status)) return "was not found";
  if ([408, 504, 522, 524, 546].includes(status)) return "took too long";
  if (status === 423) return "was stopped by the freeze on price syncs";
  if (status === 429) return "had too many requests";
  if (status >= 500) return "had a fault";
  if (status >= 400) return "did not accept the request";
  if (status >= 300) return "sent the request to another address";
  return "gave an answer we did not expect";
}
