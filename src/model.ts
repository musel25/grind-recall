import { problems, initialTen, activeProblems } from "./catalog";
export { problems } from "./catalog";
import {
  addDays,
  nextReview,
  dailyPlan,
  studyWeek,
  dayDiff,
  reviewDay,
  reviewSlot,
  moveReview,
} from "./scheduler";
import type { Curriculum, StudyState } from "./types";

export function initialState(
  day: string,
  importTen = false,
  curriculum?: Curriculum,
): StudyState {
  const state: StudyState = {
    version: 1,
    revision: 0,
    settings: {
      ...(curriculum ? { curriculum } : {}),
      startDate: day,
      weeks: 15,
      hours: curriculum === "grind-75-beginner" ? 7 : 10,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      reviewMultiplier: 1,
    },
    progress: {},
    history: [],
  };
  if (importTen)
    for (const [i, id] of initialTen.entries())
      state.progress[id] = {
        due: addDays(day, 1 + Math.floor(i / 2)),
        card: null,
        imported: true,
        note: "",
        independent: false,
      };
  return state;
}
export function recordAttempt(
  state: StudyState,
  id: string,
  rating: 1 | 2 | 3 | 4 | null,
  day: string,
  minutes: number,
  note: string,
): StudyState {
  const problem = problems.find((p) => p.id === id);
  if (!problem) throw new Error("Unknown problem.");
  const once = problem.review === false;
  if (!once && (rating === null || ![1, 2, 3, 4].includes(rating)))
    throw new Error("Invalid rating.");
  if (!Number.isFinite(minutes) || minutes < 1 || minutes > 600)
    throw new Error("Enter between 1 and 600 minutes.");
  if (state.history.some((a) => a.problemId === id && a.day === day))
    throw new Error(
      "This problem is already recorded today. Undo it to change your rating.",
    );
  if (once && state.progress[id])
    throw new Error(
      "This exercise is already complete. Undo its completion to change it.",
    );
  const s = structuredClone(state);
  const previous = s.progress[id] ?? null;
  const next = once
    ? { due: day, card: null }
    : nextReview(previous?.card ?? null, rating!, day, state, id);
  s.progress[id] = {
    ...next,
    imported: previous?.imported ?? false,
    note: note.slice(0, 5000),
    independent: !once && ((previous?.independent ?? false) || rating! >= 2),
  };
  s.history.push({
    id: crypto.randomUUID(),
    problemId: id,
    day,
    rating: once ? null : rating,
    minutes,
    wasNew: !previous,
    previous,
  });
  s.revision++;
  return s;
}
export function undoAttempt(state: StudyState): StudyState {
  const s = structuredClone(state);
  const a = s.history.pop();
  if (!a) return state;
  if (a.previous) {
    s.progress[a.problemId] = a.previous;
    if (
      problems.find((p) => p.id === a.problemId)?.review !== false &&
      s.planning?.breaks?.includes(a.previous.due)
    ) {
      const last = [...s.history]
        .reverse()
        .find((h) => h.problemId === a.problemId);
      moveReview(
        a.previous,
        last?.rating === 1
          ? reviewDay(a.previous.due, s)
          : reviewSlot(a.previous.due, s, a.problemId),
      );
    }
  } else delete s.progress[a.problemId];
  s.revision++;
  return s;
}

function mutablePlan(state: StudyState) {
  const next = structuredClone(state);
  next.planning ??= { days: {}, weeks: {} };
  next.revision++;
  return next as StudyState & { planning: NonNullable<StudyState["planning"]> };
}
export function setReviewWindow(
  state: StudyState,
  start: string,
  end: string,
  maxPerDay: number,
): StudyState {
  const valid = (date: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    Number.isFinite(Date.parse(date)) &&
    addDays(date, 0) === date;
  if (
    !valid(start) ||
    !valid(end) ||
    end < start ||
    dayDiff(start, end) > 365 ||
    !Number.isInteger(maxPerDay) ||
    maxPerDay < 1 ||
    maxPerDay > 100
  )
    throw new Error(
      "Choose valid dates and between 1 and 100 reviews per day.",
    );
  const next = mutablePlan(state);
  next.planning.reviewWindow = { start, end, maxPerDay };
  return rebalanceReviewWindow(next, start);
}

export function rebalanceReviewWindow(
  state: StudyState,
  day: string,
): StudyState {
  const window = state.planning?.reviewWindow;
  if (!window || day > window.end) return state;
  const start = day > window.start ? day : window.start;
  const activeIds = new Set(
    activeProblems(state)
      .filter((p) => p.review !== false)
      .map((p) => p.id),
  );
  const affected = Object.entries(state.progress)
    .filter(([id, p]) => activeIds.has(id) && p.due <= window.end)
    .sort(
      ([a, pa], [b, pb]) =>
        pa.due.localeCompare(pb.due) ||
        (pa.card?.stability ?? 0) - (pb.card?.stability ?? 0) ||
        a.localeCompare(b),
    );
  const next = structuredClone(state);
  // Keep progress present so practiced extras remain active while allocating.
  const unallocated = new Set(affected.map(([id]) => id));
  let changed = false;
  for (const [id, p] of affected) {
    unallocated.delete(id);
    const due = reviewSlot(
      p.due < start ? start : p.due,
      next,
      id,
      unallocated,
    );
    const progress = structuredClone(p);
    if (due !== p.due) {
      moveReview(progress, due);
      changed = true;
    }
    next.progress[id] = progress;
  }
  if (!changed) return state;
  next.revision++;
  return next;
}
export function setDayMinutes(
  state: StudyState,
  day: string,
  minutes: number | null,
): StudyState {
  if (
    minutes !== null &&
    (!Number.isInteger(minutes) || minutes < 0 || minutes > 1440)
  )
    throw new Error("Choose between 0 and 1440 minutes.");
  const next = mutablePlan(state);
  const adjustment = (next.planning.days[day] ??= { extras: [] });
  delete adjustment.skipBudgetMinutes;
  if (minutes === null) delete adjustment.minutes;
  else adjustment.minutes = minutes;
  return next;
}
export function addManualReview(
  state: StudyState,
  day: string,
  id: string,
): StudyState {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || addDays(day, 0) !== day)
    throw new Error("Choose a valid review day.");
  if (day < state.settings.startDate)
    throw new Error("Choose a review day on or after your plan starts.");
  const problem = activeProblems(state).find((p) => p.id === id);
  if (!problem || problem.review === false || !state.progress[id])
    throw new Error("Choose a practiced problem for this review.");
  if (state.planning?.breaks?.includes(day))
    throw new Error("Choose a day outside your study break.");
  if (reviewDay(state.progress[id].due, state) <= day)
    throw new Error("This review is already due by that day.");
  if (state.planning?.days[day]?.reviews?.includes(id))
    throw new Error("This review is already added to that day.");
  const next = mutablePlan(state);
  (next.planning.days[day] ??= { extras: [] }).reviews ??= [];
  next.planning.days[day].reviews!.push(id);
  return next;
}

export function removeManualReview(
  state: StudyState,
  day: string,
  id: string,
): StudyState {
  if (!state.planning?.days[day]?.reviews?.includes(id)) return state;
  const next = mutablePlan(state);
  const adjustment = next.planning.days[day];
  adjustment.reviews = adjustment.reviews!.filter((item) => item !== id);
  if (adjustment.reviews.length === 0) delete adjustment.reviews;
  return next;
}
export function setWeekHours(
  state: StudyState,
  day: string,
  hours: number | null,
): StudyState {
  if (hours !== null && (!Number.isFinite(hours) || hours < 0 || hours > 80))
    throw new Error("Choose between 0 and 80 hours.");
  const next = mutablePlan(state);
  const { start, end } = studyWeek(state, day);
  for (const key of Object.keys(next.planning.weeks))
    if (key >= start && key <= end) delete next.planning.weeks[key];
  if (hours !== null) next.planning.weeks[start] = hours;
  return next;
}
export function addExtraProblem(state: StudyState, day: string): StudyState {
  const problem = dailyPlan(state, day).nextExtra;
  if (!problem) throw new Error("No more new problems to add today.");
  const next = mutablePlan(state);
  (next.planning.days[day] ??= { extras: [] }).extras.push(problem.id);
  return next;
}
export function removeExtraProblem(
  state: StudyState,
  day: string,
  id: string,
): StudyState {
  const next = mutablePlan(state);
  const adjustment = next.planning.days[day];
  if (adjustment) adjustment.extras = adjustment.extras.filter((p) => p !== id);
  return next;
}

export function setProblemSkipped(
  state: StudyState,
  day: string,
  id: string,
  skipped: boolean,
): StudyState {
  if (!problems.some((p) => p.id === id)) throw new Error("Unknown problem.");
  const existing = state.planning?.days[day]?.skipped ?? [];
  if (existing.includes(id) === skipped) return state;
  const plan = dailyPlan(state, day);
  if (
    skipped &&
    ![...plan.reviews, ...plan.newProblems].some((p) => p.id === id)
  )
    throw new Error("Only unfinished problems in today's list can be skipped.");
  const next = mutablePlan(state);
  const adjustment = (next.planning.days[day] ??= { extras: [] });
  // Keep deadline-mode budget recalculation from replacing skipped work today.
  if (skipped && adjustment.minutes === undefined)
    adjustment.skipBudgetMinutes ??= plan.budgetMinutes;
  adjustment.skipped = skipped
    ? [...existing, id]
    : existing.filter((item) => item !== id);
  if (adjustment.skipped.length === 0) delete adjustment.skipBudgetMinutes;
  return next;
}

export function setStudyBreak(
  state: StudyState,
  start: string | null,
  end: string | null,
): StudyState {
  const next = mutablePlan(state);
  if (start === null && end === null) {
    next.planning.breaks = [];
    return next;
  }
  const valid = (s: string | null): s is string =>
    typeof s === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(s) &&
    Number.isFinite(Date.parse(s)) &&
    new Date(s + "T12:00:00Z").toISOString().slice(0, 10) === s;
  if (!valid(start) || !valid(end) || end < start || dayDiff(start, end) > 365)
    throw new Error(
      "Choose a valid break of up to 366 days, with the end on or after the start.",
    );
  next.planning.breaks = [];
  for (let day = start; day <= end; day = addDays(day, 1))
    next.planning.breaks.push(day);
  if (
    JSON.stringify(next.planning.breaks) ===
      JSON.stringify(state.planning?.breaks) &&
    !Object.entries(next.progress).some(
      ([id, p]) =>
        problems.find((problem) => problem.id === id)?.review !== false &&
        p.due >= start &&
        p.due <= end,
    )
  )
    return next;
  const resume = addDays(end, 1);
  const affected = Object.entries(next.progress).filter(
    ([id, p]) =>
      problems.find((problem) => problem.id === id)?.review !== false &&
      p.due >= start &&
      p.due <= resume,
  );
  const latest = new Map(next.history.map((a) => [a.problemId, a.rating]));
  affected.sort(
    ([a, pa], [b, pb]) =>
      Number(latest.get(b) === 1) - Number(latest.get(a) === 1) ||
      (pa.card?.stability ?? 0) - (pb.card?.stability ?? 0) ||
      pa.due.localeCompare(pb.due) ||
      a.localeCompare(b),
  );
  // Reserve unrelated appointments, then allocate each affected card once.
  for (const [id] of affected) delete next.progress[id];
  for (const [id, p] of affected) {
    moveReview(p, latest.get(id) === 1 ? resume : reviewSlot(resume, next, id));
    next.progress[id] = p;
  }
  return next;
}

export function markMorningStudy(
  state: StudyState,
  id: string,
  day: string,
  marked: boolean,
): StudyState {
  if (!problems.some((p) => p.id === id)) throw Error("Unknown problem.");
  if (problems.find((p) => p.id === id)?.review === false)
    throw Error("This exercise uses one completion. Open it to mark complete.");
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
    !Number.isFinite(Date.parse(day)) ||
    new Date(day + "T12:00:00Z").toISOString().slice(0, 10) !== day
  )
    throw Error("Invalid study date.");
  if (marked && state.history.some((a) => a.problemId === id && a.day === day))
    throw Error("This problem is already rated today.");
  if (
    marked &&
    (day < state.settings.startDate || state.planning?.breaks?.includes(day))
  )
    throw Error("Choose an available study day.");
  const s = structuredClone(state);
  s.morningStudy ??= {};
  if (marked) s.morningStudy[id] = day;
  else delete s.morningStudy[id];
  s.revision++;
  return s;
}
