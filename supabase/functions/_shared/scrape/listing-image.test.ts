import { assertEquals } from "jsr:@std/assert@1.0.19";
import {
  listingImageObject,
  productPicture,
  SHARED_PICTURE_LIMIT,
  sharedPictures,
  storeListingImage,
} from "./listing-image.ts";

const ROW = "0d4a1a3d-19f8-47fa-bddb-b77aa0ee393e";

Deno.test(
  "a picture is stored under its provider and row, accepted types only",
  () => {
    assertEquals(
      listingImageObject("goodbody-clinic", ROW, "image/jpeg; charset=x"),
      {
        path: `goodbody-clinic/${ROW}.jpg`,
        contentType: "image/jpeg",
      },
    );
    assertEquals(listingImageObject("goodbody-clinic", ROW, "text/html"), null);
    assertEquals(listingImageObject("goodbody-clinic", ROW, null), null);
    assertEquals(listingImageObject("../other", ROW, "image/png"), null);
    assertEquals(
      listingImageObject("goodbody-clinic", "../x", "image/png"),
      null,
    );
  },
);

Deno.test(
  "a picture that cannot be copied says why and stores nothing",
  async () => {
    const uploads: string[] = [];
    const db = {
      storage: {
        from: () => ({
          upload: (path: string) => {
            uploads.push(path);
            return Promise.resolve({ error: null });
          },
          getPublicUrl: (path: string) => ({
            data: { publicUrl: `https://store.test/${path}` },
          }),
        }),
      },
    };
    const original = globalThis.fetch;
    const copy = (
      response: () => Response,
      sourceUrl = "https://cdn.test/a.png",
    ) => {
      globalThis.fetch = () => Promise.resolve(response());
      return storeListingImage(db, {
        providerId: "goodbody-clinic",
        rowId: ROW,
        sourceUrl,
        userAgent: "test",
      });
    };
    const png = { headers: { "content-type": "image/png" } };
    try {
      assertEquals(await copy(() => new Response("", { status: 429 })), {
        problem: "the picture could not be opened",
      });
      assertEquals(
        await copy(
          () =>
            new Response("<html>", {
              headers: { "content-type": "text/html" },
            }),
        ),
        {
          problem: "picture type not accepted",
        },
      );
      assertEquals(await copy(() => new Response("", png)), {
        problem: "picture empty or over 5 MB",
      });
      assertEquals(
        await copy(() => new Response("x", png), "http://cdn.test/a.png"),
        {
          problem: "picture address is not https",
        },
      );
      assertEquals(uploads, []);
      assertEquals(await copy(() => new Response("x", png)), {
        url: `https://store.test/goodbody-clinic/${ROW}.png`,
      });
    } finally {
      globalThis.fetch = original;
    }
  },
);

Deno.test(
  "a picture over 5 MB is dropped before it is read whole",
  async () => {
    const db = {
      storage: {
        from: () => ({
          upload: () => Promise.reject(new Error("must not store")),
          getPublicUrl: () => ({ data: { publicUrl: "" } }),
        }),
      },
    };
    const original = globalThis.fetch;
    let sent = 0;
    const endless = (headers: Record<string, string>) =>
      new Response(
        new ReadableStream({
          pull(controller) {
            sent++;
            controller.enqueue(new Uint8Array(1_000_000));
          },
        }),
        { headers: { "content-type": "image/png", ...headers } },
      );
    const copy = (headers: Record<string, string>) => {
      sent = 0;
      globalThis.fetch = () => Promise.resolve(endless(headers));
      return storeListingImage(db, {
        providerId: "goodbody-clinic",
        rowId: ROW,
        sourceUrl: "https://cdn.test/a.png",
        userAgent: "test",
      });
    };
    try {
      const tooBig = { problem: "picture empty or over 5 MB" };
      assertEquals(await copy({ "content-length": "6000000" }), tooBig);
      assertEquals(sent <= 1, true, "a stated length is refused unread");
      assertEquals(await copy({}), tooBig);
      assertEquals(sent <= 8, true, "an unstated one stops at the limit");
    } finally {
      globalThis.fetch = original;
    }
  },
);

Deno.test(
  "a logo, a placeholder or a default image is never a product's picture",
  () => {
    // What 29 listed Medical Diagnosis tests held.
    const logo =
      "https://www.medical-diagnosis.co.uk/wp-content/uploads/2018/11/md_logo.png";
    for (const url of [
      logo,
      "https://shop.test/files/Logo.png?v=3",
      "https://shop.test/files/brand-logos-2.svg",
      "https://shop.test/wp-content/uploads/woocommerce-placeholder.png",
      "https://shop.test/files/placeholder_600x600.jpg",
      "https://shop.test/files/no-image.png",
      "https://shop.test/files/default-image.jpg",
      "https://shop.test/files/coming-soon.png",
      "https://shop.test/favicon.png",
      null,
      undefined,
      "",
    ])
      assertEquals(productPicture(url), null, String(url));
    // A product's own picture is kept, also when a word only looks like "logo".
    for (const url of [
      "https://cdn.shopify.com/s/files/thyroid-function-blood-test-994112.png",
      "https://shop.test/files/catalogo-kit.jpg",
      "https://shop.test/files/urology-check.jpg",
      "https://shop.test/files/Screenshot-2024-03-01-at-09.35.47-600x548.png",
    ])
      assertEquals(productPicture(url), url, url);
  },
);

Deno.test(
  "a picture many tests of one provider share is the site's, not a test's",
  () => {
    const one = "https://shop.test/files/kit.jpg";
    const many = (count: number, url = one) =>
      Array.from({ length: count }, (_, index) => `${url}?v=${index}`);
    // Related tests do share a picture.
    assertEquals(sharedPictures(many(SHARED_PICTURE_LIMIT)).size, 0);
    const shared = sharedPictures([
      ...many(SHARED_PICTURE_LIMIT + 1),
      "https://shop.test/files/own.jpg",
      null,
      undefined,
    ]);
    assertEquals([...shared], [one]);
    // Our own copies are not counted: Randox tests of one kit share its picture.
    const ours =
      "https://database.test/storage/v1/object/public/provider-test-images/randox/kit/general-health.webp";
    assertEquals(sharedPictures(many(40, ours)).size, 0);
    assertEquals(productPicture(ours, sharedPictures(many(40, ours))), ours);
    // The version in the address does not make it another picture.
    assertEquals(productPicture(`${one}?v=99`, shared), null);
    assertEquals(
      productPicture("https://shop.test/files/own.jpg", shared),
      "https://shop.test/files/own.jpg",
    );
  },
);
