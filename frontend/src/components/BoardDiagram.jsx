import { useState } from "react";
import { getCoordinate, getLibertyMarks } from "../board.js";
import { useLanguage } from "../context/LanguageContext.jsx";
import { getStudyError } from "../messages.js";
import { getGuideLine, guideExamples } from "../pages/guideExamples.js";
import { useStudyLine } from "../pages/useStudyLine.js";
import GoBoard from "./GoBoard.jsx";

export default function BoardDiagram({ block }) {
  const { t } = useLanguage();
  const [isTerritoryVisible, setTerritoryVisible] = useState(false);
  const example = guideExamples[block.example];
  const line = getGuideLine(example);
  const { position, step, color, feedback, showStep, tryMove, canContinue } = useStudyLine(
    `go-guide-${block.example}`, line, example.first,
  );
  const isScore = block.example === "score";
  const isLargeBoard = position.size === 19;
  const shouldConfirmPlacement = isLargeBoard && window.matchMedia("(pointer: coarse), (max-width: 600px)").matches;
  const canPlay = canContinue || example.canTest === true;
  let marks = step ? null : example.marks;
  if (isScore && !isTerritoryVisible) marks = null;
  if (step && example.shouldShowLiberties) {
    marks = getLibertyMarks(position.liberties);
  }

  function getFeedback() {
    const { kind, coordinate } = feedback;
    if (kind !== "retry") return getStudyError(kind, coordinate, t);
    if (!canContinue) return t("This move is legal. The sample line ends here.", "Nước này hợp lệ. Chuỗi mẫu đã kết thúc.");
    return block.alternatives?.[step]?.[coordinate] ?? t(
      `${coordinate} is legal. This example follows a different line.`,
      `${coordinate} hợp lệ. Ví dụ này minh họa một cách đi khác.`,
    );
  }

  return (
    <figure className={isLargeBoard ? "guide-example guide-example--large" : "guide-example"}>
      <div>
        <GoBoard gameState={{ ...position, moveNumber: step }} cellPrefix={block.example} label={block.title} describedBy={`${block.example}-note`}
          toMove={color} marks={marks} canPlay={canPlay} shouldConfirmPlacement={shouldConfirmPlacement} onMove={tryMove} />
      </div>
      <figcaption>
        <h3>{block.title}</h3>
        <div id={`${block.example}-note`} role="status" aria-atomic="true">
          {step > 0 && (
            <strong>{step}/{line.length - 1} · {color === "black" ? t("White", "Trắng") : t("Black", "Đen")} {getCoordinate(position.lastMove, position.size)}</strong>
          )}
          {canContinue && (
            <strong>{step > 0 && " · "}{color === "black" ? t("Black to play", "Lượt Đen") : t("White to play", "Lượt Trắng")}</strong>
          )}
          {feedback && <p className="exercise-feedback">{getFeedback()}</p>}
          <p>{block.notes[isScore && isTerritoryVisible ? 1 : step]}</p>
        </div>
        {shouldConfirmPlacement && !step && !feedback && <p>{t("Tap a point, then confirm below the board.", "Chạm chọn điểm rồi xác nhận dưới bàn.")}</p>}
        {isScore ? (
          <button className="button button--secondary" type="button" aria-pressed={isTerritoryVisible} onClick={() => setTerritoryVisible(!isTerritoryVisible)}>
            {isTerritoryVisible ? t("Hide territory", "Ẩn đất") : t("Show territory", "Hiện đất")}
          </button>
        ) : (
          <div className="variation-controls">
            {step > 0 && (
              <button className="text-link" type="button" onClick={() => showStep(step - 1)}>{t("Previous move", "Nước trước")}</button>
            )}
            <button className="button button--secondary" type="button" onClick={() => showStep(canContinue ? step + 1 : 0)}>
              {!canContinue ? t("Try again", "Làm lại") : step ? t("Next move", "Nước tiếp") : t("Show first move", "Xem nước đầu")}
            </button>
          </div>
        )}
      </figcaption>
    </figure>
  );
}
