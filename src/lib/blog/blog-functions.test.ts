import { afterEach, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({ handler: (run: () => unknown) => run }),
}));
import { getAggregatedBlogArticles } from "./blog.functions";

afterEach(() => vi.unstubAllEnvs());

it("a server with no database address fails the read: it has not found no articles", async () => {
  vi.stubEnv("SUPABASE_URL", "");
  await expect(getAggregatedBlogArticles()).rejects.toThrow("cannot be read");
});
