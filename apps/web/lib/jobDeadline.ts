// Free, rule-based timeline warnings in the job wizard (ADR-059 §4.5). They only warn: the server
// still decides (deadline in (today, today+365], validate.go) and Publish is never blocked here.
import { addDays } from './jobs';

export type DeadlineWarning = 'past_or_today' | 'too_far' | 'shorter_than_effort' | 'duration_below_effort';

const MAX_DAYS = 365;
const YMD = /^\d{4}-\d{2}-\d{2}$/;

export interface TimelineInput {
  effortDays?: number;
  durationDays?: number;
  /** YYYY-MM-DD, or '' while unset. */
  deadline: string;
  /** Today on the calendar in Vietnam, YYYY-MM-DD. */
  today: string;
}

/** Calendar days from `from` to `to` (both YYYY-MM-DD). */
function span(from: string, to: string): number {
  const ms = (s: string) => Date.parse(`${s}T00:00:00Z`);
  return Math.round((ms(to) - ms(from)) / 86_400_000);
}

export function deadlineWarnings({ effortDays, durationDays, deadline, today }: TimelineInput): DeadlineWarning[] {
  const out: DeadlineWarning[] = [];
  if (YMD.test(deadline)) {
    if (deadline <= today) out.push('past_or_today');
    else if (deadline > addDays(today, MAX_DAYS)) out.push('too_far');
    else if (effortDays && span(today, deadline) < effortDays) out.push('shorter_than_effort');
  }
  if (effortDays && durationDays && durationDays < effortDays) out.push('duration_below_effort');
  return out;
}
