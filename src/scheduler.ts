import { createEmptyCard, fsrs, type Grade } from "ts-fsrs";
import { activeProblems, problems as catalog } from "./catalog";
import type { StoredCard, StudyState, Problem, Settings } from "./types";
const reviewOptions = {
  enable_fuzz: false,
  enable_short_term: false,
  maximum_interval: 365,
};
const engine = fsrs({ ...reviewOptions, request_retention: 0.9 });
const beginnerEngine = fsrs({ ...reviewOptions, request_retention: 0.95 });
const DAY = 86400000;
export function addDays(day: string, n: number) {
  return new Date(Date.parse(day + "T12:00:00Z") + n * DAY)
    .toISOString()
    .slice(0, 10);
}
export function dayDiff(a: string, b: string) {
  return Math.round(
    (Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / DAY,
  );
}
export function planEndDate(settings: Settings) {
  return settings.planMode === "deadline" && settings.finishDate !== undefined
    ? settings.finishDate
    : addDays(settings.startDate, settings.weeks * 7 - 1);
}
export function todayIn(timezone: string, now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  return ["year", "month", "day"]
    .map((k) => parts.find((p) => p.type === k)!.value)
    .join("-");
}
export function reviewDay(day: string, state?: StudyState) {
  const breaks = new Set(state?.planning?.breaks ?? []);
  let next = day;
  while (breaks.has(next)) next = addDays(next, 1);
  return next;
}
// A soft count target: never hide overdue work or delay failed retries.
export const REVIEW_TARGET = 7;
function isExtraReviewAttempt(
  state: StudyState,
  attempt: StudyState["history"][number],
) {
  return (
    attempt.previous !== null &&
    attempt.previous.due > attempt.day &&
    Object.entries(state.planning?.days ?? {}).some(
      ([date, adjustment]) =>
        date <= attempt.day && adjustment.reviews?.includes(attempt.problemId),
    )
  );
}
export function reviewSlot(
  day: string,
  state?: StudyState,
  problemId?: string,
  unallocatedIds?: ReadonlySet<string>,
) {
  const first = reviewDay(day, state);
  if (!state) return first;
  const counts = new Map<string, number>();
  const activeIds = new Set(activeProblems(state).map((p) => p.id));
  for (const [id, p] of Object.entries(state.progress)) {
    if (
      id === problemId ||
      unallocatedIds?.has(id) ||
      !activeIds.has(id) ||
      catalog.find((problem) => problem.id === id)?.review === false
    )
      continue;
    const date = reviewDay(p.due, state);
    counts.set(date, (counts.get(date) ?? 0) + 1);
  }
  // The explicit, temporary limit also counts reviews already completed.
  const window = state.planning?.reviewWindow;
  for (const attempt of state.history)
    if (
      !attempt.wasNew &&
      !isExtraReviewAttempt(state, attempt) &&
      activeIds.has(attempt.problemId) &&
      window &&
      attempt.day >= window.start &&
      attempt.day <= window.end
    )
      counts.set(attempt.day, (counts.get(attempt.day) ?? 0) + 1);
  let available = first;
  while (
    window &&
    available >= window.start &&
    available <= window.end &&
    (counts.get(available) ?? 0) >= window.maxPerDay
  )
    available = reviewDay(addDays(available, 1), state);
  if (window && first >= window.start && first <= window.end) return available;
  let best = first;
  let candidate = first;
  // Fixed three-study-day window, not an unbounded search for an empty day.
  for (let i = 0; i < 3; i++) {
    const count = counts.get(candidate) ?? 0;
    if (window && candidate >= window.start && candidate <= window.end) {
      if (count < window.maxPerDay) return candidate;
      candidate = reviewDay(addDays(candidate, 1), state);
      i--;
      continue;
    }
    if (count < REVIEW_TARGET) return candidate;
    if (count < (counts.get(best) ?? 0)) best = candidate;
    candidate = reviewDay(addDays(candidate, 1), state);
  }
  return best;
}
export function moveReview(
  progress: StudyState["progress"][string],
  due: string,
) {
  progress.due = due;
  if (progress.card) {
    progress.card.due = due + "T12:00:00.000Z";
    if (progress.card.last_review)
      progress.card.scheduled_days = Math.max(
        0,
        dayDiff(progress.card.last_review.slice(0, 10), due),
      );
  }
}
function availableDays(start: string, end: string, state: StudyState) {
  let count = 0;
  const breaks = new Set(state.planning?.breaks ?? []);
  for (let date = start; date <= end; date = addDays(date, 1))
    if (!breaks.has(date)) count++;
  return count;
}
export function nextReview(
  stored: StoredCard | null,
  rating: 1 | 2 | 3 | 4,
  day: string,
  state?: StudyState,
  problemId?: string,
) {
  const now = new Date(day + "T12:00:00Z");
  const card = stored
    ? {
        ...stored,
        due: new Date(stored.due),
        last_review: stored.last_review
          ? new Date(stored.last_review)
          : undefined,
      }
    : createEmptyCard(now);
  const scheduler =
    state?.settings.curriculum === "grind-75-beginner"
      ? beginnerEngine
      : engine;
  const result = scheduler.next(card, now, rating as Grade).card;
  // Coding practice is day-based. Lapses get a next-study-day retry;
  // stability/difficulty still come from FSRS, not a reset to an empty card.
  const interval = rating === 1 ? 1 : Math.max(1, result.scheduled_days);
  const requested = reviewDay(addDays(day, interval), state);
  const due =
    rating === 1 &&
    !(
      state?.planning?.reviewWindow &&
      requested >= state.planning.reviewWindow.start &&
      requested <= state.planning.reviewWindow.end
    )
      ? reviewDay(requested, state)
      : reviewSlot(requested, state, problemId);
  result.due = new Date(due + "T12:00:00Z");
  result.scheduled_days = dayDiff(day, due);
  return {
    due,
    card: {
      ...result,
      due: result.due.toISOString(),
      last_review: result.last_review?.toISOString(),
    } as StoredCard,
  };
}
export function studyWeek(s: StudyState, day: string) {
  const weekday = new Date(day + "T12:00:00Z").getUTCDay();
  const start = addDays(day, -((weekday + 6) % 7));
  const end = addDays(start, 6);
  const index = Math.max(0, Math.floor(dayDiff(s.settings.startDate, day) / 7));
  // Older overrides used the plan's weekday. Keep them in the calendar
  // week containing their key, with an explicit Monday override taking priority.
  const overrides = s.planning?.weeks ?? {};
  const legacyKey = Object.keys(overrides)
    .sort()
    .find((key) => key >= start && key <= end);
  const hours =
    overrides[start] ?? (legacyKey ? overrides[legacyKey] : undefined);
  const activeStart =
    s.settings.startDate > start ? s.settings.startDate : start;
  const fraction = Math.max(0, Math.min(7, dayDiff(activeStart, end) + 1)) / 7;
  const goalMinutes = Math.round((hours ?? s.settings.hours * fraction) * 60);
  const attempts = s.history.filter((a) => a.day >= start && a.day <= end);
  const doneMinutes = attempts.reduce((n, a) => n + a.minutes, 0);
  const beforeToday = attempts
    .filter((a) => a.day < day)
    .reduce((n, a) => n + a.minutes, 0);
  const daysLeft = availableDays(day < activeStart ? activeStart : day, end, s);
  // Today's completed time must not shrink today's assignment while doing it.
  const autoMinutes = Math.min(
    1440,
    daysLeft ? Math.ceil(Math.max(0, goalMinutes - beforeToday) / daysLeft) : 0,
  );
  return {
    start,
    end,
    index,
    goalMinutes,
    doneMinutes,
    daysLeft,
    autoMinutes,
    remainingMinutes: Math.max(0, goalMinutes - doneMinutes),
  };
}
export function awaitingEvening(s: StudyState, id: string, day: string) {
  const marked = s.morningStudy?.[id];
  return (
    !!marked &&
    marked <= day &&
    !s.history.some(
      (a) => a.problemId === id && a.day >= marked && a.day <= day,
    )
  );
}
export function scheduledReviews(s: StudyState, day: string): Problem[] {
  if (s.planning?.breaks?.includes(day)) return [];
  const manual = new Set(s.planning?.days[day]?.reviews ?? []);
  const done = new Set(
    s.history.filter((a) => a.day === day).map((a) => a.problemId),
  );
  return activeProblems(s).filter(
    (p) =>
      p.review !== false &&
      !!s.progress[p.id] &&
      !done.has(p.id) &&
      (reviewDay(s.progress[p.id].due, s) === day || manual.has(p.id)),
  );
}
// Alternate the two first-pass tracks. Reconstruct today's candidates before
// removing today's completions so an early finish never adds replacement work.
function learningOrder(problems: Problem[], state: StudyState, day: string) {
  if (state.settings.curriculum === "grind-75-beginner") return problems;
  const algorithms = problems.filter((p) => !p.course);
  const courses = problems.filter((p) => !!p.course);
  const activeIds = new Set(activeProblems(state).map((p) => p.id));
  const previous = state.history
    .filter((a) => a.wasNew && a.day < day && activeIds.has(a.problemId))
    .at(-1);
  let courseFirst =
    !!previous && !catalog.find((p) => p.id === previous.problemId)?.course;
  const ordered: Problem[] = [];
  let a = 0,
    b = 0;
  while (a < algorithms.length || b < courses.length) {
    if (b < courses.length && (courseFirst || a >= algorithms.length))
      ordered.push(courses[b++]);
    else ordered.push(algorithms[a++]);
    courseFirst = !courseFirst;
  }
  return ordered;
}
export function dailyPlan(s: StudyState, day: string) {
  const problems = activeProblems(s);
  const end = planEndDate(s.settings);
  const daysLeft = Math.max(0, dayDiff(day, end) + 1);
  const beforeStart = day < s.settings.startDate;
  const onBreak = s.planning?.breaks?.includes(day) ?? false;
  const studyDaysLeft = availableDays(
    beforeStart ? s.settings.startDate : day,
    end,
    s,
  );
  const todays = s.history.filter((a) => a.day === day);
  const doneIds = new Set(todays.map((a) => a.problemId));
  const skippedIds = new Set(s.planning?.days[day]?.skipped ?? []);
  const newDoneIds = new Set(
    todays.filter((a) => a.wasNew).map((a) => a.problemId),
  );
  const eveningProblems =
    beforeStart || onBreak
      ? []
      : problems.filter((p) => awaitingEvening(s, p.id, day));
  const eveningIds = new Set(eveningProblems.map((p) => p.id));
  const manualReviewIds = new Set(
    Object.entries(s.planning?.days ?? {})
      .filter(([date]) => date <= day)
      .flatMap(([date, adjustment]) =>
        (adjustment.reviews ?? []).filter(
          (id) =>
            !s.history.some(
              (attempt) => attempt.problemId === id && attempt.day >= date,
            ),
        ),
      ),
  );
  const remaining = learningOrder(
    problems.filter((p) => !s.progress[p.id]),
    s,
    day,
  );
  const remainingMinutes = remaining.reduce((sum, p) => sum + p.minutes * 2, 0);
  const doneNewMinutes = problems
    .filter((p) => newDoneIds.has(p.id))
    .reduce((sum, p) => sum + p.minutes * 2, 0);
  const targetMinutes =
    (remainingMinutes + doneNewMinutes) / Math.max(1, studyDaysLeft);
  const paceProblems: Problem[] = [];
  let assigned = doneNewMinutes;
  if (!beforeStart && !onBreak)
    for (const p of remaining) {
      if (assigned >= targetMinutes) break;
      paceProblems.push(p);
      assigned += p.minutes * 2;
    }
  const reviews =
    beforeStart || onBreak
      ? []
      : problems
          .filter(
            (p) =>
              p.review !== false &&
              s.progress[p.id] &&
              (reviewDay(s.progress[p.id].due, s) <= day ||
                manualReviewIds.has(p.id) ||
                eveningIds.has(p.id)) &&
              !doneIds.has(p.id),
          )
          .sort(
            (a, b) =>
              s.progress[a.id].due.localeCompare(s.progress[b.id].due) ||
              a.order - b.order,
          );
  const budgetedReviewMinutes = reviews
    .filter(
      (p) => reviewDay(s.progress[p.id].due, s) <= day || eveningIds.has(p.id),
    )
    .reduce(
      (sum, p) => sum + Math.round(p.minutes * s.settings.reviewMultiplier),
      0,
    );
  const week = studyWeek(s, day);
  const budgetMinutes = onBreak
    ? 0
    : (s.planning?.days[day]?.minutes ??
      s.planning?.days[day]?.skipBudgetMinutes ??
      week.autoMinutes);
  const extraIds = new Set(s.planning?.days[day]?.extras ?? []);
  // Reconstruct the ordered first-pass candidates at the start of today.
  // This keeps the automatic queue stable when an extra is done first, or
  // when adding a long problem would otherwise expose a shorter one after it.
  const completedReviewEstimate = todays
    .filter((a) => !a.wasNew && !isExtraReviewAttempt(s, a))
    .reduce((total, a) => {
      // History can include exercises that have since left the active plan.
      const p =
        problems.find((p) => p.id === a.problemId) ??
        catalog.find((p) => p.id === a.problemId)!;
      return total + Math.round(p.minutes * s.settings.reviewMultiplier);
    }, 0);
  let room = Math.max(
    0,
    budgetMinutes - budgetedReviewMinutes - completedReviewEstimate,
  );
  const startOfDayCandidates = learningOrder(
    problems.filter((p) => !s.progress[p.id] || newDoneIds.has(p.id)),
    s,
    day,
  );
  const newProblems: Problem[] = [];
  if (!beforeStart && !onBreak) {
    for (const p of startOfDayCandidates) {
      // Stop at the closest ordered whole-problem total. Prefer staying under
      // on a tie. Reconstruct completed candidates before applying this rule.
      if (p.minutes * 2 > room && p.minutes * 2 - room >= room) break;
      if (!s.progress[p.id]) newProblems.push(p);
      room -= p.minutes * 2;
    }
    for (const id of new Set([...extraIds, ...eveningIds])) {
      const p = remaining.find((p) => p.id === id);
      if (p && !newProblems.some((assigned) => assigned.id === id))
        newProblems.push(p);
    }
  }
  const assignedIds = new Set(newProblems.map((p) => p.id));
  const nextExtra =
    beforeStart || onBreak
      ? undefined
      : remaining.find((p) => !assignedIds.has(p.id) && !skippedIds.has(p.id));
  // Allocate the original queue first, then hide explicit skips. Removing them
  // before budgeting would fill the freed time with unwanted replacement work.
  const activeNew = newProblems.filter((p) => !skippedIds.has(p.id));
  const activeReviews = reviews.filter((p) => !skippedIds.has(p.id));
  const activeReviewMinutes = activeReviews.reduce(
    (sum, p) => sum + Math.round(p.minutes * s.settings.reviewMultiplier),
    0,
  );
  const newMinutes = activeNew.reduce((sum, p) => sum + p.minutes * 2, 0);
  return {
    end,
    eveningProblems: eveningProblems.filter((p) => !skippedIds.has(p.id)),
    skippedProblems: problems.filter(
      (p) => skippedIds.has(p.id) && !doneIds.has(p.id),
    ),
    week,
    budgetMinutes,
    nextExtra,
    extraIds,
    paceProblems,
    daysLeft,
    beforeStart,
    onBreak,
    studyDaysLeft,
    targetMinutes,
    newProblems: activeNew,
    reviews: activeReviews,
    reviewMinutes: activeReviewMinutes,
    newMinutes,
    remainingMinutes,
    totalMinutes: activeReviewMinutes + newMinutes,
    doneMinutes: todays.reduce((sum, a) => sum + a.minutes, 0),
    todays,
    remainingCount: remaining.length,
  };
}
