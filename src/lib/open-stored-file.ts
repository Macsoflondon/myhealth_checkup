import { healthDataApi } from "@/api/supabase/healthData.api";

const REVOKE_AFTER_MS = 60_000;

const isExternalUrl = (value: string): boolean =>
  value.startsWith("http://") || value.startsWith("https://");

/**
 * Opens a member's stored result file in a new tab.
 *
 * The file is fetched with the member's own session and shown from a
 * browser-local object URL, so no link exists that someone else could open
 * after consent is withdrawn or the file is deleted.
 */
export const openStoredFile = async (filePath: string): Promise<boolean> => {
  if (isExternalUrl(filePath)) {
    window.open(filePath, "_blank", "noopener,noreferrer");
    return true;
  }

  // Opened before the request so the browser treats it as a direct click.
  const tab = window.open("", "_blank");
  const blob = await healthDataApi.downloadStoredFile(filePath);
  if (!blob) {
    tab?.close();
    return false;
  }

  const objectUrl = URL.createObjectURL(blob);
  if (tab) {
    tab.opener = null;
    tab.location.href = objectUrl;
  } else {
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = filePath.split("/").pop() || "test-result";
    link.click();
  }
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), REVOKE_AFTER_MS);
  return true;
};
