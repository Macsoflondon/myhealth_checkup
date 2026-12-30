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
- Answer every edge function a test calls with `page.route`, so no test spends
  AI credits or writes to the live project.
- The hero video is not in this repository and Playwright's Chromium cannot
  decode MP4. `helpers/fake-video.ts` gives the video a clock instead.
