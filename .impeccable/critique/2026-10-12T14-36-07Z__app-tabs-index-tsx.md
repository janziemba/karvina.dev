---
target: home screen (app/(tabs)/index.tsx)
total_score: 26
max_score: 40
na_heuristics: 
p0_count: 0
p1_count: 3
target_identity: "file:/Users/finch/Documents/kamvkarvine/app/(tabs)/index.tsx"
target_fingerprint: "sha256:de47ad2c4b463d237645cb86cabb7e9dba79d79e450f020ca8c02aca99cb931f"
target_path: /Users/finch/Documents/kamvkarvine/app/(tabs)/index.tsx
timestamp: 2026-10-12T14-36-07Z
slug: app-tabs-index-tsx
closed: true
---
Method: dual-agent (A: aa56c00056309fbd4 · B: a4572451d4ebb263f)

# Critique: home screen (app/(tabs)/index.tsx + components)

Score: 26/40 (Acceptable). Heuristics: 1=3, 2=3, 3=3, 4=2, 5=3, 6=3, 7=2, 8=2, 9=2, 10=2.

Design specificity: category-interchangeable. Coherent slate/amber system, but nothing says Karvina; "Town Noticeboard" exists in rules, not on screen.

Detector: 3 advisory design-system drift findings (app/+html.tsx:31 radius 6px; app/udalost/[slug].tsx:286 rgba(0,0,0,.95); components/EventCard.tsx:67 10px type). No classic anti-patterns. Overlay not attempted.

Evidence: first event link at 69% (desktop) / 76% (mobile) of viewport and it is a year-long exhibition; today's events start at 130% / 150%. 23 filter controls (1 input + 7 + 10 + 5), 22 chips 30px tall, 69 text nodes at 12px and 5 at 10px, 8 horizontal scrollers at 390px, 22+ Tab stops before first event. Contrast fine (min 7.87:1).

## Priority issues
- [P1] First viewport doesn't answer "what's on tonight" (index.tsx:250-304, FilterBar.tsx) -> distill, layout
- [P1] Filter panel: 23 controls, 3x "Vse", clipped rows, 22+ tab stops (FilterBar.tsx:92-111,160-179,230-249) -> distill, clarify
- [P1] Type and touch targets too small for seniors/families; DESIGN.md Quiet Type Rule must be amended (FilterBar.tsx:98,105,198; EventCard.tsx:65-70) -> typeset, adapt
- [P2] 300px horizontal day rails hide events, no scroll cues (DaySection.tsx:23-40) -> layout
- [P2] Poster tile too tall, time/venue buried, "00:00" shown (EventCard.tsx:104-158) -> layout, polish
- [P3] Drift from DESIGN.md (rounded detail page: [slug].tsx:206,222,251,515,560; amber on non-interactive headings) and thin local identity -> polish, bolder

## Persona red flags
Casey: first mobile screen is header + filters; chip rows clipped mid-label; 30px chips; rail swipes fight vertical scroll.
Sam: 22+ Tab stops to first event; two-axis scroll reflow risk at 200% zoom; meaningless "00:00" in tile labels; skip-link order untested.
Marie (68, Sunday concert): overlapping date chips, 12px targets, search misses category labels, "Podrobnosti" unclear, calendar button is the quieter one.

## Minor observations
Filler intro copy; "Podrobnosti" should say where it goes; empty-filter state has no reset; no search clear; scroll end is a bare spinner; detail page bottom third empty with 20-22px link targets; pointerEvents deprecation warning; 18px day headings quieter than amber section heading.

## Questions
- Open with only "Dnes vecer" (max 3) + "Zobrazit dalsi dny"?
- Is 9 categories x 4 audiences a feature or a data-model leak?
- What would unmistakably-Karvina look like, and which DESIGN.md don'ts would it break?
