/** Phase 9 §9.5 — the homepage hero's copy and its stars. */

export const HERO_HEADLINE = "Give Sandtable a task. Follow it through to the result.";
/** The one supporting sentence, in plain words: no product term to know first. */
export const HERO_SUPPORT = "It builds any connection it is missing, runs the work, and saves the result as a file you can open.";
/** The one action: it opens the workspace chat. */
export const HERO_ACTION = { label: "Start a task", href: "/dashboard" } as const;

export interface Star {
  /** Where the star sits in the sky band, as a share of its width and height. */
  top: number; left: number;
  /** Edge in CSS pixels: 1, 2 or 3. */
  size: 1 | 2 | 3;
  /** Seconds in one twinkle: a whole multiple of 2 s (see STARS), and never
      the same as a neighbouring star's. */
  period: number;
  /** Seconds already gone when the page loads, on a 10 ms grid: each star
      starts elsewhere in its cycle. */
  delay: number;
  /** Brightness at the top of a twinkle. Every star rests at STAR_REST. */
  peak: number;
  /** Which twinkle it makes — where in its cycle it rises, and how often. */
  shape: "a" | "b" | "c";
}

/** The brightness every star rests at between twinkles (the CSS `--star-rest`). */
export const STAR_REST = 0.2;

/** Phase 9 §9.5: sparse stars, 1–3 px. Written here as literals: nothing is
    random at render, so the server and client markup are identical and a
    theme switch moves nothing. They live in the sky band above the copy,
    never over the headline or the action.

    Two neighbouring stars must never crest together, for as long as the page
    is open. The earlier list met that for its first minute only — the length
    of the test that checked it — because twelve periods with nothing in
    common drift until any pair's crests pass each other (they came within
    0.004 s). The list is exact now. Every period is a whole multiple of 2 s
    on a 10 ms grid, so two stars' crest times differ by amounts that repeat
    with gcd(periodA, periodB); the delays were solved so that, for every
    neighbouring pair, every crest of one is at least 1.0 s from every crest
    of the other. That is a property of the numbers, not of a window.

    Every star is at rest when the page appears, and the first rise starts
    within a second: the page must not open on stars already at their crest. */
export const STARS: readonly Star[] = [
  { top: 58.5, left: 5.6, size: 1, period: 12, delay: 4.7, peak: 0.84, shape: "b" },
  { top: 28.6, left: 16, size: 1, period: 20, delay: 9.91, peak: 0.9, shape: "a" },
  { top: 66, left: 20.8, size: 1, period: 18, delay: 7.75, peak: 0.63, shape: "c" },
  { top: 33.6, left: 29.5, size: 1, period: 12, delay: 6.25, peak: 0.75, shape: "c" },
  { top: 84.3, left: 37.8, size: 1, period: 18, delay: 3.29, peak: 0.87, shape: "b" },
  { top: 64, left: 44.8, size: 1, period: 12, delay: 5.07, peak: 0.86, shape: "a" },
  { top: 75.1, left: 52.2, size: 2, period: 20, delay: 3.14, peak: 0.87, shape: "b" },
  { top: 19, left: 62.9, size: 2, period: 10, delay: 1.7, peak: 0.47, shape: "a" },
  { top: 77.8, left: 70, size: 2, period: 18, delay: 6.14, peak: 0.58, shape: "c" },
  { top: 78.7, left: 75.5, size: 2, period: 20, delay: 6.7, peak: 0.68, shape: "c" },
  { top: 83, left: 84.1, size: 2, period: 12, delay: 3.81, peak: 0.77, shape: "b" },
  { top: 23, left: 90.8, size: 3, period: 20, delay: 0.23, peak: 0.75, shape: "a" },
];

/** Where in its cycle (0–1) each shape is at its brightest — the same stops as the star-twinkle keyframes in globals.css. */
export const CREST: Record<Star["shape"], readonly number[]> = { a: [0.66], b: [0.58, 0.82], c: [0.78] };
/** The share of its cycle each shape holds still at rest — its quiet period — as in the same keyframes. */
export const HELD: Record<Star["shape"], number> = { a: 0.52, b: 0.46, c: 0.6 };

/** Seconds a star stays at rest in each of its cycles. */
export function quietFor(star: Star): number {
  return star.period * HELD[star.shape];
}

/** Where a star is in its cycle (0–1) this many seconds after the page loaded. */
export function phaseAt(star: Star, seconds: number): number {
  return (((seconds + star.delay) / star.period) % 1 + 1) % 1;
}

/** Whether the star is holding still at rest at that moment. */
export function isResting(star: Star, seconds: number): boolean {
  return phaseAt(star, seconds) < HELD[star.shape];
}

/** When a star is at its brightest: seconds since the page loaded, up to `horizon`. */
export function crestsAt(star: Star, horizon: number): number[] {
  return CREST[star.shape].flatMap(at => {
    const first = ((((at - star.delay / star.period) % 1) + 1) % 1) * star.period;
    const times: number[] = [];
    for (let time = first; time <= horizon; time += star.period) times.push(Math.round(time * 1000) / 1000);
    return times;
  });
}

export interface Box { top: number; left: number; width: number; height: number }

/** A star's box, in the same pixels as the sky band it sits in. */
export function starBox(star: Star, band: { width: number; height: number }, at: { top: number; left: number }): Box {
  return {
    top: at.top + (band.height * star.top) / 100, left: at.left + (band.width * star.left) / 100,
    width: star.size, height: star.size,
  };
}

/** Whether two boxes share any point, an edge included. */
export function boxesMeet(a: Box, b: Box): boolean {
  return a.left <= b.left + b.width && b.left <= a.left + a.width && a.top <= b.top + b.height && b.top <= a.top + a.height;
}

/** The stars that touch any of the keep-out boxes — text or a control they must never sit on. */
export function starsMeeting(stars: readonly Star[], band: { width: number; height: number }, at: { top: number; left: number }, keepOut: readonly Box[]): Star[] {
  return stars.filter(star => {
    const box = starBox(star, band, at);
    return keepOut.some(zone => boxesMeet(box, zone));
  });
}
