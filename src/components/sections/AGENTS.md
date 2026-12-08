# Homepage sections

- The homepage hero plays the step list in `hero-slides.ts` (video scenes by start/end time, stills by hold time); the H1 block stays mounted for every step, other headlines are plain text, a video scene with its own copy names a still fallback for visitors without video, scene-to-scene changes crossfade from a held frame, and photos with baked-in copy are never used. Why: one H1, live text and no extra video files.
- The upper comparison renders at the component's compact size and its text column stretches to the card's height, so the quiz block's bottom edge always meets the card's bottom edge instead of leaving a gap under it. Why: the card beside a text column must not make the section taller than that column.
