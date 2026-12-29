import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ReadState, type ReadQuery } from "./read-state";

const query = (over: Partial<ReadQuery<number>> = {}): ReadQuery<number> => ({
  data: undefined,
  error: null,
  isFetching: false,
  dataUpdatedAt: Date.parse("2026-12-29T13:00:00Z"),
  errorUpdatedAt: Date.parse("2026-12-29T13:00:30Z"),
  refetch: vi.fn(),
  ...over,
});
const show = (q: ReadQuery<number>) =>
  render(
    <ReadState query={q} what="The count">
      {(n) => <p>count {n}</p>}
    </ReadState>,
  );

afterEach(() => vi.useRealTimers());

describe("ReadState", () => {
  it("shows a slow read as slow, not as a figure", () => {
    vi.useFakeTimers();
    show(query({ isFetching: true }));
    expect(screen.getByRole("status")).toHaveTextContent("The count: loading");
    act(() => vi.advanceTimersByTime(8_100));
    expect(screen.getByRole("status")).toHaveTextContent("still loading");
    expect(screen.queryByText(/count \d/)).toBeNull();
  });

  it("shows a failed read with its reason and no figure", () => {
    const refetch = vi.fn();
    show(query({ error: new Error("No answer"), refetch }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "The count could not be loaded. No answer",
    );
    expect(screen.queryByText(/count \d/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(refetch).toHaveBeenCalledOnce();
  });

  it("keeps the last figures when a refresh fails, and says how old they are", () => {
    show(query({ data: 5, error: new Error("No answer") }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "The refresh at 13:00:30 failed, so these figures are from 13:00:00. No answer",
    );
    expect(screen.getByText("count 5")).toBeInTheDocument();
  });

  it("shows a zero that was read as zero", () => {
    show(query({ data: 0 }));
    expect(screen.getByText("count 0")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
