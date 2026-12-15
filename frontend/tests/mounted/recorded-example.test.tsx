/**
 * Phase 9 §9.5 — the recorded run beside the hero, and the hero itself.
 *
 * The replay is a real run's transcript, shown in order at a readable
 * pace and labelled as a replay; with reduced motion or a paused scene
 * every step is simply there. The headline is the plain sentence, one
 * sentence sits under it, one action opens the workspace, and the stars
 * are a fixed field of 1–3 px that never moves.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, useEffect, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import RecordedExample, { PACE, ranFor, recordedDate } from "@/components/RecordedExample";
import { HERO_ACTION, HERO_HEADLINE, HERO_SUPPORT, STARS } from "@/lib/hero-stars";
import recording from "@/content/recorded-example.json";

// The 3D scene is stood in by a component that reports itself ready at once.
type SceneProps = { onStatus: (status: "ready") => void; mode: "light" | "dark" };
const scene = vi.hoisted(() => ({ props: null as SceneProps | null }));
vi.mock("next/dynamic", () => ({ default: () => function TestScene(props: SceneProps) {
  const { onStatus } = props;
  scene.props = props;
  useEffect(() => { onStatus("ready"); }, [onStatus]);
  return null;
} }));
vi.mock("@/lib/api", () => ({ API_BASE: "http://localhost/api/v1" }));
// The page asks the backend's public /health once. Answered here: this test
// reaches no server — not even one that happens to listen on this machine.
vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 503, json: async () => ({}) }));
vi.mock("@/components/PublicNavbar", () => ({ default: () => null }));
vi.mock("next/link", () => ({ default: ({ children, ...props }: { children: ReactNode; href: string }) => <a {...props}>{children}</a> }));

import LandingPage from "@/app/page";

const run = recording.run;
const STEP_COUNT = run.actions.length + 3;                 // the request, each action, the answer, the file

let root: Root;
let host: HTMLDivElement;
async function render(node: ReactNode) {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(node));
}
const text = () => host.textContent ?? "";
const steps = () => Array.from(host.querySelectorAll<HTMLElement>(".recorded-thread > *"));
/** The steps the replay has shown so far. The rest are already in the DOM, only hidden, so that nothing moves as they appear. */
const shownSteps = () => steps().filter(step => !step.classList.contains("is-pending"));
/** Let the replay run to its end: the clocks are fake, the steps are real. */
async function playOut(stepCount: number) {
  for (let tick = 0; tick < 400 && shownSteps().length < stepCount; tick++) {
    await act(async () => { await vi.advanceTimersByTimeAsync(50); });
  }
  expect(shownSteps()).toHaveLength(stepCount);
}
/** The words a reader meets inside the page's main, in order, skipping decoration. */
function copyInOrder(): string[] {
  const out: string[] = [];
  const visit = (node: Node) => {
    if (node instanceof Element && node.getAttribute("aria-hidden") === "true") return;
    if (node.nodeType === Node.TEXT_NODE) { if (node.textContent?.trim()) out.push(node.textContent.trim()); return; }
    node.childNodes.forEach(visit);
  };
  visit(host.querySelector("main")!);
  return out;
}

beforeEach(() => {
  vi.useFakeTimers();
  window.localStorage.clear();
  scene.props = null;
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.useRealTimers();
});

describe("the recorded run", () => {
  it("replays the one real run in order, at a readable pace", async () => {
    await render(<RecordedExample paused={false} reducedMotion={false} />);
    expect(host.querySelector("#recorded-title")!.textContent).toBe(`A recorded run · ${recordedDate(run.recorded_at)}`);
    expect(host.querySelector(".recorded-meta")!.textContent).toBe(`The run itself took ${ranFor(run.ran_ms)} · replayed at a readable pace`);
    // Every step is laid out from the first frame; only the request can be seen.
    expect(steps()).toHaveLength(STEP_COUNT);
    expect(shownSteps().map(step => step.className)).toEqual(["recorded-bubble recorded-you"]);
    // …and nothing more before the request's own pace has passed.
    await act(async () => { await vi.advanceTimersByTimeAsync(PACE.you - 100); });
    expect(shownSteps()).toHaveLength(1);
    const laidOut = steps();
    await playOut(STEP_COUNT);
    expect(shownSteps().map(step => step.className)).toEqual([
      "recorded-bubble recorded-you",
      ...run.actions.map(() => "recorded-activity"),
      "recorded-bubble recorded-answer",
      "recorded-tracker",
    ]);
    // The same nodes, never new ones: nothing was inserted, so nothing reflowed while it played.
    expect(steps().every((step, index) => step === laidOut[index])).toBe(true);
    expect(host.querySelector(".is-current")).toBeNull();
    expect(host.querySelector(".recorded-status")!.textContent).toBe("Completed");

    // The words are the run's own — nothing is composed for the homepage.
    expect(host.querySelector(".recorded-you p")!.textContent).toBe(run.request);
    const words = (selector: string) => Array.from(host.querySelectorAll(selector), el => el.textContent);
    expect(words(".recorded-action-label")).toEqual(run.actions.map(action => action.label));
    expect(words(".recorded-action-detail")).toEqual(run.actions.map(action => action.detail));
    expect(host.querySelector(".recorded-answer p")!.textContent).toBe(run.reply);
    const tracker = host.querySelector(".recorded-tracker")!;
    expect(words(".recorded-file-name")).toEqual([run.file.name]);
    expect(words(".recorded-file-path")).toEqual([run.file.path]);
    expect(words(".recorded-file-note")).toEqual([run.file.note]);
    expect(Array.from(tracker.querySelectorAll(".recorded-role"), role => role.textContent)).toEqual(run.file.records.map(record => record.title + record.employer));
    expect(Array.from(tracker.querySelectorAll(".recorded-roles li"), row => Array.from(row.querySelectorAll(".recorded-source-tag"), tag => tag.textContent)))
      .toEqual(run.file.records.map(record => record.sources));
    // The file is shown as the result — not as a control that would go nowhere.
    expect(tracker.querySelector("a, button")).toBeNull();
    // One example, not a choice of them; and nothing repeats it to a screen reader as it plays.
    expect(host.querySelector("[role='tablist'], [role='tab'], [aria-live]")).toBeNull();
  });

  it("can be paused and resumed, and replayed from the start", async () => {
    await render(<RecordedExample paused={false} reducedMotion={false} />);
    await act(async () => { await vi.advanceTimersByTimeAsync(PACE.you + 25); });
    expect(shownSteps()).toHaveLength(2);
    expect(shownSteps()[1].className).toContain("is-current");       // the first action is in progress
    await act(async () => { host.querySelector<HTMLButtonElement>("[aria-label='Pause replay']")!.click(); });
    const before = shownSteps().length;
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(shownSteps().length).toBe(before);                         // it rests…
    expect(host.querySelector(".is-current")).toBeNull();             // …with nothing marked in progress
    await act(async () => { host.querySelector<HTMLButtonElement>("[aria-label='Play replay']")!.click(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(PACE.activity + 25); });
    expect(shownSteps().length).toBe(before + 1);
    await playOut(STEP_COUNT);
    expect(host.querySelector<HTMLButtonElement>("[aria-label='Pause replay']")!.disabled).toBe(true);
    await act(async () => { host.querySelector<HTMLButtonElement>("[aria-label='Replay']")!.click(); });
    expect(shownSteps()).toHaveLength(1);
  });

  it("shows every step at once with reduced motion, with nothing to play", async () => {
    await render(<RecordedExample paused={false} reducedMotion />);
    expect(shownSteps()).toHaveLength(STEP_COUNT);
    expect(host.querySelector("[aria-label='Pause replay'], [aria-label='Replay']")).toBeNull();
    expect(host.querySelector(".is-current")).toBeNull();
    expect(host.querySelector(".recorded-tracker")).not.toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(shownSteps()).toHaveLength(STEP_COUNT);
  });

  it("rests when the page's scene is paused, leaving the steps in view", async () => {
    await render(<RecordedExample paused reducedMotion={false} />);
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(shownSteps()).toHaveLength(STEP_COUNT);
  });

  it("also rests when the scene is paused after the replay has begun", async () => {
    // Seen on the real page with reduced motion: the scene pauses a moment
    // after mount, and the recorded run stayed empty.
    await render(<RecordedExample paused={false} reducedMotion={false} />);
    await act(async () => { await vi.advanceTimersByTimeAsync(PACE.you + 25); });
    expect(shownSteps().length).toBe(2);
    await act(async () => root.render(<RecordedExample paused reducedMotion={false} />));
    expect(shownSteps()).toHaveLength(STEP_COUNT);
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(shownSteps()).toHaveLength(STEP_COUNT);
  });

  it("states the run's real duration and date, in words every browser writes the same way", () => {
    expect(ranFor(15)).toBe("0.02 s");
    expect(ranFor(run.ran_ms)).toBe("0.11 s");
    expect(ranFor(1540)).toBe("2 s");
    expect(recordedDate("2026-12-13T08:42:31.999872+00:00")).toBe("13 Dec 2026");   // more fractional digits than Date.parse promises
    expect(recordedDate("2026-12-13T23:42:31+05:30")).toBe("13 Dec 2026");          // the recorder's own calendar day
    expect(recordedDate("not a date")).toBe("not a date");                          // nothing is invented
    // The replay is paced to be read — never the 0.1 s the run itself took.
    expect(Math.min(...Object.values(PACE))).toBeGreaterThanOrEqual(800);
  });
});

describe("the recording file", () => {
  it("was cut from the real run and carries only words the runtime wrote", () => {
    expect(recording.cut_by).toContain("scripts/phase9_record_example.py");
    expect(recording.cut_by).toContain("nothing here was written by hand");
    expect(recording.cut_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(run.run_id).toMatch(/^[0-9a-f-]{36}$/);
    expect(run.status).toBe("COMPLETED");
    expect(run.actions).toHaveLength(3);
    expect(run.actions.map(action => action.at_ms)).toEqual([...run.actions.map(action => action.at_ms)].sort((a, b) => a - b));
    expect(run.request.length).toBeGreaterThan(0);
    expect(run.reply.length).toBeGreaterThan(0);
    expect(run.file.path).toMatch(/\.json$/);
    expect(run.file.note).toBe(`${run.file.records.length} records`);
    for (const { label, detail } of run.actions) {
      expect(label.length).toBeGreaterThan(0);
      expect(detail.length).toBeGreaterThan(0);
    }
    for (const record of run.file.records) {
      expect(record.title.length).toBeGreaterThan(0);
      expect(record.employer.length).toBeGreaterThan(0);
      expect(record.sources.length).toBeGreaterThan(0);
    }
    // Nothing composed, nothing code-shaped.
    const strings: string[] = [];
    const collect = (value: unknown) => {
      if (typeof value === "string") strings.push(value);
      else if (value && typeof value === "object") Object.values(value).forEach(collect);
    };
    collect(recording);
    for (const string of strings) expect(string).not.toMatch(/CODE-[A-Z0-9-]+|try a different approach or tool/);
  });
});

describe("the hero", () => {
  it("carries one headline, one sentence and one action into the workspace", async () => {
    await render(<LandingPage />);
    const hero = host.querySelector<HTMLElement>(".hero-card")!;
    // Exactly the sentence, space included — it copies and is read as written.
    expect(host.querySelectorAll("h1")).toHaveLength(1);
    expect(host.querySelector("h1")!.textContent).toBe(HERO_HEADLINE);
    expect(HERO_HEADLINE).toBe("Give Sandtable a task. Follow it through to the result.");
    // One sentence under it, in plain words — and no third paragraph.
    expect(hero.querySelectorAll("p")).toHaveLength(2);               // the eyebrow and the sentence, nothing else
    expect(host.querySelector(".hero-support")!.textContent).toBe(HERO_SUPPORT);
    expect(HERO_SUPPORT).toMatch(/^[^.;!?]+[.]$/);                    // one sentence, ending in its only full stop
    expect(HERO_SUPPORT.trim().split(/\s+/).length).toBeLessThanOrEqual(20);
    expect(HERO_SUPPORT).not.toMatch(/MCP|connector|workflow|artifact/i);
    // One action, and it opens the workspace chat.
    const actions = Array.from(hero.querySelectorAll("a, button"));
    expect(actions).toHaveLength(1);
    expect(actions[0].textContent?.trim()).toContain(HERO_ACTION.label);
    expect(actions[0].getAttribute("href")).toBe("/dashboard");
    expect(actions[0].className).toContain("btn-primary");
    // The eyebrow names the product, spelled as the product is.
    expect(hero.querySelector(".draft-eyebrow")!.textContent).toMatch(/SANDTABLE DOES THE WORK/);
    expect(text()).not.toMatch(/SANDBABLE|Start a sheet|stamp drawer|get-started/i);
    expect(host.querySelector("[data-testid='recorded-example']")).not.toBeNull();
    // No code-shaped "real run" sentence (the Phase 8 kind).
    expect(text()).not.toMatch(/CODE-[A-Z0-9-]+/);
  });

  it("puts the recorded run right after the action, with no other copy between", async () => {
    await render(<LandingPage />);
    const hero = host.querySelector(".hero-card")!;
    expect(hero.lastElementChild?.className).toBe("hero-actions");            // nothing in the hero follows the action
    expect(hero.nextElementSibling?.getAttribute("data-testid")).toBe("recorded-example");
    // In reading order: the eyebrow, the headline, the sentence, the action, the recorded run.
    expect(copyInOrder().slice(0, 8)).toEqual([
      "YOU DESCRIBE · SANDTABLE DOES THE WORK",
      "Give Sandtable a task.", "Follow it through to the result.",
      HERO_SUPPORT, HERO_ACTION.label,
      "A recorded run", "·", recordedDate(run.recorded_at),
    ]);
  });

  it("keeps its stars to 1–3 px in a layer of their own, still across renders and a theme switch", async () => {
    window.localStorage.setItem("agentos_theme", "dark");
    await render(<LandingPage />);
    const layer = host.querySelector(".hero-stars")!;
    expect(layer.getAttribute("aria-hidden")).toBe("true");                    // decoration, not content
    expect(layer.children).toHaveLength(STARS.length);
    STARS.forEach((star, index) => {
      const element = layer.children[index];
      const style = element.getAttribute("style") ?? "";
      expect(element.className).toBe(`star star-${star.shape}`);
      expect(style).toMatch(new RegExp(`top:\\s*${star.top}%`));
      expect(style).toMatch(new RegExp(`left:\\s*${star.left}%`));
      expect(style).toMatch(new RegExp(`width:\\s*${star.size}px`));
      expect(style).toMatch(new RegExp(`height:\\s*${star.size}px`));
      expect(style).toMatch(new RegExp(`--star-period:\\s*${star.period}s`));
      expect(style).toMatch(new RegExp(`--star-delay:\\s*${-star.delay}s`));
    });
    const markup = layer.innerHTML;
    // The page's own theme control stores the preference and sets the attribute.
    await act(async () => {
      window.localStorage.setItem("agentos_theme", "light");
      document.documentElement.setAttribute("data-theme", "light");
    });
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(scene.props!.mode).toBe("light");                                   // the scene re-skinned…
    expect(layer.innerHTML).toBe(markup);                                      // …and the stars did not move
    await act(async () => { Array.from(host.querySelectorAll("button")).find(b => b.textContent?.trim() === "0.5×")!.click(); });
    expect(layer.innerHTML).toBe(markup);
  });

  it("rests the stars when the scene is paused, or the tab is in the background", async () => {
    await render(<LandingPage />);
    const home = () => host.querySelector(".drafting-home")!.className;
    expect(home()).not.toMatch(/is-paused|is-background/);
    await act(async () => { Array.from(host.querySelectorAll("button")).find(b => b.getAttribute("aria-label") === "Pause scene")!.click(); });
    expect(home()).toContain("is-paused");
    await act(async () => { setVisibility("hidden"); });
    expect(home()).toContain("is-background");
    await act(async () => { setVisibility("visible"); });
    expect(home()).not.toContain("is-background");
  });
});

function setVisibility(state: string) {
  Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
  document.dispatchEvent(new Event("visibilitychange"));
}
