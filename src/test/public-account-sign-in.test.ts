import { describe, expect, it } from "vitest";
import { isRedirect } from "@tanstack/react-router";
import { Route } from "@/routes/auth";

describe("public account sign-in withdrawn for launch", () => {
  it("redirects public sign-in URLs to the existing admin login without mounting registration", () => {
    expect.assertions(4);
    const guard = Route.options.beforeLoad;
    if (!guard) throw new Error("The public sign-in route must have a guard");
    try {
      guard({} as NonNullable<Parameters<typeof guard>[0]>);
    } catch (error) {
      expect(isRedirect(error)).toBe(true);
      if (!isRedirect(error)) throw error;
      expect(error.options.to).toBe("/admin/login");
      expect(error.options.replace).toBe(true);
      expect(Route.options.component).toBeUndefined();
    }
  });
});
