---
description: "Brand assets shipped by the YourHealth Checkup design system (logos, icons, illustrations, photography, fonts, videos) with exact import paths. Read before adding any logo, icon, illustration, image, video, or font to the app: use these real assets instead of placeholders, stock photos, or generated images."
---

# YourHealth Checkup — Assets

These files are copied into `src/design-system/{slug}/assets/` in this project — never generate, placeholder, or substitute an asset that exists here.

Raw files import directly, e.g. `import logo from "@/design-system/{slug}/assets/logos/logo.svg"`.
R2 pointer files (`.asset.json`) are imported as JSON — use the `url` property, e.g. `import hero from "@/design-system/{slug}/assets/hero.png.asset.json"` then `<img src={hero.url} />`.
The full machine-readable catalog lives in this library's `design-system.json` (`assets` array).

## Logos

- `@/design-system/{slug}/assets/compliance/companies-house-logo.svg` (svg)
- `@/design-system/{slug}/assets/compliance/cqc-logo.png` (png)
- `@/design-system/{slug}/assets/compliance/cyber-essentials-logo.webp` (webp)
- `@/design-system/{slug}/assets/compliance/ico-logo.png` (png)
- `@/design-system/{slug}/assets/goodbody-logo-new.png` (png)
- `@/design-system/{slug}/assets/logo-3.svg` (svg)
- `@/design-system/{slug}/assets/myhealth-checkup-logo.png.asset.json` (png, R2 pointer)
- `@/design-system/{slug}/assets/myhealth-logo.webp` (webp)

## Videos

- `@/design-system/{slug}/assets/medichecks-animation.mp4` (mp4)

## Images

- `@/design-system/{slug}/assets/assistant/assistant-mark.png` (png)
- `@/design-system/{slug}/assets/at-home-fingerprick.jpg.asset.json` (jpg, R2 pointer)
- `@/design-system/{slug}/assets/blood-test-kit.jpg` (jpg)
- `@/design-system/{slug}/assets/clinic-blood-draw.jpg.asset.json` (jpg, R2 pointer)
- `@/design-system/{slug}/assets/compliance/compliance-badges.svg` (svg)
- `@/design-system/{slug}/assets/fbc-live-comparison-tight.png.asset.json` (png, R2 pointer)
- `@/design-system/{slug}/assets/goodbody-face-grid.jpg.asset.json` (jpg, R2 pointer)
- `@/design-system/{slug}/assets/header-tagline.webp` (webp)
- `@/design-system/{slug}/assets/health-results.jpg` (jpg)
- `@/design-system/{slug}/assets/hero/generated/bench-phone-1200.avif` (avif)
- `@/design-system/{slug}/assets/hero/generated/bench-phone-1200.webp` (webp)
- `@/design-system/{slug}/assets/hero/generated/bench-phone-480.avif` (avif)
- `@/design-system/{slug}/assets/hero/generated/bench-phone-480.webp` (webp)
- `@/design-system/{slug}/assets/hero/generated/bench-phone-768.avif` (avif)
- `@/design-system/{slug}/assets/hero/generated/bench-phone-768.webp` (webp)
- `@/design-system/{slug}/assets/hero/generated/blood-test-kit-1200.avif` (avif)
- `@/design-system/{slug}/assets/hero/generated/blood-test-kit-1200.webp` (webp)
- `@/design-system/{slug}/assets/hero/generated/blood-test-kit-1590.avif` (avif)
- `@/design-system/{slug}/assets/hero/generated/blood-test-kit-1590.webp` (webp)
- `@/design-system/{slug}/assets/hero/generated/blood-test-kit-480.avif` (avif)
- `@/design-system/{slug}/assets/hero/generated/blood-test-kit-480.webp` (webp)
- `@/design-system/{slug}/assets/hero/generated/blood-test-kit-768.avif` (avif)
- `@/design-system/{slug}/assets/hero/generated/blood-test-kit-768.webp` (webp)
- `@/design-system/{slug}/assets/hero/generated/gym-selfie-1200.avif` (avif)
- `@/design-system/{slug}/assets/hero/generated/gym-selfie-1200.webp` (webp)
- `@/design-system/{slug}/assets/hero/generated/gym-selfie-480.avif` (avif)
- `@/design-system/{slug}/assets/hero/generated/gym-selfie-480.webp` (webp)
- `@/design-system/{slug}/assets/hero/generated/gym-selfie-768.avif` (avif)
- `@/design-system/{slug}/assets/hero/generated/gym-selfie-768.webp` (webp)
- `@/design-system/{slug}/assets/hero/generated/jogging-woman-1200.avif` (avif)
- `@/design-system/{slug}/assets/hero/generated/jogging-woman-1200.webp` (webp)
- `@/design-system/{slug}/assets/hero/generated/jogging-woman-1920.avif` (avif)
- `@/design-system/{slug}/assets/hero/generated/jogging-woman-1920.webp` (webp)
- `@/design-system/{slug}/assets/hero/generated/jogging-woman-480.avif` (avif)
- `@/design-system/{slug}/assets/hero/generated/jogging-woman-480.webp` (webp)
- `@/design-system/{slug}/assets/hero/generated/jogging-woman-768.avif` (avif)
- `@/design-system/{slug}/assets/hero/generated/jogging-woman-768.webp` (webp)
- `@/design-system/{slug}/assets/hero/generated/senior-couple-1200.avif` (avif)
- `@/design-system/{slug}/assets/hero/generated/senior-couple-1200.webp` (webp)
- `@/design-system/{slug}/assets/hero/generated/senior-couple-480.avif` (avif)
- `@/design-system/{slug}/assets/hero/generated/senior-couple-480.webp` (webp)
- `@/design-system/{slug}/assets/hero/generated/senior-couple-768.avif` (avif)
- `@/design-system/{slug}/assets/hero/generated/senior-couple-768.webp` (webp)
- `@/design-system/{slug}/assets/hero/hero-active-lifestyle.jpg.asset.json` (jpg, R2 pointer)
- `@/design-system/{slug}/assets/hero/hero-bench-phone.jpg` (jpg)
- `@/design-system/{slug}/assets/hero/hero-blood-test-kit.jpg` (jpg)
- `@/design-system/{slug}/assets/hero/hero-clinic-reception.png.asset.json` (png, R2 pointer)
- `@/design-system/{slug}/assets/hero/hero-elderly-couple-park.jpg.asset.json` (jpg, R2 pointer)
- `@/design-system/{slug}/assets/hero/hero-gym-selfie.png` (png)
- `@/design-system/{slug}/assets/hero/hero-jogging-woman.png` (png)
- …and 57 more — full list in `design-system.json`

