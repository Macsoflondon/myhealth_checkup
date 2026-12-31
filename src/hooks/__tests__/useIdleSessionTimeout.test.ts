import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({
  user: null as { id: string } | null,
  isLoading: false,
  signOut: vi.fn(async () => undefined),
}));
vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ ...auth }) }));
const toast = vi.hoisted(() => ({ warning: vi.fn(), info: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

import { useIdleSessionTimeout } from "@/hooks/useIdleSessionTimeout";

const MINUTE = 60_000;
const ACTIVITY = "mhc.session.lastActivity";
const STARTED = "mhc.session.startedAt";
const pass = (minutes: number) =>
  act(() => vi.advanceTimersByTimeAsync(minutes * MINUTE));
/** What a tab that is in use writes, every 10 seconds at most. */
const otherTabIsUsed = () => localStorage.setItem(ACTIVITY, String(Date.now()));
const press = () => document.dispatchEvent(new Event("keydown"));

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime("2026-12-31T09:00:00Z");
  localStorage.clear();
  auth.user = { id: "u1" };
  auth.isLoading = false;
  auth.signOut.mockClear();
  toast.info.mockClear();
});
afterEach(() => vi.useRealTimers());

it("signs out after 30 minutes with nobody at any tab, and warns first", async () => {
  renderHook(() => useIdleSessionTimeout());
  await pass(27);
  expect(toast.info).not.toHaveBeenCalled();
  await pass(2);
  expect(toast.info).toHaveBeenCalledTimes(1);
  expect(auth.signOut).not.toHaveBeenCalled();
  await pass(2);
  expect(auth.signOut).toHaveBeenCalledTimes(1);
});

it("a tab left alone signs nobody out while another is in use", async () => {
  renderHook(() => useIdleSessionTimeout());
  for (let n = 0; n < 12; n++) {
    await pass(10);
    otherTabIsUsed();
  }
  expect(auth.signOut).not.toHaveBeenCalled();
  expect(toast.info).not.toHaveBeenCalled();
  // Coming back to the old tab does not either.
  act(() => void document.dispatchEvent(new Event("visibilitychange")));
  expect(auth.signOut).not.toHaveBeenCalled();
  // Once the other one is left too, the 30 minutes run from its last use.
  await pass(31);
  expect(auth.signOut).toHaveBeenCalledTimes(1);
});

it("activity in this tab reaches the others at most every 10 seconds", async () => {
  renderHook(() => useIdleSessionTimeout());
  const write = vi.spyOn(Storage.prototype, "setItem");
  for (let second = 0; second < 60; second++) {
    await act(() => vi.advanceTimersByTimeAsync(1_100));
    press();
  }
  const shared = write.mock.calls.filter(([key]) => key === ACTIVITY).length;
  expect(shared).toBeGreaterThanOrEqual(5);
  expect(shared).toBeLessThanOrEqual(7);
  write.mockRestore();
  await pass(29);
  expect(auth.signOut).not.toHaveBeenCalled();
});

it("a refreshed session is not activity", async () => {
  const view = renderHook(() => useIdleSessionTimeout());
  await pass(20);
  auth.user = { id: "u1" };
  view.rerender();
  await pass(11);
  expect(auth.signOut).toHaveBeenCalledTimes(1);
});

it("ends a session after 12 hours however busy, across a reload", async () => {
  const first = renderHook(() => useIdleSessionTimeout());
  for (let n = 0; n < 30; n++) {
    await pass(20);
    press();
  }
  first.unmount();
  // A reload: nobody is known for a moment, then the same session.
  auth.user = null;
  auth.isLoading = true;
  const second = renderHook(() => useIdleSessionTimeout());
  auth.user = { id: "u1" };
  auth.isLoading = false;
  second.rerender();
  for (let n = 0; n < 5; n++) {
    await pass(20);
    press();
  }
  expect(auth.signOut).not.toHaveBeenCalled();
  await pass(21);
  expect(auth.signOut).toHaveBeenCalledTimes(1);
});

it("a new sign-in starts from now, not from what the last one left", async () => {
  localStorage.setItem(ACTIVITY, String(Date.now() - 90 * MINUTE));
  localStorage.setItem(STARTED, String(Date.now() - 13 * 60 * MINUTE));
  auth.user = null;
  const view = renderHook(() => useIdleSessionTimeout());
  expect([
    localStorage.getItem(ACTIVITY),
    localStorage.getItem(STARTED),
  ]).toEqual([null, null]);
  auth.user = { id: "u1" };
  view.rerender();
  await pass(5);
  expect(auth.signOut).not.toHaveBeenCalled();
});

it("a stored time that lies ahead does not keep the session open", async () => {
  renderHook(() => useIdleSessionTimeout());
  localStorage.setItem(ACTIVITY, String(Date.now() + 1e9));
  await pass(31);
  expect(auth.signOut).toHaveBeenCalledTimes(1);
});

it("counts alone when storage is switched off", async () => {
  const off = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw new Error("denied");
  });
  renderHook(() => useIdleSessionTimeout());
  await pass(20);
  press();
  await pass(20);
  expect(auth.signOut).not.toHaveBeenCalled();
  await pass(11);
  expect(auth.signOut).toHaveBeenCalledTimes(1);
  off.mockRestore();
});
