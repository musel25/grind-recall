import { test } from "node:test";
import assert from "node:assert/strict";
import { activeProblems } from "../src/catalog";
import { initialState, recordAttempt } from "../src/model";
import { estimatePlan } from "../src/planning";
import { dailyPlan } from "../src/scheduler";
import { validateState } from "../src/storage";

const day = "2026-12-02";

test("the beginner plan starts with syntax practice and includes every Grind problem", () => {
  const beginner = initialState(day, false, "grind-75-beginner");
  const standard = initialState(day);
  const active = activeProblems(beginner);
  assert.equal(active.length, 89);
  assert.deepEqual(
    dailyPlan(beginner, day).newProblems.map((problem) => problem.id),
    ["pns-09-square-function", "add-two-integers"],
  );
  assert.deepEqual(
    active.slice(14).map((problem) => problem.id),
    activeProblems(standard).map((problem) => problem.id),
  );
  assert.equal(active[14].minutes * 2, 45);
  assert.equal(activeProblems(standard)[0].minutes * 2, 30);
  assert.equal(estimatePlan(beginner, day).feasible, true);
});

test("beginner ratings bring the same Grind problem back earlier", () => {
  const beginner = initialState(day, false, "grind-75-beginner");
  const standard = initialState(day);
  const reviewDay = "2026-12-05";
  const practiced = recordAttempt(
    recordAttempt(beginner, "two-sum", 3, day, 45, ""),
    "two-sum",
    3,
    reviewDay,
    20,
    "",
  );
  const regular = recordAttempt(
    recordAttempt(standard, "two-sum", 3, day, 45, ""),
    "two-sum",
    3,
    reviewDay,
    20,
    "",
  );
  assert.ok(
    practiced.progress["two-sum"].due < regular.progress["two-sum"].due,
  );
  assert.ok(
    dailyPlan(practiced, practiced.progress["two-sum"].due).reviews.some(
      (problem) => problem.id === "two-sum",
    ),
  );
});

test("completing a beginner review does not add a new problem to today's queue", () => {
  const first = initialState(day, false, "grind-75-beginner");
  const started = recordAttempt(first, "two-sum", 1, day, 45, "");
  const tomorrow = "2026-12-03";
  started.planning = {
    days: { [tomorrow]: { minutes: 31, extras: [] } },
    weeks: {},
  };

  assert.equal(dailyPlan(started, tomorrow).reviews.length, 1);
  assert.equal(dailyPlan(started, tomorrow).newProblems.length, 0);
  const reviewed = recordAttempt(started, "two-sum", 3, tomorrow, 23, "");
  assert.equal(dailyPlan(reviewed, tomorrow).newProblems.length, 0);
});

test("switching to Grind 75 keeps warm-up history and shared Grind review dates", () => {
  const beginner = initialState(day, false, "grind-75-beginner");
  const started = recordAttempt(
    beginner,
    "add-two-integers",
    1,
    day,
    20,
    "Return the sum",
  );
  const practiced = recordAttempt(started, "two-sum", 3, day, 45, "");
  const switched = validateState({
    ...practiced,
    settings: { ...practiced.settings, curriculum: undefined },
  });
  assert.equal(activeProblems(switched).length, 75);
  assert.deepEqual(switched.progress, practiced.progress);
  assert.deepEqual(switched.history, practiced.history);
});

test("a Cojudge warm-up shares its saved review with Python Next Steps", () => {
  const beginner = initialState(day, false, "grind-75-beginner");
  const practiced = recordAttempt(
    beginner,
    "pns-09-square-function",
    1,
    day,
    20,
    "",
  );
  const switched = validateState({
    ...practiced,
    settings: { ...practiced.settings, curriculum: "python-next-steps" },
  });
  assert.equal(switched.progress["pns-09-square-function"].due, "2026-12-03");
  assert.equal(
    dailyPlan(switched, "2026-12-03").reviews[0].id,
    "pns-09-square-function",
  );
});
