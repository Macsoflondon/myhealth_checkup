import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import {
  OS_PLUGINS,
  secretScope,
  type OsPluginDefinition,
} from "../../../supabase/functions/_shared/os/catalog";
import { PluginCard } from "./PluginCard";

const calls = vi.hoisted(() => ({
  settings: vi.fn(() => Promise.resolve()),
  secret: vi.fn(() => Promise.resolve()),
  stored: [] as { plugin_id: string; secret_key: string; updated_at: string }[],
}));
vi.mock("@/lib/router-compat", () => ({
  Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
}));
vi.mock("@/hooks/os/useOs", () => {
  const read = (data: unknown) => () => ({
    data,
    isLoading: false,
    error: null,
  });
  const write = (mutateAsync: unknown) => () => ({
    mutateAsync,
    isPending: false,
    reset: () => {},
  });
  return {
    usePluginSettings: read([]),
    usePluginSnapshots: read([]),
    usePluginStatus: read({ plugins: [] }),
    usePluginLastRuns: read([]),
    useSecretStatus: () => read(calls.stored)(),
    useSavePluginSettings: write(calls.settings),
    useSetPluginSecret: write(calls.secret),
    useSyncPlugins: write(vi.fn()),
    useTestPlugin: write(vi.fn()),
  };
});

const plugin = OS_PLUGINS.find((p) => p.id === "ga4") as OsPluginDefinition;
const secret = plugin.secretGroups[0]!.secrets[0]!;

function open() {
  const view = render(
    <QueryClientProvider client={new QueryClient()}>
      <PluginCard plugin={plugin} />
    </QueryClientProvider>,
  );
  const details = view.container.querySelector("details")!;
  details.open = true;
  return view;
}
const type = (label: string, value: string) => {
  const input = screen.getAllByLabelText((text) => text.startsWith(label))[0]!;
  fireEvent.change(input, { target: { value } });
  return input;
};
const press = (name: string | RegExp) =>
  fireEvent.click(screen.getAllByRole("button", { name })[0]!);

beforeEach(() => {
  calls.settings.mockClear();
  calls.secret.mockClear();
  calls.stored = [];
});

it("saves settings only after a sentence that names the plugin is confirmed", async () => {
  const { container } = open();
  type(plugin.config[0]!.label, "123456");
  // Enter in a field.
  fireEvent.submit(container.querySelector("form")!);
  press("Save settings");
  expect(screen.getByRole("alertdialog")).toHaveTextContent(
    `Save the settings for ${plugin.name}?`,
  );
  expect(calls.settings).not.toHaveBeenCalled();
  press("Cancel");
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  expect(calls.settings).not.toHaveBeenCalled();
  press("Save settings");
  fireEvent.click(
    screen
      .getByRole("alertdialog")
      .querySelectorAll<HTMLButtonElement>("button")[1]!,
  );
  await waitFor(() => expect(calls.settings).toHaveBeenCalledTimes(1));
});

it("stores a first credential only after a confirmation, and never shows it", async () => {
  open();
  const field = type(secret.label, "a-value");
  fireEvent.keyDown(field, { key: "Enter" });
  press("Save to Vault");
  const dialog = screen.getByRole("alertdialog");
  expect(dialog).toHaveTextContent(plugin.name);
  expect(dialog).toHaveTextContent("takes the place of any value stored");
  expect(dialog).toHaveTextContent("never shows a stored value");
  expect(dialog).not.toHaveTextContent("a-value");
  expect(calls.secret).not.toHaveBeenCalled();
});

it("removes a stored credential only after the same kind of question", async () => {
  calls.stored = [
    {
      plugin_id: secretScope(plugin, secret),
      secret_key: secret.key,
      updated_at: "2026-12-01T09:00:00Z",
    },
  ];
  open();
  press("Remove");
  expect(screen.getByRole("alertdialog")).toHaveTextContent(plugin.name);
  expect(calls.secret).not.toHaveBeenCalled();
  press("Remove it");
  await waitFor(() =>
    expect(calls.secret).toHaveBeenCalledWith({
      scope: secretScope(plugin, secret),
      key: secret.key,
      value: "",
    }),
  );
});
