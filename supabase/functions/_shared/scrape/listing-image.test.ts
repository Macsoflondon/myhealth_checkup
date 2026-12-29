import { assertEquals } from "jsr:@std/assert@1.0.19";
import { listingImageObject, storeListingImage } from "./listing-image.ts";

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
        problem: "picture answered HTTP 429",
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
