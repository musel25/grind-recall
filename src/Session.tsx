import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Check, Clock3, X, RotateCcw, Sun } from "lucide-react";
import { nextReview, dayDiff, reviewDay, awaitingEvening } from "./scheduler";
import type { Problem, StudyState } from "./types";
export function dateLabel(day: string) {
  return new Date(day + "T12:00:00Z").toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}
export function duration(n: number) {
  return n >= 60
    ? `${Math.floor(n / 60)}h${n % 60 ? ` ${Math.round(n % 60)}m` : ""}`
    : `${Math.round(n)}m`;
}
type SessionProps = {
  problem: Problem;
  planWeek: number;
  state: StudyState;
  day: string;
  onClose: () => void;
  onMorning: (marked: boolean) => boolean;
  onSave: (
    rating: 1 | 2 | 3 | 4 | null,
    minutes: number,
    note: string,
  ) => boolean;
};
export function Session(props: SessionProps) {
  return props.problem.review === false ? (
    <CompletionSession {...props} />
  ) : (
    <ReviewSession {...props} />
  );
}
function CompletionSession({
  problem: p,
  state,
  onClose,
  onSave,
}: SessionProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const progress = state.progress[p.id];
  const [minutes, setMinutes] = useState(p.minutes * 2);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} onCancel={onClose} className="session-dialog">
      <div className="dialog-top">
        <span className="eyebrow">Python course · One completion</span>
        <button
          className="icon-button"
          aria-label="Close practice"
          onClick={onClose}
        >
          <X size={20} />
        </button>
      </div>
      <h2>{p.title}</h2>
      <div className="meta">
        <span>{p.stage}</span>
        <span className={"difficulty " + p.difficulty.toLowerCase()}>
          {p.difficulty}
        </span>
      </div>
      <p className="session-prompt">
        Complete the exercise on Cojudge. Then record your time and mark it
        complete here. This exercise has no repeat reviews.
      </p>
      <a
        className="button primary"
        href={p.url}
        target="_blank"
        rel="noreferrer"
      >
        Open on Cojudge <ArrowUpRight size={17} />
      </a>
      {progress ? (
        <div className="notice success">
          <Check size={18} />
          <div>
            Completed {dateLabel(progress.due)}. No review is scheduled.
            {progress.note && <p>{progress.note}</p>}
          </div>
        </div>
      ) : (
        <form
          className="rating-area"
          onSubmit={(event) => {
            event.preventDefault();
            if (!Number.isFinite(minutes) || minutes < 1 || minutes > 600) {
              setError("Enter between 1 and 600 minutes.");
              return;
            }
            if (onSave(null, minutes, note)) onClose();
            else
              setError(
                "Your completion could not be saved. Your current progress is unchanged.",
              );
          }}
        >
          <label>
            Time spent (minutes)
            <input
              type="number"
              min="1"
              max="600"
              value={minutes}
              onChange={(e) => setMinutes(Number(e.target.value))}
              required
            />
          </label>
          <label>
            Notes (optional)
            <textarea
              value={note}
              maxLength={5000}
              onChange={(e) => setNote(e.target.value)}
              rows={3}
            />
          </label>
          <button className="button secondary finish-button" type="submit">
            Mark complete <Check size={17} />
          </button>
          {error && (
            <p role="alert" className="error-text">
              {error}
            </p>
          )}
        </form>
      )}
    </dialog>
  );
}
function ReviewSession({
  problem: p,
  planWeek,
  state,
  day,
  onClose,
  onSave,
  onMorning,
}: SessionProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const progress = state.progress[p.id];
  const [finished, setFinished] = useState(false);
  const [minutes, setMinutes] = useState(
    progress
      ? Math.round(p.minutes * state.settings.reviewMultiplier)
      : p.minutes * 2,
  );
  const [note, setNote] = useState(progress?.note ?? "");
  const [error, setError] = useState("");
  const history = state.history
    .filter((a) => a.problemId === p.id)
    .slice(-5)
    .reverse();
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const morning = awaitingEvening(state, p.id, day);
  const rated = history.some((a) => a.day === day);
  const assessment = p.course === "python-assessments";
  const beginner = state.settings.curriculum === "grind-75-beginner";
  const labels = ["Again", "Hard", "Good", "Easy"] as const;
  const descriptions = [
    "Needed help or forgot",
    "Solved, with difficulty",
    "Solved independently",
    "Solved with confidence",
  ];
  return (
    <dialog ref={ref} onCancel={onClose} className="session-dialog">
      <div className="dialog-top">
        <span className="eyebrow">
          {progress ? "Review practice" : "New practice"}
        </span>
        <button
          className="icon-button"
          aria-label="Close practice"
          onClick={onClose}
        >
          <X size={20} />
        </button>
      </div>
      <h2>{p.title}</h2>
      <div className="meta">
        <span className={"difficulty " + p.difficulty.toLowerCase()}>
          {p.difficulty}
        </span>
        <span>Plan week {planWeek}</span>
        <span>
          <Clock3 size={14} />{" "}
          {assessment
            ? `${p.minutes * 2}-minute assessment`
            : beginner
              ? progress
                ? `${duration(Math.round(p.minutes * state.settings.reviewMultiplier))} review estimate`
                : `${duration(p.minutes * 2)} solve + study`
              : `${duration(p.minutes)} solving estimate`}
        </span>
      </div>
      <p className="session-prompt">
        {assessment
          ? "On Cojudge, work through the levels you unlock. Before you review, recall the validation rules, state changes, and edge cases. Rate the assessment to schedule your next review."
          : beginner
            ? p.course
              ? "Read the Learn example on Cojudge. Run the starter code and change one value to see what happens. If you need help with the exercise, choose Again and try it from scratch at your next review."
              : "Select Python 3 on LeetCode and keep the function header. Work through a small example. If you need help, choose Again and try it from scratch at your next review."
            : p.course
              ? "Try the exercise on Cojudge without hints. Explain the Python concepts you used, then rate it Again, Hard, Good, or Easy. Your rating schedules the next review."
              : "Try it without hints. Explain your approach and its time and space complexity, then rate it Again, Hard, Good, or Easy. Practicing a problem does not retire it from reviews."}
      </p>
      <a
        className="button primary"
        href={p.url}
        target="_blank"
        rel="noreferrer"
      >
        Open on {p.course ? "Cojudge" : "LeetCode"} <ArrowUpRight size={17} />
      </a>
      {!rated && !finished && (
        <div className="morning-action">
          {morning ? (
            <>
              <p>
                Studied {dateLabel(state.morningStudy![p.id])}. Try it from
                scratch tonight, then rate your attempt.
              </p>
              <button
                className="text-button"
                onClick={() => {
                  if (onMorning(false)) onClose();
                }}
              >
                Undo morning mark
              </button>
            </>
          ) : (
            <>
              <button
                className="button secondary"
                disabled={
                  day < state.settings.startDate ||
                  state.planning?.breaks?.includes(day)
                }
                onClick={() => {
                  if (onMorning(true)) onClose();
                }}
              >
                <Sun size={17} /> Studied this morning
              </button>
              <p>
                Save it for tonight. No rating or review interval is recorded
                yet.
              </p>
            </>
          )}
        </div>
      )}
      {rated ? (
        <div className="notice success">
          <Check size={18} />
          <div>
            Recorded for today. Next review{" "}
            {dateLabel(reviewDay(progress.due, state))}.<br />
            <small>
              Close this window and use Undo last attempt to change your rating.
            </small>
          </div>
        </div>
      ) : (
        <>
          {!finished ? (
            <button
              className="button secondary finish-button"
              onClick={() => setFinished(true)}
            >
              Rate my attempt <Check size={17} />
            </button>
          ) : (
            <div className="rating-area">
              <div className="form-row">
                <label>
                  Time spent (minutes)
                  <input
                    type="number"
                    min="1"
                    max="600"
                    value={minutes}
                    onChange={(e) => setMinutes(Number(e.target.value))}
                  />
                </label>
              </div>
              {morning && (
                <p className="hint">
                  Include morning study and evening practice in the time above.
                  The morning mark itself records no minutes.
                </p>
              )}
              <label>
                What should you remember?
                <textarea
                  value={note}
                  maxLength={5000}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="A key insight, edge case, or mistake to revisit…"
                  rows={3}
                />
              </label>
              <h3>How did it go?</h3>
              <div className="rating-grid">
                {labels.map((label, i) => {
                  const grade = (i + 1) as 1 | 2 | 3 | 4;
                  const next = nextReview(
                    progress?.card ?? null,
                    grade,
                    day,
                    state,
                    p.id,
                  );
                  const days = dayDiff(day, next.due);
                  return (
                    <button
                      key={label}
                      className={"rating rating-" + i}
                      title={descriptions[i]}
                      onClick={() => {
                        if (
                          minutes < 1 ||
                          minutes > 600 ||
                          !Number.isFinite(minutes)
                        ) {
                          setError("Enter between 1 and 600 minutes.");
                          return;
                        }
                        if (onSave(grade, minutes, note)) onClose();
                        else
                          setError(
                            "Your attempt could not be saved. Close this dialog to see the error. Your current progress is unchanged.",
                          );
                      }}
                    >
                      <strong>{label}</strong>
                      <span>{descriptions[i]}</span>
                      <small>
                        {days === 1 ? "Tomorrow" : `In ${days} days`} ·{" "}
                        {dateLabel(next.due)}
                      </small>
                    </button>
                  );
                })}
              </div>
              {error && (
                <p role="alert" className="error-text">
                  {error}
                </p>
              )}
            </div>
          )}
        </>
      )}
      {progress?.note && !finished && (
        <details className="past-notes">
          <summary>Show previous note (after attempting)</summary>
          <p>{progress.note}</p>
        </details>
      )}
      {history.length > 0 && (
        <details className="past-notes">
          <summary>
            <RotateCcw size={14} /> Recent attempts
          </summary>
          {history.map((a) => (
            <div className="history-line" key={a.id}>
              <span>{dateLabel(a.day)}</span>
              <strong>
                {a.rating === null ? "Completed" : labels[a.rating - 1]}
              </strong>
              <span>{duration(a.minutes)}</span>
            </div>
          ))}
        </details>
      )}
    </dialog>
  );
}
