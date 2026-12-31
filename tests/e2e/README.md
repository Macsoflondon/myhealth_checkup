# Browser tests

Playwright tests against the dev server on `http://localhost:8080` (another
address: `PLAYWRIGHT_BASE_URL`). `.github/workflows/e2e.yml` runs every
`*.spec.ts` file here on each pull request, on a desktop and a phone screen.

```bash
bun install --frozen-lockfile
bunx playwright install chromium
bun run dev &
bunx playwright test
```

- Put a new spec in this folder. `src/lib/ci/__tests__/browser-tests.test.ts`
  fails for a spec anywhere else, and for one that names a test id or an address
  the site no longer has.
- Take `test` and `expect` from `./helpers/test`. It answers every edge function
  with "not available", so no test spends AI credits or writes to the live
  project, and gives a grey pixel for each picture on Lovable's asset host.
- When a test needs a function's answer, give it with `page.route` and end the
  pattern with `*`: the site adds the region to the address.
- The hero video is not in this repository and Playwright's Chromium cannot
  decode MP4. `helpers/fake-video.ts` gives the video a clock instead.
