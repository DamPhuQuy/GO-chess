import { useState } from "react";
import { getCoordinate, playStudyMove } from "../board.js";

function readProgress(key, length) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key));
    if (Number.isInteger(saved?.step) && saved.step > 0 && saved.step < length) {
      return { step: saved.step, attempt: saved.attempt === "correct" ? "correct" : "revealed" };
    }
  } catch {
    // Private browsing may block storage.
  }
  return { step: 0, attempt: "ready" };
}

export function useStudyLine(key, line, first = "black") {
  const [{ step, attempt }, setProgress] = useState(() => readProgress(key, line.length));
  const [feedback, setFeedback] = useState(null);
  const position = line[step];
  const color = step % 2 === 0 ? first : first === "black" ? "white" : "black";

  function showStep(nextStep, nextAttempt = attempt) {
    const progress = { step: nextStep, attempt: nextAttempt };
    setFeedback(null);
    setProgress(progress);
    try {
      if (nextStep) sessionStorage.setItem(key, JSON.stringify(progress));
      else sessionStorage.removeItem(key);
    } catch {
      // Keep the current exercise usable when tab storage is unavailable.
    }
  }

  function tryMove(x, y) {
    const point = { x, y };
    const coordinate = getCoordinate(point, position.size);
    const trial = playStudyMove(position, point, color);
    if (trial.error) return setFeedback({ kind: trial.error, coordinate });
    const next = line[step + 1]?.lastMove;
    if (next?.x === x && next.y === y) showStep(step + 1, step ? attempt : "correct");
    else setFeedback({ kind: "retry", coordinate });
  }

  return { position, color, step, attempt, feedback, showStep, tryMove, canContinue: step < line.length - 1 };
}
