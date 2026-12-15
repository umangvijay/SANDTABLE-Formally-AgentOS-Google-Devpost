/**
 * Phase 9 §9.5 — the hero's stars, checked on the list itself: a fixed,
 * sparse field of 1–3 px stars, each on its own clock with a quiet period,
 * never on the headline or the action, and still under reduced motion.
 * (The real boxes and the real animation are measured by
 * e2e/phase9-homepage-shots.mjs; these are the rules behind them.)
 */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  CREST, HELD, STARS, STAR_REST, boxesMeet, crestsAt, isResting, phaseAt, quietFor, starBox, starsMeeting,
  type Box, type Star,
} from "@/lib/hero-stars";

const css = readFileSync("src/app/globals.css", "utf8");   // the repository path, as the other source-reading tests do

/** The stage as laid out at each width: a band of sky, and the copy below it. */
const LAYOUTS = [
  { size: "phone", width: 390, height: 844, pad: 20, sky: 76 },
  { size: "tablet", width: 820, height: 1180, pad: 41, sky: 72 },
  { size: "desktop", width: 1440, height: 900, pad: 72, sky: 72 },
];
/** Two stars this close across the band read as neighbours. */
const isNeighbour = (a: Star, b: Star) => Math.abs(a.left - b.left) < 11;
/** Within this share of its cycle of a crest, a star is at or near its brightest. */
const nearCrest = (star: Star, seconds: number) => CREST[star.shape].some(at => Math.abs(phaseAt(star, seconds) - at) < 0.06);
const keyframes = (shape: string) => css.match(new RegExp(`@keyframes star-twinkle-${shape} \\{([\\s\\S]*?)\\n\\}`))![1];

describe("the star list", () => {
  it("is a fixed, sparse field of 1–3 px stars", async () => {
    expect(STARS.length).toBeGreaterThanOrEqual(8);
    expect(STARS.length).toBeLessThanOrEqual(16);
    for (const star of STARS) {
      expect([1, 2, 3]).toContain(star.size);
      expect(star.top).toBeGreaterThan(0);
      expect(star.top).toBeLessThan(100);
      expect(star.left).toBeGreaterThan(0);
      expect(star.left).toBeLessThan(100);
      expect(star.peak).toBeGreaterThan(STAR_REST + 0.2);     // a twinkle is worth seeing
      expect(star.peak).toBeLessThanOrEqual(1);
    }
    expect(new Set(STARS.map(star => `${star.top},${star.left}`)).size).toBe(STARS.length);
    // Deterministic: the list is the same every time it is read, and needs no
    // randomness to exist — so the server and the client draw the same sky.
    vi.resetModules();
    const random = vi.spyOn(Math, "random").mockImplementation(() => { throw new Error("random at render"); });
    const again = await import("@/lib/hero-stars");
    random.mockRestore();
    expect(again.STARS).toEqual(STARS);
  });

  it("keeps every star inside its band, clear of the headline and the action at each width", () => {
    for (const { size, width, height, pad, sky } of LAYOUTS) {
      const band = { width: width - pad * 2, height: sky };
      const at = { top: 100, left: pad };
      // Everything from the band's bottom edge down is where the headline, the
      // sentence and the action are laid out.
      const copy: Box = { top: at.top + sky, left: 0, width, height };
      expect(starsMeeting(STARS, band, at, [copy]), size).toEqual([]);
      // …and every star lies wholly inside the band, not just clear of the copy.
      const outside: Box[] = [
        { top: 0, left: 0, width, height: at.top },
        { top: at.top + band.height, left: 0, width, height },
        { top: at.top, left: 0, width: at.left, height: band.height },
        { top: at.top, left: at.left + band.width, width, height: band.height },
      ];
      expect(starsMeeting(STARS, band, at, outside), size).toEqual([]);
    }
    // The check is not vacuous: a box through the band meets every star, and a
    // shared edge counts as meeting.
    const band = { width: 1296, height: 72 };
    const at = { top: 143, left: 72 };
    expect(starsMeeting(STARS, band, at, [{ top: at.top, left: at.left, width: band.width, height: band.height }])).toHaveLength(STARS.length);
    const star = starBox(STARS[0], band, at);
    expect(star).toMatchObject({ width: STARS[0].size, height: STARS[0].size, top: at.top + (72 * STARS[0].top) / 100 });
    expect(boxesMeet(star, { ...star, left: star.left + star.width })).toBe(true);
    expect(boxesMeet(star, { ...star, left: star.left + star.width + 0.5 })).toBe(false);
  });

  it("gives every star its own clock, with a quiet period of several seconds", () => {
    for (let i = 0; i < STARS.length; i++) for (let j = i + 1; j < STARS.length; j++) {
      if (isNeighbour(STARS[i], STARS[j])) expect(STARS[i].period, `stars ${i} and ${j}`).not.toBe(STARS[j].period);   // neighbours never share a clock
    }
    expect(new Set(STARS.map(star => star.delay)).size).toBe(STARS.length);      // none start together
    // The list is exact, which is what lets the next test speak for all time:
    // whole multiples of 2 s, delays on a 10 ms grid, every crest on that grid.
    for (const star of STARS) {
      expect(star.period * 100).toBeCloseTo(Math.round(star.period * 100), 6);
      expect(star.period / 2, `${star.period}s`).toBe(Math.round(star.period / 2));
      expect(star.delay * 100).toBeCloseTo(Math.round(star.delay * 100), 6);
      for (const at of CREST[star.shape]) expect(at * star.period * 100, `${star.shape} at ${at}`).toBeCloseTo(Math.round(at * star.period * 100), 6);
    }
    for (const star of STARS) {
      expect(quietFor(star)).toBeGreaterThanOrEqual(4.5);                         // the quiet period
      expect((CREST[star.shape][0] - HELD[star.shape]) * star.period).toBeGreaterThanOrEqual(1.2);   // a soft rise, never a blink
      expect(crestsAt(star, 60).length).toBeGreaterThanOrEqual(3);                // and it does twinkle
    }
  });

  it("never lets neighbouring stars crest together, or the whole field crest at once", () => {
    // For as long as the page is open, not for the first minute: an earlier
    // list passed this for 60 s and then drifted, its crests passing within
    // 0.004 s of each other. On the grid, two stars' crest differences are
    // one value plus whole multiples of the beat they share — the gcd of
    // their periods — so the nearest that value (either way round) sits to a
    // multiple of the beat IS the closest their crests ever come.
    const gcd = (x: number, y: number): number => (y ? gcd(y, x % y) : x);
    for (let i = 0; i < STARS.length; i++) for (let j = i + 1; j < STARS.length; j++) {
      const a = STARS[i], b = STARS[j];
      if (!isNeighbour(a, b)) continue;
      const periodA = Math.round(a.period * 100), periodB = Math.round(b.period * 100);
      const crestsOf = (star: Star, period: number) => CREST[star.shape].map(at => Math.round(at * period) - Math.round(star.delay * 100));
      const beat = gcd(periodA, periodB);
      for (const x of crestsOf(a, periodA)) for (const y of crestsOf(b, periodB)) {
        const apart = Math.abs(((x - y) % beat) + beat) % beat;
        expect(Math.min(apart, beat - apart) / 100, `stars ${i} and ${j}`).toBeGreaterThanOrEqual(1);
      }
    }
    // Two minutes at 50 ms: no massed flash, and the field is never wholly at rest for long.
    let mostNearCrest = 0, longestRest = 0, resting = 0;
    for (let time = 0; time < 120; time += 0.05) {
      mostNearCrest = Math.max(mostNearCrest, STARS.filter(star => nearCrest(star, time)).length);
      resting = STARS.every(star => isResting(star, time)) ? resting + 1 : 0;
      longestRest = Math.max(longestRest, resting);
    }
    expect(mostNearCrest).toBeLessThanOrEqual(STARS.length - 4);
    expect(longestRest * 0.05).toBeLessThan(2);
  });

  it("opens at rest, with the first rise starting within a second", () => {
    // A list that satisfied everything else showed four stars already at
    // their crest on the page's first frame.
    for (const star of STARS) expect(isResting(star, 0), `star ${star.left}`).toBe(true);
    const firstRise = Math.min(...STARS.map(star => (HELD[star.shape] - phaseAt(star, 0)) * star.period));
    expect(firstRise).toBeGreaterThan(0);
    expect(firstRise).toBeLessThan(1);
  });

  it("matches the keyframes, and rests under reduced motion, a paused scene or a hidden tab", () => {
    for (const shape of ["a", "b", "c"] as const) {
      const body = keyframes(shape);
      // Only brightness animates — never size or position, so nothing shifts.
      const properties = Array.from(body.matchAll(/\{ ([a-z-]+):/g), match => match[1]);
      expect(properties.length).toBeGreaterThan(0);
      expect([...new Set(properties)]).toEqual(["opacity"]);
      const held = Number(body.match(/0%, ([\d.]+)% \{ opacity: var\(--star-rest/)?.[1]);
      expect(held / 100, `shape ${shape} holds`).toBe(HELD[shape]);
      const crests = Array.from(body.matchAll(/([\d.]+)% \{ opacity: var\(--star-peak/g), match => Number(match[1]) / 100);
      expect(crests, `shape ${shape} crests`).toEqual(CREST[shape]);
      expect(css).toContain(`.hero-stars .star-${shape} { animation-name: star-twinkle-${shape}; }`);
    }
    // Decoration only: it takes no pointer.
    expect(css).toMatch(/\.hero-stars \{[^}]*pointer-events: none;/);
    // Reduced motion, or a data saver: a still field, every star visible.
    const still = /\.hero-stars \.star \{ animation: none; opacity: ([^;]+); \}/g;
    const rules = Array.from(css.matchAll(still), match => match[1]);
    expect(rules).toHaveLength(2);
    for (const opacity of rules) expect(opacity).toMatch(/^calc\(var\(--star-peak, [\d.]+\) \* [\d.]+\)/);
    // A paused scene, or a tab in the background: the stars rest where they are.
    expect(css).toMatch(/\.is-paused \.hero-stars \.star,\s*\.is-background \.hero-stars \.star \{ animation-play-state: paused; \}/);
  });
});
