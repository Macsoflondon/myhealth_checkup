import { useEffect, useRef, useState } from "react";

/**
 * Which of a list of pictures could not be loaded. Spread `watch(src)` into
 * each `<img>`.
 *
 * A picture in the server's HTML can fail before React is there to hear the
 * error, and React does not send it again. So each picture that loads at once
 * is asked when the component mounts. A lazy one has not started by then.
 */
export function useFailedImages() {
  const [failed, setFailed] = useState<readonly string[]>([]);
  const images = useRef(new Map<string, HTMLImageElement>());
  const add = (src: string) =>
    setFailed((known) => (known.includes(src) ? known : [...known, src]));

  useEffect(() => {
    for (const [src, img] of images.current)
      if (img.loading !== "lazy" && img.complete && img.naturalWidth === 0)
        add(src);
  }, []);

  return {
    hasFailed: (src: string) => failed.includes(src),
    watch: (src: string) => ({
      ref: (img: HTMLImageElement | null) => {
        if (img) images.current.set(src, img);
        else images.current.delete(src);
      },
      onError: () => add(src),
    }),
  };
}
