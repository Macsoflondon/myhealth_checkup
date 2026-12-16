import { describe, expect, it } from "vitest";
import { isPageMethodAllowed, methodNotAllowedResponse } from "./page-methods";

describe("page route methods", () => {
  it("allows GET and HEAD on pages", () => {
    expect(isPageMethodAllowed("GET", "/", "router")).toBe(true);
    expect(isPageMethodAllowed("head", "/tests/cancer", "router")).toBe(true);
  });

  it.each(["PUT", "DELETE", "POST", "PATCH", "OPTIONS", "TRACE"])(
    "refuses %s on a page route",
    (method) => {
      expect(isPageMethodAllowed(method, "/", "router")).toBe(false);
      expect(isPageMethodAllowed(method, "/wellness", "router")).toBe(false);
      expect(isPageMethodAllowed(method, "/apiary", "router")).toBe(false);
    },
  );

  it("leaves /api routes and server functions as they are", () => {
    expect(
      isPageMethodAllowed("POST", "/api/public/quiz-event", "router"),
    ).toBe(true);
    expect(
      isPageMethodAllowed("DELETE", "/api/public/quiz-event", "router"),
    ).toBe(true);
    expect(isPageMethodAllowed("POST", "/_serverFn/abc", "serverFn")).toBe(
      true,
    );
    expect(isPageMethodAllowed("POST", "/anything", "serverFn")).toBe(true);
  });

  it("answers 405 with Allow: GET, HEAD", () => {
    const response = methodNotAllowedResponse();
    expect(response.status).toBe(405);
    expect(response.headers.get("Allow")).toBe("GET, HEAD");
  });
});
