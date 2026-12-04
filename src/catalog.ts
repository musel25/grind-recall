import data from "./problems.json" with { type: "json" };
import courses from "./cojudge-courses.json" with { type: "json" };
import pythonNextSteps from "./python-next-steps.json" with { type: "json" };
import pythonAssessments from "./python-assessments.json" with { type: "json" };
import type { Curriculum, Problem, StudyState } from "./types";

export const studyCurricula = [
  {
    id: "grind-75-beginner",
    title: "Grind 75 Beginner",
    source: "Cojudge and LeetCode",
    linkLabel: "LeetCode Programming Skills",
    url: "https://leetcode.com/studyplan/programming-skills/",
  },
  {
    id: "python-next-steps",
    title: pythonNextSteps.title,
    source: "Cojudge",
    linkLabel: "Python Next Steps on Cojudge",
    url: "https://cojudge.musel.dev/?course=python-next-steps",
  },
  {
    id: "python-assessments",
    title: pythonAssessments.title,
    source: "Cojudge",
    linkLabel: "Python Assessments on Cojudge",
    url: "https://cojudge.musel.dev/assessments",
  },
] as const satisfies readonly {
  id: Curriculum;
  title: string;
  source: string;
  linkLabel: string;
  url: string;
}[];
const studyCurriculumIds = new Set<string>(studyCurricula.map(({ id }) => id));

export function isStudyCurriculum(value: unknown): value is Curriculum {
  return typeof value === "string" && studyCurriculumIds.has(value);
}

export const cojudgeCourses: {
  id: string;
  title: string;
  problems: Problem[];
}[] = [...courses, pythonNextSteps, pythonAssessments];
// Cojudge lessons reuse their existing catalog IDs and problem links.
const warmups: readonly [
  id: string,
  minutes: number,
  stage: string,
  leetCodeTitle?: string,
][] = [
  ["pns-09-square-function", 12.5, "Functions and return values"],
  ["add-two-integers", 12.5, "Functions and return values", "Add Two Integers"],
  [
    "convert-the-temperature",
    12.5,
    "Functions and return values",
    "Convert the Temperature",
  ],
  ["pns-10-inside-a-range", 15, "Conditions"],
  ["smallest-even-multiple", 15, "Conditions", "Smallest Even Multiple"],
  ["pns-15-first-and-last", 15, "Lists and loops"],
  ["pns-02-count-matches", 17.5, "Lists and loops"],
  ["pns-01-sum-even-numbers", 17.5, "Lists and loops"],
  [
    "running-sum-of-1d-array",
    17.5,
    "Lists and loops",
    "Running Sum of 1d Array",
  ],
  ["pns-25-count-vowels", 17.5, "Strings and membership"],
  ["pns-29-count-unique-values", 17.5, "Strings and membership"],
  ["jewels-and-stones", 20, "Strings and membership", "Jewels and Stones"],
  ["pns-34-add-scores-by-name", 20, "Dictionaries and pairs"],
  [
    "number-of-good-pairs",
    22.5,
    "Dictionaries and pairs",
    "Number of Good Pairs",
  ],
];
const leetCodeWarmups: Problem[] = warmups.flatMap(
  ([id, minutes, stage, title], i) =>
    title
      ? [
          {
            id,
            title,
            url: `https://leetcode.com/problems/${id}/`,
            difficulty: "Easy",
            minutes,
            week: 1,
            order: i + 1,
            stage,
            estimatedMinutes: true,
          },
        ]
      : [],
);
const leetCodeWarmupIds = new Set(leetCodeWarmups.map(({ id }) => id));
export const problems: Problem[] = [
  ...data,
  ...leetCodeWarmups,
  ...cojudgeCourses.flatMap((course) => course.problems),
];
const beginnerProblems = [
  ...warmups.flatMap(([id, minutes, stage]) => {
    const problem = problems.find((p) => p.id === id);
    return problem && !problem.retired
      ? [
          {
            ...problem,
            title: problem.title.replace(/^\d+\. /, ""),
            minutes,
            stage,
            estimatedMinutes: true,
          },
        ]
      : [];
  }),
  ...problems
    .filter((problem) => problem.core && !problem.retired)
    .map((problem) => ({
      ...problem,
      // Keep even the longest first attempt assignable on a one-hour day.
      minutes: Math.min(problem.minutes * 1.5, 52.5),
    })),
].map((problem, i) => ({ ...problem, order: i + 1 }));
export const initialTen = [
  "two-sum",
  "valid-parentheses",
  "merge-two-sorted-lists",
  "best-time-to-buy-and-sell-stock",
  "valid-palindrome",
  "invert-binary-tree",
  "valid-anagram",
  "binary-search",
  "flood-fill",
  "lowest-common-ancestor-of-a-binary-search-tree",
];
export function activeProblems(state?: StudyState | null): Problem[] {
  const curriculum = state?.settings.curriculum;
  if (curriculum === "grind-75-beginner") return beginnerProblems.slice();
  if (curriculum)
    return problems
      .filter((p) => p.course === curriculum && !p.retired)
      .map((p, i) => ({ ...p, order: i + 1 }));
  return problems
    .filter(
      (p) =>
        !p.retired &&
        !leetCodeWarmupIds.has(p.id) &&
        !isStudyCurriculum(p.course) &&
        ((!!p.course && !p.deferred) ||
          p.core ||
          (p.bloomberg && !p.deferred) ||
          !!state?.progress[p.id] ||
          !!state?.morningStudy?.[p.id]),
    )
    .map((p, i) => ({ ...p, order: i + 1 }));
}
export function archivedProblems(state?: StudyState | null): Problem[] {
  if (state?.settings.curriculum) return [];
  const active = new Set(activeProblems(state).map((p) => p.id));
  return problems.filter(
    (p) =>
      !active.has(p.id) &&
      !leetCodeWarmupIds.has(p.id) &&
      !isStudyCurriculum(p.course),
  );
}
export function progressSummary(state?: StudyState | null) {
  const active = activeProblems(state);
  return {
    total: active.length,
    practiced: active.filter((p) => !!state?.progress[p.id]).length,
    independent: active.filter((p) => state?.progress[p.id]?.independent)
      .length,
  };
}
export function problemSource(p: Problem): string {
  if (leetCodeWarmupIds.has(p.id)) return "Python warm-up";
  if (p.course)
    return (
      cojudgeCourses.find((course) => course.id === p.course)?.title ??
      "Cojudge"
    );
  return p.core && p.bloomberg
    ? "Grind 75 · Bloomberg"
    : p.core
      ? "Grind 75"
      : p.bloomberg
        ? "Bloomberg"
        : "Extra";
}
