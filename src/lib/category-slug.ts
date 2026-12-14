/**
 * Category values arrive from URL paths and query strings. Only a lower-case
 * slug may reach a database filter string: anything else (commas, dots,
 * parentheses, percent signs, spaces) is treated as an unknown category so
 * it can never add or change filter conditions.
 */
const CATEGORY_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const CATEGORY_SLUG_MAX_LENGTH = 50;

export const isSafeCategorySlug = (value: unknown): value is string =>
  typeof value === "string" &&
  value.length <= CATEGORY_SLUG_MAX_LENGTH &&
  CATEGORY_SLUG_PATTERN.test(value);
