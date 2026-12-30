// Copies a listing's picture into our own storage, so visitors never load it
// from the provider and it survives a change on the provider's site.

import { limitedBytes } from "../limited-body.ts";

/** Written out so no type package is needed: the part of supabase-js used. */
interface ImageStore {
  storage: {
    from(bucket: string): {
      upload(
        path: string,
        body: Uint8Array,
        options: {
          contentType: string;
          upsert: boolean;
          cacheControl: string;
        },
      ): PromiseLike<{ error: { message: string } | null }>;
      getPublicUrl(path: string): { data: { publicUrl: string } };
    };
  };
}

export const IMAGE_BUCKET = "provider-test-images";
export const IMAGE_MAX_BYTES = 5_000_000;
const IMAGE_TIMEOUT_MS = 10_000;
const IMAGE_TYPES: Readonly<Record<string, string>> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
};

/**
 * Where a listing's picture is stored, or null when the response is not an
 * image type the bucket accepts.
 */
export function listingImageObject(
  providerId: string,
  rowId: string,
  contentType: string | null,
): { path: string; contentType: string } | null {
  const type = (contentType ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
  const extension = IMAGE_TYPES[type];
  if (
    !extension ||
    !/^[0-9a-f-]{36}$/i.test(rowId) ||
    !/^[a-z0-9-]{1,60}$/.test(providerId)
  )
    return null;
  return {
    path: `${providerId}/${rowId}.${extension}`,
    contentType: type,
  };
}

/**
 * Fetches the picture and stores it. Returns the stored address, or why it
 * failed. The caller keeps the provider's own address when it fails.
 */
export async function storeListingImage(
  db: ImageStore,
  image: {
    providerId: string;
    rowId: string;
    sourceUrl: string;
    userAgent: string;
  },
): Promise<{ url: string } | { problem: string }> {
  try {
    if (new URL(image.sourceUrl).protocol !== "https:")
      return { problem: "picture address is not https" };
    const response = await fetch(image.sourceUrl, {
      headers: { "User-Agent": image.userAgent, Accept: "image/*" },
      signal: AbortSignal.timeout(IMAGE_TIMEOUT_MS),
    });
    if (!response.ok) {
      await response.body?.cancel();
      return { problem: `picture answered HTTP ${response.status}` };
    }
    const target = listingImageObject(
      image.providerId,
      image.rowId,
      response.headers.get("content-type"),
    );
    if (!target) {
      await response.body?.cancel();
      return { problem: "picture type not accepted" };
    }
    const bytes = await limitedBytes(response, IMAGE_MAX_BYTES);
    if (!bytes || bytes.length === 0)
      return { problem: "picture empty or over 5 MB" };
    const bucket = db.storage.from(IMAGE_BUCKET);
    const { error } = await bucket.upload(target.path, bytes, {
      contentType: target.contentType,
      upsert: true,
      cacheControl: "31536000",
    });
    if (error) return { problem: "picture upload failed" };
    return { url: bucket.getPublicUrl(target.path).data.publicUrl };
  } catch {
    return { problem: "picture could not be fetched" };
  }
}
