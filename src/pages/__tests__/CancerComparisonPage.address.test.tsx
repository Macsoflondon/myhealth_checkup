import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { TestProviders } from "@/test/test-providers";

const none = vi.hoisted(() => () => null);
vi.mock("@/components/layout/Header", () => ({ default: none }));
vi.mock("@/components/layout/Footer", () => ({ default: none }));
vi.mock("@/components/sections/QuizCTABanner", () => ({ default: none }));
vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: null }) }));
vi.mock("@/services/cancer-tests", () => ({ getCancerTests: async () => [] }));

import CancerComparisonPage from "@/pages/CancerComparisonPage";

it("shows the cancer type the address names, after the back button too", async () => {
  const root = createRootRoute();
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({
        getParentRoute: () => root,
        path: "/cancer-screening-compare",
        component: CancerComparisonPage,
      }),
    ]),
    history: createMemoryHistory({
      initialEntries: ["/cancer-screening-compare?type=ovarian"],
    }),
  });
  render(<RouterProvider router={router} />, { wrapper: TestProviders });
  const pressed = () =>
    screen
      .getAllByRole("button", { pressed: true })
      .map((button) => button.textContent);
  await screen.findAllByRole("button", { pressed: true });
  const first = pressed();
  expect(first).toEqual([expect.stringMatching(/ovarian/i)]);

  fireEvent.click(screen.getByRole("button", { name: /prostate/i }));
  await vi.waitFor(() =>
    expect(pressed()).toEqual([expect.stringMatching(/prostate/i)]),
  );
  await act(async () => {
    router.history.back();
    await new Promise((done) => setTimeout(done, 50));
  });
  expect(pressed()).toEqual(first);
});
