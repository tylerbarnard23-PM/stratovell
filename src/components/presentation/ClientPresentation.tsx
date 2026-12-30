"use client";

import * as React from "react";
import { ChevronLeft, ChevronRight, Maximize2, Minimize2 } from "lucide-react";
import type { MeetingContent } from "@/domain/meetingContent";
import { PRESENTATION_SAMPLE_LABEL } from "@/domain/legal";
import type { ScopeExplanation } from "@/engines/calculationExplain";
import { PRESENTATION_SECTIONS, sectionFromHash, stepForKey } from "./presentationNav";
import { ChangesSection, ConsiderationsSection, NextStepsSection, OverviewSection, PortfolioSection, type PresentationDocuments } from "./PresentationSections";

// CLIENT_PRESENTATION.md §3.4: the advisor-led, screen-first presentation of one approved version. A version band that
// says which version is shown, that its figures are frozen as approved and that it is read-only; five sections are moved
// through with Previous and Next, the section list, or the Left and Right arrows (every scrolling key scrolls). The fixed
// footer keeps the sample label and the version in view at every width and in full screen. Moving, expanding, switching
// to the document or entering full screen changes nothing but this view: the section is kept in the URL hash only, and
// nothing is written to the workspace.

const SHORT = ["Overview", "Portfolio", "Changes", "Considerations", "Next steps"] as const;

function useFullscreen() {
  const [on, setOn] = React.useState(false);
  const [can, setCan] = React.useState(false);
  React.useEffect(() => {
    setCan(typeof document !== "undefined" && !!document.fullscreenEnabled && typeof document.documentElement.requestFullscreen === "function");
    const sync = () => setOn(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  const toggle = React.useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => undefined);
    else void document.documentElement.requestFullscreen?.().catch(() => undefined);
  }, []);
  return { on, can, toggle };
}

/** Arrow keys stay with a control that uses them, or with a region that scrolls sideways. */
function ownsKeys(target: EventTarget | null, key: string): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.closest("input, textarea, select, [contenteditable='true'], [role='slider'], [role='tablist']")) return true;
  if ((key === "ArrowLeft" || key === "ArrowRight") && target !== document.body && target.scrollWidth > target.clientWidth + 1) return true;
  return false;
}

export function ClientPresentation({
  content,
  explanation,
  documents,
  onShowDocument,
  backHref,
}: {
  content: MeetingContent;
  explanation: ScopeExplanation | null;
  documents: PresentationDocuments;
  onShowDocument: () => void;
  backHref: string;
}) {
  const count = PRESENTATION_SECTIONS.length;
  const [index, setIndex] = React.useState(() => (typeof window === "undefined" ? 0 : sectionFromHash(window.location.hash)));
  const [announce, setAnnounce] = React.useState("");
  const heading = React.useRef<HTMLHeadingElement>(null);
  const moved = React.useRef(false);
  const full = useFullscreen();
  const band = React.useRef<HTMLElement>(null);
  const foot = React.useRef<HTMLElement>(null);
  const steps = React.useRef<HTMLOListElement>(null);

  // Keyboard focus and scrolled-to controls stay clear of the sticky band and the fixed footer (WCAG 2.4.11), and the
  // last lines of a section scroll clear of the footer: both follow the band's and footer's measured heights, which
  // change with the width, the text size and the browser's zoom.
  const page = React.useRef<HTMLElement>(null);
  React.useEffect(() => {
    const root = document.documentElement;
    const was = { top: root.style.scrollPaddingTop, bottom: root.style.scrollPaddingBottom };
    const fit = () => {
      const top = band.current && getComputedStyle(band.current).position === "sticky" ? band.current.offsetHeight : 0;
      const bottom = foot.current?.offsetHeight ?? 0;
      root.style.scrollPaddingTop = `${top + 12}px`;
      root.style.scrollPaddingBottom = `${bottom + 12}px`;
      if (page.current) page.current.style.paddingBottom = `${bottom + 32}px`;
    };
    fit();
    window.addEventListener("resize", fit);
    const watch = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fit);
    if (watch && band.current) watch.observe(band.current);
    if (watch && foot.current) watch.observe(foot.current);
    return () => {
      window.removeEventListener("resize", fit);
      watch?.disconnect();
      root.style.scrollPaddingTop = was.top;
      root.style.scrollPaddingBottom = was.bottom;
    };
  }, []);

  const go = React.useCallback(
    (next: number) => {
      const i = Math.max(0, Math.min(count - 1, next));
      setIndex((cur) => {
        if (cur !== i) moved.current = true;
        return i;
      });
    },
    [count]
  );

  // The URL hash follows the section (replaced, so Back still returns to Deliver); a hash typed or linked moves to it.
  React.useEffect(() => {
    const id = PRESENTATION_SECTIONS[index].id;
    if (window.location.hash !== `#${id}`) window.history.replaceState(window.history.state, "", `#${id}`);
    if (!moved.current) return;
    moved.current = false;
    setAnnounce(`Section ${index + 1} of ${count}: ${PRESENTATION_SECTIONS[index].title}`);
    window.scrollTo({ top: 0 });
    const current = steps.current?.querySelector<HTMLElement>('[aria-current="step"]');
    if (current && steps.current) steps.current.scrollLeft = Math.max(0, current.offsetLeft - (steps.current.clientWidth - current.offsetWidth) / 2);
    heading.current?.focus({ preventScroll: true });
  }, [index, count]);
  React.useEffect(() => {
    const onHash = () => go(sectionFromHash(window.location.hash));
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [go]);
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || ownsKeys(e.target, e.key)) return;
      const next = stepForKey(e, index, count);
      if (next == null) return;
      e.preventDefault();
      go(next);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, count, go]);

  const section = PRESENTATION_SECTIONS[index];
  const v = content.version;
  const prev = index > 0 ? PRESENTATION_SECTIONS[index - 1] : null;
  const next = index < count - 1 ? PRESENTATION_SECTIONS[index + 1] : null;
  const button =
    "inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-[13px] font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-300";

  return (
    <div className="min-h-screen bg-canvas font-sans text-[16px] text-ink-900 antialiased" data-testid="client-presentation" data-section={section.id}>
      <h1 className="sr-only">{`${content.household}: proposal presentation`}</h1>
      <header ref={band} className="z-20 bg-navy-800 md:sticky md:top-0 text-white shadow-[0_1px_0_rgba(255,255,255,0.08)]" data-testid="presentation-band">
        <div className="mx-auto flex max-w-[1180px] flex-wrap items-center gap-x-6 gap-y-2 px-4 py-2.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            {content.firm.logo && <img src={content.firm.logo} alt={`${content.firm.name} logo`} className="h-8 w-auto rounded-sm bg-white p-0.5" />}
            <div className="min-w-0">
              <p className="truncate text-[12px] text-navy-100">{content.firm.name}</p>
              <p className="truncate font-serif text-[17px] leading-tight">{content.household}</p>
            </div>
          </div>
          <div className="min-w-0 basis-full border-l-2 border-gold-300 pl-3 sm:basis-0 sm:flex-1" data-testid="presentation-version">
            <p className="text-[13px] font-semibold">{v ? `Approved version ${v.number}` : "Draft for advisor review"}</p>
            <p className="text-[12px] leading-snug text-navy-100">
              {v && `Figures as approved on ${v.approvedAt}. `}
              Read-only view<span className="hidden md:inline">: not an issued document, a signed agreement or a trading authorization</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button type="button" onClick={onShowDocument} className={`${button} border border-white/40 text-white hover:bg-white/10`} data-testid="presentation-show-document">
              Show the document
            </button>
            {full.can && (
              <button
                type="button"
                onClick={full.toggle}
                aria-pressed={full.on}
                className={`${button} ${full.on ? "bg-gold-300 text-navy-900 hover:bg-gold-200" : "border border-white/40 text-white hover:bg-white/10"}`}
                data-testid="presentation-fullscreen"
              >
                {full.on ? <Minimize2 className="h-4 w-4" aria-hidden /> : <Maximize2 className="h-4 w-4" aria-hidden />}
                {full.on ? "Exit full screen" : "Full screen"}
              </button>
            )}
            <a href={backHref} className={`${button} text-white underline-offset-2 hover:underline`} data-testid="presentation-back">
              Back to Deliver
            </a>
          </div>
        </div>
        <nav aria-label="Presentation sections" className="border-t border-white/10">
          <ol ref={steps} className="mx-auto flex max-w-[1180px] list-none gap-1 overflow-x-auto px-2 py-1.5 sm:px-4">
            {PRESENTATION_SECTIONS.map((s, i) => (
              <li key={s.id} className="shrink-0">
                <a
                  href={`#${s.id}`}
                  aria-current={i === index ? "step" : undefined}
                  onClick={(e) => {
                    e.preventDefault();
                    go(i);
                  }}
                  className={`flex h-9 items-center gap-2 rounded-md px-2.5 text-[13px] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-gold-300 ${i === index ? "bg-white text-navy-900" : "text-navy-100 hover:bg-white/10 hover:text-white"}`}
                  data-testid={`presentation-nav-${s.id}`}
                >
                  <span className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] tabular ${i === index ? "bg-navy-800 text-white" : "border border-white/40"}`} aria-hidden>
                    {i + 1}
                  </span>
                  <span>{SHORT[i]}</span>
                </a>
              </li>
            ))}
          </ol>
        </nav>
      </header>

      {content.blocked && (
        <div className="mx-auto max-w-[1180px] px-4 pt-5 sm:px-6">
          <div role="note" className="space-y-1.5 rounded-md bg-warning-50 px-4 py-3 text-[14px] leading-relaxed text-ink-800 ring-1 ring-inset ring-warning-500/40" data-testid="presentation-blocked">
            <p className="font-semibold">{`These figures are frozen as approved${v ? ` on ${v.approvedAt}` : ""} and don't reflect later changes in the workspace.`}</p>
            <p>{`As of ${content.blocked.checkedText}, final documents can't be issued from this version:`}</p>
            <ul className="list-disc pl-5">
              {content.blocked.reasons.map((r, i) => (
                <li key={i}>{r.detail ? `${r.label}: ${r.detail}` : r.label}</li>
              ))}
            </ul>
            <p>To issue documents, resolve this in the workspace and approve a new version. Refreshing data doesn&apos;t update or restore this version, which stays as approved.</p>
            <a href={backHref} className="inline-flex min-h-9 items-center font-medium text-navy-700 underline underline-offset-2 hover:text-navy-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy-600" data-testid="presentation-blocked-deliver">
              Go to Deliver
            </a>
          </div>
        </div>
      )}

      <main ref={page} className="mx-auto max-w-[1180px] px-4 pb-36 pt-8 sm:px-6 lg:pt-12">
        <p className="text-[13px] text-ink-600">{`${index + 1} of ${count}`}</p>
        <h2 ref={heading} tabIndex={-1} className="mt-1 font-serif text-[2rem] leading-tight text-ink-900 outline-none sm:text-[2.5rem]" data-testid="presentation-heading">
          {section.title}
        </h2>
        <div className="mt-8" data-testid={`presentation-section-${section.id}`}>
          {section.id === "overview" && <OverviewSection content={content} />}
          {section.id === "portfolio" && <PortfolioSection content={content} explanation={explanation} />}
          {section.id === "changes" && <ChangesSection content={content} />}
          {section.id === "considerations" && <ConsiderationsSection content={content} />}
          {section.id === "next-steps" && <NextStepsSection content={content} documents={documents} backHref={backHref} />}
        </div>
      </main>

      <footer ref={foot} className="fixed inset-x-0 bottom-0 z-20 border-t border-ink-100 bg-white/95 backdrop-blur" data-testid="presentation-footer">
        {/* A short viewport (a landscape phone, or 300–400% zoom) gets a compact footer so a focused control fits above it;
            the sample label stays, and the version is in the band. */}
        <div className="mx-auto flex max-w-[1180px] items-center justify-between gap-3 px-4 py-2.5 sm:px-6 [@media(max-height:480px)]:py-1">
          <button
            type="button"
            onClick={() => go(index - 1)}
            disabled={!prev}
            className="inline-flex h-11 min-w-[44px] items-center gap-1.5 rounded-md border border-ink-200 bg-white [@media(max-height:480px)]:h-9 px-3 text-[14px] font-medium text-ink-900 hover:bg-slatey-50 disabled:invisible focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy-600"
            data-testid="presentation-prev"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden />
            <span className="sr-only whitespace-nowrap sm:not-sr-only">{prev ? `Previous: ${SHORT[index - 1]}` : "Previous"}</span>
          </button>
          <div className="min-w-0 flex-1 text-center">
            <p className="mx-auto w-fit rounded bg-warning-50 px-2 py-0.5 text-[11px] font-semibold tracking-wide text-ink-900 ring-1 ring-inset ring-warning-500/50" data-testid="presentation-sample">
              {PRESENTATION_SAMPLE_LABEL}
            </p>
            <p className="mt-0.5 truncate text-[12px] text-ink-600 [@media(max-height:480px)]:hidden" data-testid="presentation-footer-version">
              {v ? `Approved version ${v.number}, approved ${v.approvedAt}. Fingerprint ${v.fingerprint}.` : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={() => go(index + 1)}
            disabled={!next}
            className="inline-flex h-11 min-w-[44px] items-center gap-1.5 rounded-md bg-navy-700 [@media(max-height:480px)]:h-9 px-4 text-[14px] font-medium text-white hover:bg-navy-600 disabled:invisible focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy-600"
            data-testid="presentation-next"
          >
            <span className="sr-only whitespace-nowrap sm:not-sr-only">{next ? `Next: ${SHORT[index + 1]}` : "Next"}</span>
            <ChevronRight className="h-4 w-4" aria-hidden />
          </button>
        </div>
      </footer>
      <p className="sr-only" aria-live="polite" data-testid="presentation-announce">
        {announce}
      </p>
    </div>
  );
}
