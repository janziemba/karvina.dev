/** The nine parts of Karviná, as the RÚIAN register and the TS Karviná documents name them (`darkov` is "Lázně Darkov"). */
export type PartId =
  | 'frystat'
  | 'doly'
  | 'darkov'
  | 'nove-mesto'
  | 'mizerov'
  | 'hranice'
  | 'raj'
  | 'stare-mesto'
  | 'louky';

/** A day in the year of the schedule, `YYYY-MM-DD`. Plain text on purpose: no time zone, no Date objects to get wrong. */
export type IsoDate = string;

/** 0 = Monday … 6 = Sunday (ISO order, not JavaScript's). */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/**
 * One line of a schedule: a single day, or a run of days that repeats weekly. It is exactly what an iCalendar event with
 * an RRULE can say, so a schedule is the same thing on the page and in the calendar file.
 */
export type Series = {
  /** The first day. For a repeating series it is a real occurrence (it is the event's DTSTART). */
  start: IsoDate;
  /** The last day a repeating series may fall on. Without it, the series is the single day `start`. */
  until?: IsoDate;
  /** Repeat every N weeks; 1 when left out. */
  everyWeeks?: number;
  /** Which weekdays of the week it falls on; the weekday of `start` when left out. */
  days?: Weekday[];
  /** A line for this series only ("Velikonoční pondělí: svoz v neděli"). */
  note?: string;
};

/** Where a figure on the page comes from; the documents are listed at the bottom of the page. */
export type SourceId = 'brko' | 'letak' | 'rd120';
