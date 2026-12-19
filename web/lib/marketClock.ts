// Market clock: is XETRA or NYSE in its regular session right now? Computed in each
// exchange's own time zone (so daylight-saving changes are handled by the browser's time-zone
// database), with the public holidays published in the nightly snapshot.

export type ExchangeCode = "XETRA" | "NYSE";

interface ExchangeSpec {
  code: ExchangeCode;
  timeZone: string;
  opens: number; // minutes after local midnight
  closes: number;
}

export const EXCHANGES: readonly ExchangeSpec[] = [
  { code: "XETRA", timeZone: "Europe/Berlin", opens: 9 * 60, closes: 17 * 60 + 30 },
  { code: "NYSE", timeZone: "America/New_York", opens: 9 * 60 + 30, closes: 16 * 60 },
];

export type Holidays = Partial<Record<ExchangeCode, readonly string[]>>;

export interface SessionState {
  code: ExchangeCode;
  open: boolean;
  holiday: boolean;
  /** Local wall-clock time at the exchange, "HH:MM". */
  localTime: string;
}

interface LocalParts {
  date: string; // YYYY-MM-DD
  weekday: number; // 1 = Monday … 7 = Sunday
  minutes: number;
  hhmm: string;
}

const formatters = new Map<string, Intl.DateTimeFormat>();
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function localParts(now: Date, timeZone: string): LocalParts {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    formatters.set(timeZone, f);
  }
  const p = Object.fromEntries(f.formatToParts(now).map((x) => [x.type, x.value]));
  const hour = Number(p.hour);
  const minute = Number(p.minute);
  return {
    date: `${p.year}-${p.month}-${p.day}`,
    weekday: WEEKDAYS.indexOf(p.weekday) + 1,
    minutes: hour * 60 + minute,
    hhmm: `${p.hour}:${p.minute}`,
  };
}

export function sessionState(now: Date, ex: ExchangeSpec, holidays: Holidays = {}): SessionState {
  const local = localParts(now, ex.timeZone);
  const weekday = local.weekday <= 5;
  const holiday = weekday && (holidays[ex.code] ?? []).includes(local.date);
  const open = weekday && !holiday && local.minutes >= ex.opens && local.minutes < ex.closes;
  return { code: ex.code, open, holiday, localTime: local.hhmm };
}

export const marketSessions = (now: Date, holidays: Holidays = {}): SessionState[] =>
  EXCHANGES.map((ex) => sessionState(now, ex, holidays));

/** True while at least one exchange is trading: the only time live data is worth fetching. */
export const anyMarketOpen = (now: Date, holidays: Holidays = {}): boolean =>
  marketSessions(now, holidays).some((s) => s.open);
