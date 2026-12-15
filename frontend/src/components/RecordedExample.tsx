"use client";

/**
 * Phase 9 §9.5 — one recorded run, replayed beside the hero.
 *
 * The transcript is cut from a real run by
 * scripts/phase9_record_example.py (see the file's `cut_by`); nothing here
 * is written by hand. The replay shows the same things Chat shows — the
 * request, each action as it happens, the answer and the file it saved —
 * at a readable pace, and says so. With reduced motion, or when the scene
 * is paused, every step is simply shown.
 */
import { useEffect, useRef, useState } from "react";
import { Check, FileJson, Pause, Play, RotateCcw } from "lucide-react";
// A tracked source file: the root .gitignore ignores every `data/` directory.
import recording from "@/content/recorded-example.json";

export interface RecordedAction { label: string; detail: string; at_ms: number }
export interface RecordedFile {
  name: string; path: string; note: string;
  records: { title: string; employer: string; sources: string[] }[];
}
export interface RecordedRun {
  run_id: string; recorded_at: string; status: string; ran_ms: number;
  request: string; actions: RecordedAction[]; reply: string; file: RecordedFile;
}
export interface Recording { cut_at: string; cut_by: string; cut_note?: string; run: RecordedRun }

/** How long each step stays on screen before the next one appears (milliseconds). */
export const PACE = { you: 1500, activity: 1250, sandtable: 1800 } as const;

const LABEL: Record<string, string> = {
  COMPLETED: "Completed", FAILED: "Did not finish", CANCELLED: "Stopped",
  NEEDS_REVIEW: "Needs review", EXPIRED: "Expired", RUNNING: "Running",
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** The run's own calendar date, in words. A fixed formatter rather than a
    locale's: the server and every browser must write the same date. */
export function recordedDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!match) return iso;
  return `${Number(match[3])} ${MONTHS[Number(match[2]) - 1]} ${match[1]}`;
}

export function ranFor(ms: number): string {
  if (ms < 1000) return `${(Math.round(ms / 10) / 100).toFixed(2)} s`;
  return `${Math.round(ms / 1000)} s`;
}

/** How long to wait after the `index`-th step has appeared: the request, then each action, then the answer. */
function paceOf(index: number, actions: number): keyof typeof PACE {
  if (index === 0) return "you";
  return index <= actions ? "activity" : "sandtable";
}

/** Appended to a step that has not appeared yet. Every step is in the DOM from
    the first frame and only its visibility changes, so the card has its size
    before anything appears and nothing else on the page moves. */
const pending = (revealed: boolean) => (revealed ? "" : " is-pending");

export default function RecordedExample({ paused, reducedMotion }: {
  /** The page's scene is paused — the replay rests too. */
  paused: boolean;
  reducedMotion: boolean;
}) {
  const data = recording as Recording;
  const run = data.run;
  // The replay in the run's own order: the request, each action, the answer, the file it saved.
  const steps = run.actions.length + 3;
  const still = reducedMotion || paused;
  const [shown, setShown] = useState(() => (still ? steps : 1));
  const [playing, setPlaying] = useState(() => !still);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Resting — reduced motion, or the scene paused at ANY point of the
  // replay — shows every step at once. (Derived, not synced: the page can
  // pause the scene a moment after mount, which left the replay at zero.)
  const visible = still ? steps : Math.min(shown, steps);
  const done = visible >= steps;
  const working = !still && playing && !done;

  useEffect(() => {
    if (!working) return;
    // Each step stays for its own pace once it has appeared.
    timer.current = setTimeout(
      () => setShown(count => Math.min(count + 1, steps)), PACE[paceOf(visible - 1, run.actions.length)]);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [visible, working, steps, run.actions.length]);

  function replay() {
    if (timer.current) clearTimeout(timer.current);
    setShown(1);
    setPlaying(true);
  }

  return (
    <section className="recorded-example" aria-labelledby="recorded-title" data-testid="recorded-example">
      <header className="recorded-head">
        <h2 id="recorded-title">A recorded run <span className="recorded-date">· {recordedDate(run.recorded_at)}</span></h2>
        <p className="recorded-meta">The run itself took {ranFor(run.ran_ms)} · replayed at a readable pace</p>
      </header>

      {/* No live region: the replay starts by itself, and a screen reader should not be told so on every visit. */}
      <div className="recorded-thread">
        <div className={`recorded-bubble recorded-you${pending(visible >= 1)}`}>
          <span className="recorded-who">You</span>
          <p>{run.request}</p>
        </div>
        {run.actions.map((action, index) => {
          // Only the action that appeared last is still in progress — never once the answer has come.
          const current = working && index === visible - 2;
          return (
            <div key={`${action.at_ms}-${index}`} className={`recorded-activity${pending(visible >= index + 2)}${current ? " is-current" : ""}`}>
              {current ? <span className="recorded-dots" aria-hidden="true"><span /><span /><span /></span> : <Check size={13} aria-hidden="true" />}
              {/* The product's own words, and under them what they meant. */}
              <span className="recorded-action-label">{action.label}</span>
              <span className="recorded-action-detail">{action.detail}</span>
            </div>
          );
        })}
        <div className={`recorded-bubble recorded-answer${pending(visible >= run.actions.length + 2)}`}>
          <span className="recorded-who">Sandtable</span>
          <p>{run.reply}</p>
        </div>
        {/* The saved file is the result. It is not a link: a visitor cannot open
            another account's artifact, and a button that goes nowhere would lie. */}
        <div className={`recorded-tracker${pending(done)}`} role="group" aria-label="The saved tracker">
          <div className="recorded-tracker-head">
            <FileJson size={14} aria-hidden="true" />
            <span className="recorded-file-name">{run.file.name}</span>
            <span className="recorded-file-path">{run.file.path}</span>
            <span className="recorded-file-note">{run.file.note}</span>
          </div>
          <ul className="recorded-roles">
            {run.file.records.map(record => (
              <li key={record.title}>
                <span className="recorded-role">{record.title}<span className="recorded-employer">{record.employer}</span></span>
                <span className="recorded-sources">
                  {record.sources.map(source => <span key={source} className="recorded-source-tag">{source}</span>)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <footer className="recorded-foot">
        {done && <span className={`recorded-status recorded-status-${run.status.toLowerCase()}`}>{LABEL[run.status] ?? run.status}</span>}
        {data.cut_note && (
          <details className="recorded-source">
            <summary>How this was recorded</summary>
            <p>{data.cut_note}</p>
          </details>
        )}
        {!still && (
          <div className="recorded-controls" role="group" aria-label="Replay controls">
            <button type="button" className="recorded-control" aria-label={playing ? "Pause replay" : "Play replay"} disabled={done}
                    onClick={() => setPlaying(value => !value)}>
              {playing ? <Pause size={13} aria-hidden="true" /> : <Play size={13} aria-hidden="true" />}
            </button>
            <button type="button" className="recorded-control" aria-label="Replay" onClick={replay}>
              <RotateCcw size={13} aria-hidden="true" />
            </button>
          </div>
        )}
      </footer>
    </section>
  );
}
