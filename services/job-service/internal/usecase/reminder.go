package usecase

import (
	"time"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

// Which reminders a signed contract is due (plan 2026-10-22-dot3-phan-c, Q5). Pure: the round reads the
// facts, this decides, the round writes; tested on its own with a table of clocks.

// ReminderTimings are the reminder delays, the same for every contract (read from the environment).
type ReminderTimings struct {
	PlanAfter       time.Duration // signed, still no start plan: level 1
	OverdueAfter    time.Duration // from the start day's beginning, no response: level 2
	FinalAfter      time.Duration // from when level 2 was sent, no response: level 3
	MilestoneBefore time.Duration // before a milestone's deadline: level 1
}

// dueReminder is one reminder to send.
type dueReminder struct {
	Kind         string
	Level        int
	MilestoneSeq int
	Anchor       string
}

// vnDayStart is 00:00 in Vietnam of date ("YYYY-MM-DD", read from the database).
func vnDayStart(date string) time.Time {
	d, _ := time.ParseInLocation(time.DateOnly, date, vnLoc)
	return d
}

// dueReminders lists the reminders f is due at now. A milestone's deadline is the end of its due date
// in Vietnam; done holds the milestones finished on the board, which are never reminded of. The start
// series moves one level per call and each level waits its delay after the previous one was sent.
func dueReminders(f *repository.ReminderFacts, done map[int]bool, now time.Time, tm ReminderTimings) []dueReminder {
	sentAt := func(kind string, seq int, anchor string) (time.Time, bool) {
		for _, r := range f.Reminders {
			if r.Kind == kind && r.MilestoneSeq == seq && r.Anchor == anchor {
				return r.At, true
			}
		}
		return time.Time{}, false
	}
	reached := func(t time.Time) bool { return !now.Before(t) }
	var out []dueReminder
	if p := f.Plan; p == nil {
		if _, ok := sentAt(reminderPlanMissing, 0, anchorSigned); !ok && f.Contract.SignedAt != nil && reached(f.Contract.SignedAt.Add(tm.PlanAfter)) {
			out = append(out, dueReminder{Kind: reminderPlanMissing, Level: 1, Anchor: anchorSigned})
		}
	} else if f.LastResponse == nil || !f.LastResponse.After(p.At) {
		// level 1 at the start day's beginning, or a full delay after a plan made on the start day itself;
		// each later level counts from when the one before was really sent, so a late round or a second pod
		// right behind it never sends two levels at once
		a, first := planAnchor(p), vnDayStart(p.StartDate)
		if !p.At.Before(first) {
			first = p.At.Add(tm.OverdueAfter)
		}
		l1At, l1 := sentAt(reminderStartDue, 0, a)
		l2At, l2 := sentAt(reminderStartOverdue, 0, a)
		_, l3 := sentAt(reminderStartFinal, 0, a)
		switch {
		case !l1 && reached(first):
			out = append(out, dueReminder{Kind: reminderStartDue, Level: 1, Anchor: a})
		case l1 && !l2 && reached(l1At.Add(tm.OverdueAfter)):
			out = append(out, dueReminder{Kind: reminderStartOverdue, Level: 2, Anchor: a})
		case l2 && !l3 && reached(l2At.Add(tm.FinalAfter)):
			out = append(out, dueReminder{Kind: reminderStartFinal, Level: 3, Anchor: a})
		}
	}
	for _, m := range f.Milestones {
		if done[m.Seq] {
			continue
		}
		a, deadline := dueAnchor(m), vnDayStart(m.DueDate).AddDate(0, 0, 1)
		_, soon := sentAt(reminderMilestoneDueSoon, m.Seq, a)
		_, over := sentAt(reminderMilestoneOverdue, m.Seq, a)
		switch {
		case reached(deadline):
			if !over {
				out = append(out, dueReminder{Kind: reminderMilestoneOverdue, Level: 2, MilestoneSeq: m.Seq, Anchor: a})
			}
		case reached(deadline.Add(-tm.MilestoneBefore)) && !soon:
			out = append(out, dueReminder{Kind: reminderMilestoneDueSoon, Level: 1, MilestoneSeq: m.Seq, Anchor: a})
		}
	}
	return out
}

// doneMilestoneSeqs is the set of milestones whose cards on the board are all done (100% of at least
// one unit). A contract without a board has none.
func doneMilestoneSeqs(progress []MilestoneProgress) map[int]bool {
	out := map[int]bool{}
	for _, p := range progress {
		if p.UnitsTotal > 0 && p.Percent == 100 {
			out[p.Seq] = true
		}
	}
	return out
}

// hasMilestoneReminder reports whether any of ds is about a milestone (the round then reads the board).
func hasMilestoneReminder(ds []dueReminder) bool {
	for _, d := range ds {
		if d.MilestoneSeq > 0 {
			return true
		}
	}
	return false
}
