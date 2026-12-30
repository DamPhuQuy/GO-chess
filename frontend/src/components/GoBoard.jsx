import { useLayoutEffect, useRef, useState } from "react";
import { useLanguage } from "../context/LanguageContext.jsx";
import { columns, getCoordinate } from "../board.js";

const VIEWBOX_SIZE = 1000;
const MOVEMENT_KEYS = new Set(["ArrowDown", "ArrowLeft", "ArrowRight", "ArrowUp", "End", "Home"]);

function getGeometry(size) {
  const inset = size === 9 ? 86 : 64;
  return { inset, spacing: (VIEWBOX_SIZE - 2 * inset) / (size - 1) };
}

function describeIntersection({ size, board, lastMove }, x, y, marks, t) {
  const stone = board[y][x];
  const description = stone === "empty"
    ? t("empty intersection", "giao điểm trống")
    : t(`${stone} stone`, stone === "black" ? "quân Đen" : "quân Trắng");
  const coordinate = getCoordinate({ x, y }, size);
  const mark = marks?.[coordinate];
  const label = [coordinate, description];
  if (lastMove?.x === x && lastMove.y === y) label.push(t("last move", "nước vừa đi"));
  if (mark === "liberty") label.push(t("liberty", "khí"));
  if (mark === "black") label.push(t("Black territory", "đất Đen"));
  if (mark === "white") label.push(t("White territory", "đất Trắng"));
  if (mark === "neutral") label.push(t("neutral", "trung lập"));
  return label.join(", ");
}

function getBoardCoordinate(event, size) {
  const bounds = event.currentTarget.getBoundingClientRect();
  if (!bounds.width || !bounds.height) return null;
  const { inset, spacing } = getGeometry(size);
  const x = Math.round(((event.clientX - bounds.left) * VIEWBOX_SIZE / bounds.width - inset) / spacing);
  const y = Math.round(((event.clientY - bounds.top) * VIEWBOX_SIZE / bounds.height - inset) / spacing);
  return x >= 0 && y >= 0 && x < size && y < size ? { x, y } : null;
}

function BoardMark({ mark, radius }) {
  const side = radius * 0.76;
  if (mark === "liberty") return <circle className="liberty-mark" r={side / 2} />;
  if (mark === "neutral") {
    const end = side / 2;
    return <path className="neutral-mark" d={`M-${end} -${end}L${end} ${end}M-${end} ${end}L${end} -${end}`} />;
  }
  return <rect className={`territory-mark go-stone--${mark}`} x={-side/2} y={-side/2} width={side} height={side} />;
}

function BoardArtwork({ gameState, activePosition, cursorRef, pendingMove, marks, shouldShowCoordinates }) {
  const { size, board, lastMove } = gameState;
  const { inset, spacing } = getGeometry(size);
  const distance = index => inset + index * spacing;
  const translate = ({ x, y }) => `translate(${distance(x)} ${distance(y)})`;
  const end = VIEWBOX_SIZE - inset;
  const radius = size === 9 ? 45 : 22;
  const stars = size === 9 ? [2, 4, 6] : [3, 9, 15];

  return (
    <svg className="go-board-art" viewBox="0 0 1000 1000" aria-hidden="true" focusable="false">
      <rect className="go-board-wood" width="1000" height="1000" />
      <g className="go-board-lines">
        {board.map((_, index) => (
          <g key={index}>
            <line x1={inset} y1={distance(index)} x2={end} y2={distance(index)} />
            <line x1={distance(index)} y1={inset} x2={distance(index)} y2={end} />
          </g>
        ))}
      </g>
      {shouldShowCoordinates && (
        <g className="board-labels" textAnchor="middle" dominantBaseline="central" fontSize={size === 9 ? 32 : 26}>
          {board.map((_, index) => (
            <g key={index}>
              <text x={distance(index)} y="21">{columns[index]}</text>
              <text x="21" y={distance(index)}>{size - index}</text>
            </g>
          ))}
        </g>
      )}
      <g className="go-board-star-points">
        {stars.flatMap(y => stars.map(x => (
          <circle key={`${x}-${y}`} cx={distance(x)} cy={distance(y)} r="7" />
        )))}
      </g>
      <g className="go-board-stones">
        {board.flatMap((row, y) => row.map((stone, x) => {
          const mark = marks?.[getCoordinate({ x, y }, size)];
          if (stone === "empty" && !mark) return null;
          return (
            <g key={`${x}-${y}`} transform={translate({ x, y })}>
              {stone !== "empty" && <circle className={`go-stone go-stone--${stone}`} r={radius} />}
              {mark && <BoardMark mark={mark} radius={radius} />}
            </g>
          );
        }))}
      </g>
      {lastMove && (
        <circle className="go-last-move-marker" cx={distance(lastMove.x)} cy={distance(lastMove.y)} r={radius * 0.36} />
      )}
      {pendingMove && (
        <circle className={`pending-stone go-stone--${gameState.toMove}`} transform={translate(pendingMove)} r={radius} />
      )}
      {activePosition && (
        <g ref={cursorRef} className="go-board-active-point" transform={translate(activePosition)}>
          <circle className="active-point-outline" r={radius * 0.82} />
          <circle className="active-point-ring" r={radius * 0.82} />
        </g>
      )}
    </svg>
  );
}

function getNextPosition(event, position, boardSize) {
  let { x, y } = position;
  const last = boardSize - 1;
  const isWholeBoardKey = (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey;
  if (event.key === "ArrowLeft") x = Math.max(0, x - 1);
  if (event.key === "ArrowRight") x = Math.min(last, x + 1);
  if (event.key === "ArrowUp") y = Math.max(0, y - 1);
  if (event.key === "ArrowDown") y = Math.min(last, y + 1);
  if (event.key === "Home") return { x: 0, y: isWholeBoardKey ? 0 : y };
  if (event.key === "End") return { x: last, y: isWholeBoardKey ? last : y };
  return { x, y };
}

export default function GoBoard({
  gameState, canPlay, onMove, shouldConfirmPlacement = false, pendingMove, marks, shouldShowCoordinates = true,
  cellPrefix = "go-cell", label, describedBy, toMove = gameState.toMove,
}) {
  const { t } = useLanguage();
  const { size, lastMove, id } = gameState;
  const cursor = useRef(null);
  const readout = useRef(null);
  const center = Math.floor(size / 2);
  const [activePosition, setActivePosition] = useState(() => lastMove ?? { x: center, y: center });
  const [isAiming, setIsAiming] = useState(false);
  const coordinate = getCoordinate(activePosition, size);
  const { inset, spacing } = getGeometry(size);
  const boardLabel = [
    label,
    t(`${size} by ${size} Go board.`, `Bàn cờ vây ${size} nhân ${size}.`),
    canPlay && (toMove === "black" ? t("Black to play.", "Lượt Đen.") : t("White to play.", "Lượt Trắng.")),
    canPlay
      ? t("Use the arrow keys to select a point. Press Enter or Space to play.", "Dùng phím mũi tên để chọn giao điểm, Enter hoặc phím cách để đi.")
      : t("View only. Use the arrow keys to inspect the board.", "Chỉ xem. Dùng phím mũi tên để xem từng giao điểm."),
  ].filter(Boolean).join(" ");

  useLayoutEffect(() => {
    if (!id) setActivePosition({ x: lastMove?.x ?? center, y: lastMove?.y ?? center });
  }, [id, lastMove?.x, lastMove?.y, center]);

  useLayoutEffect(() => {
    setIsAiming(false);
  }, [canPlay, shouldConfirmPlacement, gameState.moveNumber]);

  function revealCursor() {
    const bounds = cursor.current.getBoundingClientRect();
    const viewport = window.visualViewport;
    const top = viewport?.offsetTop ?? 0;
    const left = viewport?.offsetLeft ?? 0;
    const isCursorVisible = bounds.top >= top + 6 && bounds.bottom <= top + (viewport?.height ?? window.innerHeight) - 6
      && bounds.left >= left && bounds.right <= left + (viewport?.width ?? window.innerWidth);
    if (!isCursorVisible) cursor.current.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });

    // Pinch zoom can put the opposite edge of the board outside the visible viewport.
    const board = readout.current.parentElement.getBoundingClientRect();
    const start = Math.max(0, (viewport?.offsetLeft ?? 0) - board.left);
    const end = Math.min(board.width, (viewport?.offsetLeft ?? 0) + (viewport?.width ?? window.innerWidth) - board.left);
    const cursorX = cursor.current.getBoundingClientRect().x - board.left;
    const x = cursorX < (start + end) / 2 ? end - readout.current.offsetWidth - 5 : start + 3;
    readout.current.style.setProperty("--readout-x", `${x}px`);
    return isCursorVisible;
  }

  useLayoutEffect(() => {
    if (cursor.current.closest(".go-board").matches(":focus-visible")) revealCursor();
  }, [activePosition]);

  function playSelectedPoint() {
    setIsAiming(false);
    onMove(activePosition.x, activePosition.y);
  }

  function handleBoardKeyDown(event) {
    if (event.altKey) return;
    if (MOVEMENT_KEYS.has(event.key)) {
      event.preventDefault();
      setActivePosition(getNextPosition(event, activePosition, size));
    } else if (event.key === "Escape") {
      setIsAiming(false);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (canPlay && !event.repeat && revealCursor()) playSelectedPoint();
    }
  }

  function handleBoardClick(event) {
    if (!canPlay) return;
    const point = getBoardCoordinate(event, size);
    if (!point) return;
    event.currentTarget.focus({ preventScroll: true });
    setActivePosition(point);
    if (shouldConfirmPlacement) setIsAiming(true);
    else onMove(point.x, point.y);
  }

  return (
    <>
      <div
        className={`go-board${isAiming ? " is-aiming" : ""}`}
        role="grid"
        tabIndex={0}
        aria-label={boardLabel}
        aria-describedby={describedBy}
        aria-readonly={!canPlay}
        aria-activedescendant={`${cellPrefix}-${activePosition.x}-${activePosition.y}`}
        aria-rowcount={size}
        aria-colcount={size}
        aria-disabled={!canPlay}
        onFocus={event => { if (event.currentTarget.matches(":focus-visible")) revealCursor(); }}
        onKeyDown={handleBoardKeyDown}
        onClick={handleBoardClick}
      >
        <BoardArtwork gameState={gameState} activePosition={activePosition} cursorRef={cursor}
          pendingMove={pendingMove} marks={marks} shouldShowCoordinates={shouldShowCoordinates} />
        <span ref={readout} className="board-coordinate" aria-hidden="true" data-top={activePosition.y >= size / 2}
          style={{ "--cursor-top": `${(inset + activePosition.y * spacing) / VIEWBOX_SIZE * 100}%` }}>
          {coordinate}
        </span>
        <div className="go-board-semantic-grid" role="rowgroup">
          {gameState.board.map((row, y) => (
            <div className="go-board-semantic-row" role="row" key={y}>
              {row.map((_, x) => (
                <span key={x} id={`${cellPrefix}-${x}-${y}`} role="gridcell"
                  aria-label={describeIntersection(gameState, x, y, marks, t)} />
              ))}
            </div>
          ))}
        </div>
      </div>
      {isAiming && canPlay && (
        <div className="move-confirmation">
          <button className="button button--primary" type="button" onClick={playSelectedPoint}>
            {t(`Play at ${coordinate}`, `Đặt quân ở ${coordinate}`)}
          </button>
          <button className="text-link" type="button" onClick={() => setIsAiming(false)}>{t("Cancel", "Hủy")}</button>
        </div>
      )}
    </>
  );
}
