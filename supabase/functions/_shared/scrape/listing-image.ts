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

/**
 * More tests of one provider than this with the same picture address, and the
 * picture is the site's, not a product's. Related tests do share one: four
 * Medichecks tests showed the same picture on 30/12/2026.
 */
export const SHARED_PICTURE_LIMIT = 5;

/** A file name that says logo, placeholder or default image. */
const NOT_A_PRODUCT_NAME =
  /(?:^|[^a-z])logos?(?:[^a-z]|$)|placeholder|(?:^|[^a-z])no[-_ ]?image|default[-_ ](?:image|product|thumbnail|og)|coming[-_ ]?soon|favicon/;

const fileName = (url: string): string => {
  try {
    return decodeURIComponent(
      new URL(url).pathname.split("/").pop() ?? "",
    ).toLowerCase();
  } catch {
    return url.toLowerCase();
  }
};

/** How the address of a picture in our own bucket reads. */
const OUR_STORAGE = "/storage/v1/object/public/provider-test-images/";

/** The address without its query, which only versions the file. */
const pictureKey = (url: string): string => url.replace(/[?#].*$/, "");

/**
 * The picture addresses that more than SHARED_PICTURE_LIMIT of these tests
 * carry: a site-wide image, such as the default a shop gives every page
 * without a picture of its own.
 */
export function sharedPictures(
  urls: Iterable<string | null | undefined>,
): Set<string> {
  const counts = new Map<string, number>();
  for (const url of urls) {
    // A copy in our own storage was judged when it was made, and some are
    // shared on purpose: Randox tests of one kit show that kit's picture.
    if (!url || url.includes(OUR_STORAGE)) continue;
    const key = pictureKey(url);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return new Set(
    [...counts]
      .filter(([, count]) => count > SHARED_PICTURE_LIMIT)
      .map(([key]) => key),
  );
}

/**
 * The picture when it is the product's own, else null: a test shows its own
 * picture or the card's fallback. Never a logo, a placeholder or an image the
 * provider puts on many products. Medical Diagnosis names its logo as the
 * picture of every page that has none: 29 listed tests showed it.
 */
export function productPicture(
  url: string | null | undefined,
  shared: ReadonlySet<string> = new Set(),
): string | null {
  if (!url || NOT_A_PRODUCT_NAME.test(fileName(url))) return null;
  return shared.has(pictureKey(url)) ? null : url;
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
      console.warn(`[picture] HTTP ${response.status}: ${image.sourceUrl}`);
      return { problem: "the picture could not be opened" };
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
