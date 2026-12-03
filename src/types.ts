import type { Card } from "ts-fsrs";
export type Problem = {
  id: string;
  title: string;
  url: string;
  difficulty: string;
  minutes: number;
  week: number;
  order: number;
  core?: boolean;
  bloomberg?: boolean;
  deferred?: boolean;
  retired?: boolean;
  stage?: string;
  estimatedMinutes?: boolean;
  course?: string;
  review?: boolean;
};
export type StoredCard = Omit<Card, "due" | "last_review"> & {
  due: string;
  last_review?: string;
};
export type Progress = {
  // Older unrated course completions use their completion date as a baseline due date.
  due: string;
  card: StoredCard | null;
  imported: boolean;
  note: string;
  independent: boolean;
};
export type Attempt = {
  id: string;
  problemId: string;
  day: string;
  rating: 1 | 2 | 3 | 4 | null;
  minutes: number;
  wasNew: boolean;
  previous: Progress | null;
};
export type Curriculum =
  "grind-75-beginner" | "python-next-steps" | "python-assessments";
export type Settings = {
  curriculum?: Curriculum;
  planMode?: "time" | "deadline";
  finishDate?: string;
  startDate: string;
  weeks: number;
  hours: number;
  timezone: string;
  reviewMultiplier: number;
};
export type StudyState = {
  version: 1;
  revision: number;
  settings: Settings;
  progress: Record<string, Progress>;
  history: Attempt[];
  planning?: Planning;
  morningStudy?: Record<string, string>;
};

export type DayAdjustment = {
  minutes?: number;
  extras: string[];
  reviews?: string[];
  skipped?: string[];
  skipBudgetMinutes?: number;
};
export type Planning = {
  breaks?: string[];
  reviewWindow?: { start: string; end: string; maxPerDay: number };
  days: Record<string, DayAdjustment>;
  weeks: Record<string, number>;
};
