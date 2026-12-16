import { describe, expect, it } from "vitest";
import {
  CONTACT_ACK_HOURLY_CAP,
  CONTACT_VISITOR_HOURLY_LIMIT,
  contactDelivery,
} from "./contact-limits";

describe("contact form email limits", () => {
  it("caps one visitor at 5 messages and acknowledgements at 30 an hour", () => {
    expect(CONTACT_VISITOR_HOURLY_LIMIT).toBe(5);
    expect(CONTACT_ACK_HOURLY_CAP).toBe(30);
  });

  it("sends both emails while both counters allow", () => {
    expect(contactDelivery("allowed", "allowed")).toEqual({
      deliver: true,
      acknowledge: true,
    });
  });

  it("refuses a visitor over their own limit", () => {
    expect(contactDelivery("limited", null)).toEqual({
      deliver: false,
      acknowledge: false,
    });
  });

  it("still delivers to support above the acknowledgement cap", () => {
    expect(contactDelivery("allowed", "limited")).toEqual({
      deliver: true,
      acknowledge: false,
    });
  });

  it("never acknowledges when a counter cannot be read", () => {
    expect(contactDelivery("unavailable", null).acknowledge).toBe(false);
    expect(contactDelivery("allowed", "unavailable")).toEqual({
      deliver: true,
      acknowledge: false,
    });
  });
});
