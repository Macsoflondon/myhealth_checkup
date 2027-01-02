import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { renderToString } from "react-dom/server";
import { expect, it } from "vitest";
import { PageBody } from "./page-body";
import { LAUNCHER_PAGE_CLEARANCE } from "./site-assistant";

async function bodyTag(path: string) {
  const root = createRootRoute({
    component: () => (
      <html lang="en-GB">
        <PageBody>page</PageBody>
      </html>
    ),
  });
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({ getParentRoute: () => root, path: "$" }),
    ]),
    history: createMemoryHistory({ initialEntries: [path] }),
    isServer: true,
  });
  await router.load();
  const html = renderToString(<RouterProvider router={router} />);
  return /<body[^>]*>/.exec(html)?.[0];
}

it("keeps space for the assistant's button only where the button shows", async () => {
  for (const path of ["/compare", "/tests/thyroid"])
    expect(await bodyTag(path), path).toContain(LAUNCHER_PAGE_CLEARANCE);
  for (const path of ["/control", "/control/ops", "/ADMIN/login", "/auth"])
    expect(await bodyTag(path), path).toBe("<body>");
});
