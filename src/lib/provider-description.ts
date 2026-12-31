/** A stated description longer than this shows its opening and folds the rest. */
const LEAD_LENGTH = 500;
/** A paragraph the provider's feed ran together is broken near this length. */
const PARAGRAPH_LENGTH = 450;

/** Breaks one run of text after whole sentences. No word is changed. */
function breakAtSentences(text: string): string[] {
  if (text.length <= LEAD_LENGTH) return [text];
  const sentences = text.split(/(?<=[.!?])\s+(?=[A-Z0-9"“‘'(£])/);
  const out: string[] = [];
  let current = "";
  for (const sentence of sentences) {
    if (current && current.length + sentence.length > PARAGRAPH_LENGTH) {
      out.push(current);
      current = sentence;
    } else {
      current = current ? `${current} ${sentence}` : sentence;
    }
  }
  if (current) out.push(current);
  return out;
}

/**
 * The provider's description laid out as an opening and the rest. The words
 * are the provider's own, all of them, in their order: only line breaks are
 * added. The page used to print up to 4,000 characters as one paragraph above
 * the picture and the price.
 */
export function layOutDescription(text: string | null | undefined): {
  lead: string | null;
  rest: string[];
} {
  const paragraphs = (text ?? "")
    .split(/\s*\n\s*/)
    .map((line) => line.trim())
    .filter(Boolean)
    .flatMap(breakAtSentences);
  const [lead = null, ...rest] = paragraphs;
  return { lead, rest };
}
