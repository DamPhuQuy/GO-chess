import { useEffect, useLayoutEffect, useRef, useState } from "react";
import BoardPreview from "../components/BoardPreview.jsx";
import GoBoard from "../components/GoBoard.jsx";
import { useGameSession } from "../context/GameSessionContext.jsx";
import { useLanguage } from "../context/LanguageContext.jsx";
import { getNoticeMessage } from "../messages.js";

const DIFFICULTY_OPTIONS = [
  { id: "beginner", title: "Tập sự", visits: 2 },
  { id: "easy", title: "Dễ", visits: 4 },
  { id: "medium", title: "Trung bình", visits: 8 },
  { id: "hard", title: "Khó", visits: 16 },
  { id: "master", title: "Cao thủ", visits: 32 },
  { id: "custom", title: "Tùy chỉnh" },
];

function formatScore(score) {
  return Number.isInteger(score) ? String(score) : score.toFixed(1).replace(".", ",");
}

function getDifficultyLabel(difficulty, visits) {
  if (difficulty === "custom") return `Tùy chỉnh (${visits} lượt)`;
  return DIFFICULTY_OPTIONS.find(option => option.id === difficulty)?.title ?? "Tiêu chuẩn";
}

function Notice({ notice }) {
  const { t } = useLanguage();
  const message = useRef(null);
  useLayoutEffect(() => {
    if (notice?.type === "error") message.current.scrollIntoView({ block: "nearest", behavior: "instant" });
  }, [notice]);
  if (!notice) return null;

  return (
    <p
      ref={message}
      className={`notice notice--${notice.type}`}
      role={notice.type === "error" ? "alert" : "status"}
      aria-live={notice.type === "error" ? "assertive" : "polite"}
    >
      {getNoticeMessage(notice, t)}
    </p>
  );
}

function GameHistory() {
  const { gameHistory, loadHistory, resumeGame, isRequestPending } = useGameSession();
  return (
    <details className="setup-block" onToggle={(event) => { if (event.currentTarget.open) loadHistory(); }}>
      <summary>Lịch sử ván cờ</summary>
      {!gameHistory && isRequestPending && <p role="status">Đang tải lịch sử…</p>}
      {gameHistory?.length === 0 && <p className="form-hint">Bạn chưa có ván cờ nào.</p>}
      {gameHistory?.map((game) => (
        <div className="history-row" key={game.id}>
          <div>
            <strong>{game.name}</strong>
            <p className="form-hint">
              {game.board_size}×{game.board_size} · {game.opponent_type === "BOT" ? "Máy" : "Người chơi"}
              {" · "}{new Date(game.updated_at).toLocaleDateString("vi-VN")}
            </p>
          </div>
          <button className="text-link" type="button" disabled={isRequestPending} onClick={() => resumeGame(game.id)}>
            {game.status === "ACTIVE" ? "Tiếp tục" : "Xem kết quả"}
          </button>
        </div>
      ))}
    </details>
  );
}

function SetupPage() {
  const {
    playerProfile, authenticatePlayer, isRequestPending, notice, canRetryRestore,
    startGame, joinGame, retryRestore,
  } = useGameSession();
  const [boardSize, setBoardSize] = useState(9);
  const [difficulty, setDifficulty] = useState("medium");
  const [customVisits, setCustomVisits] = useState(100);
  const [opponentType, setOpponentType] = useState("BOT");
  const [gameMode, setGameMode] = useState("PUBLIC");
  const [gameName, setGameName] = useState("");
  const [gamePassword, setGamePassword] = useState("");
  const [isRegistering, setIsRegistering] = useState(false);
  const profileForm = useRef(null);
  const [inviteCode, setInviteCode] = useState("");
  const [joinPassword, setJoinPassword] = useState("");

  useEffect(() => {
    if (playerProfile) return;
    setGamePassword("");
    setInviteCode("");
    setJoinPassword("");
  }, [playerProfile]);

  const needsProfile = opponentType === "HUMAN";
  const shouldSignIn = needsProfile && !playerProfile;
  const canStart = !isRequestPending
    && (!needsProfile || shouldSignIn || gameMode !== "PRIVATE" || gamePassword.trim().length > 0);

  function focusLogin() {
    profileForm.current.open = true;
    profileForm.current.querySelector("input").focus();
  }

  const handleStart = () => {
    if (!canStart) return;
    const settings = {
      boardSize,
      difficulty: opponentType === "BOT" ? difficulty : "medium",
      opponentType,
      gameMode: needsProfile ? gameMode : "PUBLIC",
    };
    if (difficulty === "custom" && opponentType === "BOT") settings.customVisits = Number(customVisits);
    if (needsProfile && gameName.trim()) settings.name = gameName.trim();
    if (needsProfile && gameMode === "PRIVATE") settings.password = gamePassword;
    startGame(settings);
  };

  const handleAuthentication = async (event) => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const hasSignedIn = await authenticatePlayer({
      username: fields.get("username").trim(),
      password: fields.get("password"),
    }, isRegistering);
    if (hasSignedIn) setIsRegistering(false);
  };

  const handleJoin = (event) => {
    event.preventDefault();
    joinGame({ inviteCode: inviteCode.trim(), password: joinPassword });
  };

  return (
    <main className="setup-page" id="main-content" data-enter>
      <section className="setup-stage" aria-labelledby="setup-heading">
        <div className="setup-stage-inner wrap">
          <div className="setup-copy">
            <p className="eyebrow">Cờ vây · Bàn 9×9 và 19×19</p>
            <h1 id="setup-heading">Chọn đối thủ. Bắt đầu một ván cờ.</h1>
            <p className="page-intro">
              Chơi với máy hoặc mời bạn bè vào phòng riêng. Có bàn 9×9 cho ván nhanh và bàn 19×19 cho ván tiêu chuẩn.
            </p>

        <div className="setup-options" aria-busy={isRequestPending}>
          <h2 className="setup-section-title">Đối thủ trong ván</h2>
          <div className="board-selection-grid" role="radiogroup" aria-label="Loại đối thủ">
            {[{ id: "BOT", title: "Máy", description: "Chơi một mình, có thể chọn độ khó" }, { id: "HUMAN", title: "Người chơi", description: "Tạo phòng và mời đối thủ bằng mã" }].map((option) => (
              <button
                key={option.id}
                type="button"
                className={`selection-card ${opponentType === option.id ? "selection-card--active" : ""}`}
                disabled={isRequestPending}
                onClick={() => setOpponentType(option.id)}
                role="radio"
                aria-checked={opponentType === option.id}
              >
                <strong>{option.title}</strong>
                <span className="choice-description">{option.description}</span>
              </button>
            ))}
          </div>

          {playerProfile ? <GameHistory /> : (
            <details className="profile-form setup-block" ref={profileForm} open={needsProfile}>
              <summary>Đăng nhập hoặc đăng ký</summary>
              <form onSubmit={handleAuthentication}>
                <p className="form-hint">Đăng nhập để chơi với bạn bè và tiếp tục các ván đã lưu.</p>
                <label htmlFor="player-username">Tên người chơi</label>
                <input id="player-username" name="username" autoComplete="username" minLength="3" maxLength="32" pattern="[a-zA-Z0-9_\-]+" required />
                <label htmlFor="player-password">Mật khẩu</label>
                <input id="player-password" name="password" type="password" autoComplete={isRegistering ? "new-password" : "current-password"} minLength="6" maxLength="128" required />
                <div className="inline-fields">
                  <button className="button button--secondary" type="submit" disabled={isRequestPending}>
                    {isRegistering ? "Đăng ký" : "Đăng nhập"}
                  </button>
                  <button className="text-link" type="button" disabled={isRequestPending} onClick={() => setIsRegistering(!isRegistering)}>
                    {isRegistering ? "Đã có tài khoản? Đăng nhập" : "Chưa có tài khoản? Đăng ký"}
                  </button>
                </div>
              </form>
            </details>
          )}
          <Notice notice={notice} />

          {needsProfile && (
            <div className="setup-block">
              <h2 className="setup-section-title">Phòng đấu</h2>
              <label className="field-label" htmlFor="game-name">Tên phòng <span>(không bắt buộc)</span></label>
              <input id="game-name" maxLength="64" value={gameName} onChange={(event) => setGameName(event.target.value)} placeholder="Ví dụ: Ván tối nay" disabled={isRequestPending} />
              <div className="inline-fields">
                <label><input type="radio" name="game-mode" checked={gameMode === "PUBLIC"} onChange={() => setGameMode("PUBLIC")} disabled={isRequestPending} /> Phòng công khai</label>
                <label><input type="radio" name="game-mode" checked={gameMode === "PRIVATE"} onChange={() => setGameMode("PRIVATE")} disabled={isRequestPending} /> Phòng riêng</label>
              </div>
              {gameMode === "PRIVATE" && (
                <>
                  <label className="field-label" htmlFor="game-password">Mật khẩu phòng</label>
                  <input id="game-password" type="password" maxLength="128" value={gamePassword} onChange={(event) => setGamePassword(event.target.value)} autoComplete="new-password" disabled={isRequestPending} />
                </>
              )}
            </div>
          )}

          <h2 className="setup-section-title">Kích thước bàn</h2>
          <div className="board-selection-grid" role="radiogroup" aria-label="Kích thước bàn cờ">
            {[9, 19].map((size) => (
              <button
                key={size}
                type="button"
                className={`selection-card ${boardSize === size ? "selection-card--active" : ""}`}
                disabled={isRequestPending}
                onClick={() => setBoardSize(size)}
                role="radio"
                aria-checked={boardSize === size}
              >
                <span className="choice-size">{size}×{size}</span>
                <span className="choice-description">
                  {size === 9 ? "Bàn nhỏ · Ván ngắn luyện nhanh" : "Bàn tiêu chuẩn · Thế cờ rộng"}
                </span>
              </button>
            ))}
          </div>

          {opponentType === "BOT" && <div className="difficulty-control">
          <label className="setup-section-title" htmlFor="difficulty-select">Độ khó KataGo</label>
          <select
            id="difficulty-select"
            className="difficulty-select"
            value={difficulty}
            onChange={(event) => setDifficulty(event.target.value)}
            disabled={isRequestPending}
          >
            {DIFFICULTY_OPTIONS.map((option) => (
              <option key={option.id} value={option.id}>
                {option.title}{option.visits ? ` · ${option.visits} lượt tính toán/nước` : ""}
              </option>
            ))}
          </select>
          <p className="difficulty-hint">Số lượt tính là mức tối đa cho mỗi nước. Máy dự phòng sẽ đi thay nếu KataGo không phản hồi kịp.</p>

          {difficulty === "custom" && (
            <div className="custom-visits-box">
              <label htmlFor="custom-visits-input">
                Số lượt tính tối đa (1–2.000)
              </label>
              <input
                id="custom-visits-input"
                type="number"
                min="1"
                max="2000"
                value={customVisits}
                onChange={(e) => setCustomVisits(Math.max(1, Math.min(2000, Number(e.target.value) || 1)))}
                className="custom-visits-input"
                disabled={isRequestPending}
              />
            </div>
          )}
          </div>}

          <button
            type="button"
            className="button button--primary start-game-button"
            disabled={!canStart}
            onClick={shouldSignIn ? focusLogin : handleStart}
          >
            {shouldSignIn ? "Đăng nhập để mở phòng" : `Bắt đầu ván ${boardSize}×${boardSize}`}
          </button>

          {canRetryRestore && (
            <button className="text-link restore-link" type="button" disabled={isRequestPending} onClick={retryRestore}>
              Thử khôi phục ván trước
            </button>
          )}

          <details className="join-room setup-block">
            <summary id="join-room-heading">Mã phòng</summary>
            {!playerProfile ? (
              <>
              <p className="form-hint">Đăng nhập trước khi vào phòng.</p>
              <button className="text-link" type="button" onClick={focusLogin}>Đăng nhập hoặc đăng ký</button>
              </>
            ) : (
              <form onSubmit={handleJoin}>
                <label className="field-label" htmlFor="invite-code">Mã mời gồm 6 chữ số</label>
                <input id="invite-code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength="6" required value={inviteCode} onChange={(event) => setInviteCode(event.target.value.replace(/\D/g, "").slice(0, 6))} disabled={isRequestPending} />
                <label className="field-label" htmlFor="join-password">Mật khẩu phòng <span>(nếu có)</span></label>
                <input id="join-password" type="password" autoComplete="off" value={joinPassword} onChange={(event) => setJoinPassword(event.target.value)} disabled={isRequestPending} />
                <button className="button button--secondary" type="submit" disabled={isRequestPending || inviteCode.length !== 6}>Vào phòng</button>
              </form>
            )}
          </details>
          </div>
          </div>
          <aside className="setup-art" aria-label="Hình minh họa bàn cờ vây">
            <div className="preview-label">
              <span className="preview-ring" aria-hidden="true" />
              <span>Bàn cờ · {boardSize}×{boardSize} · {opponentType === "BOT" ? "Máy" : "Đối kháng"}</span>
            </div>
            <BoardPreview boardSize={boardSize} />
          </aside>
        </div>
      </section>
    </main>
  );
}

function FinalScore({ gameState, playerColor, opponentName }) {
  if (gameState.status !== "finished" || !gameState.result) return null;

  const { winner, reason, score } = gameState.result;
  const hasWon = winner === playerColor;
  let resultMessage = "Ván cờ hòa.";
  if (reason === "resignation") {
    resultMessage = hasWon ? `${opponentName} đã đầu hàng. Bạn thắng.` : "Bạn đã đầu hàng.";
  } else if (winner !== "draw") {
    resultMessage = hasWon ? "Bạn thắng." : `${opponentName} thắng.`;
  }

  const scoreDetails = score
    ? `Đen ${formatScore(score.blackTotal)} · Trắng ${formatScore(score.whiteTotal)} (gồm 7,5 điểm komi) · ${score.neutralArea} điểm trung lập`
    : null;

  return (
    <section className="final-score" aria-labelledby="final-score-heading">
      <h2 id="final-score-heading">Kết quả</h2>
      <p className="result-message">{resultMessage}</p>
      {scoreDetails && <p className="score-details">{scoreDetails}</p>}
    </section>
  );
}

function GameStatus({ gameState, isHumanTurn, isComputerThinking, isWaitingForOpponent, opponentName }) {
  let statusText = "Ván cờ đã kết thúc";
  let activeColor = gameState.toMove;

  if (gameState.status !== "finished") {
    statusText = gameState.opponentType === "BOT"
      ? (isComputerThinking ? "Máy đang tính toán…" : isHumanTurn ? "Đến lượt bạn" : `Đến lượt ${opponentName}`)
      : (isWaitingForOpponent ? "Đang chờ người chơi vào phòng…" : isHumanTurn ? "Đến lượt bạn" : `Đến lượt ${opponentName}`);
  }

  return (
    <div className="turn-card" aria-live="polite" aria-atomic="true">
      <span className={`turn-stone turn-stone--${activeColor}`} aria-hidden="true" />
      <div>
        <p className="eyebrow">{gameState.opponentType === "BOT" ? `Lượt đi · ${opponentName}` : "Lượt đi · Đấu với người chơi"}</p>
        <p className="game-status">{statusText}</p>
      </div>
    </div>
  );
}

function CaptureRow({ color, player, count }) {
  return (
    <div className="score-row">
      <span className="player-label">
        <span className={`mini-stone mini-stone--${color}`} aria-hidden="true" />
        {color === "black" ? "Đen" : "Trắng"} · {player}
      </span>
      <span className="capture-count">Bắt {count}</span>
    </div>
  );
}

function ActiveGamePage() {
  const {
    gameState, playerProfile, isHumanTurn, isRequestPending, isComputerThinking,
    notice, submitAction, returnToSetup, cancelRoom,
  } = useGameSession();
  const canPlay = isHumanTurn && !isRequestPending;
  const [isResignConfirmationOpen, setIsResignConfirmationOpen] = useState(false);
  const [isCodeCopied, setIsCodeCopied] = useState(false);
  const isHumanGame = gameState.opponentType === "HUMAN";
  const playerColor = isHumanGame && playerProfile
    ? gameState.blackPlayerId === playerProfile.id ? "black" : gameState.whitePlayerId === playerProfile.id ? "white" : null
    : "black";
  const botName = { katago: "KataGo", fallback: "Máy dự phòng" }[gameState.botEngine] ?? "Máy";
  const opponentName = isHumanGame ? "Đối thủ" : botName;
  const isWaitingForOpponent = isHumanGame && !gameState.whitePlayerId;
  const roomLabel = gameState.gameMode === "PRIVATE" ? "Phòng riêng" : "Phòng công khai";
  const botLabel = getDifficultyLabel(gameState.difficulty, gameState.visits);

  const copyInviteCode = async () => {
    try {
      await navigator.clipboard.writeText(gameState.inviteCode || "");
      setIsCodeCopied(true);
      window.setTimeout(() => setIsCodeCopied(false), 1800);
    } catch {
      setIsCodeCopied(false);
    }
  };

  return (
    <main className="game-page" id="main-content" data-enter>
      <header className="game-heading">
        <div>
          <p className="eyebrow">
            Nước {gameState.moveNumber} · {isHumanGame ? roomLabel : `Mức đã chọn · ${botLabel}`}
          </p>
          <h1>{gameState.name || `Bàn ${gameState.size}×${gameState.size}`}</h1>
        </div>
        {isWaitingForOpponent && playerProfile && gameState.creatorId === playerProfile.id ? (
          <button className="button button--secondary" type="button" disabled={isRequestPending} onClick={cancelRoom}>
            Hủy phòng
          </button>
        ) : (playerProfile || gameState.status === "finished") && (
          <button className="button button--secondary" type="button" disabled={isRequestPending} onClick={returnToSetup}>
            {gameState.status === "finished" ? "Chơi ván mới" : "Về trang chọn ván"}
          </button>
        )}
      </header>

      {isWaitingForOpponent && gameState.inviteCode && (
        <section className="invite-banner" aria-label="Mã mời phòng">
          <div>
            <p className="eyebrow">MÃ MỜI · {roomLabel}</p>
            <strong className="invite-code">{gameState.inviteCode}</strong>
          </div>
          <button className="button button--secondary" type="button" onClick={copyInviteCode}>
            {isCodeCopied ? "Đã sao chép" : "Sao chép mã"}
          </button>
        </section>
      )}

      <div className="game-layout">
        <section className="board-section" aria-labelledby="board-heading">
          <div className="board-section-heading">
            <h2 id="board-heading">Bàn cờ</h2>
            <p>{gameState.status === "finished" ? "Ván cờ đã kết thúc." : canPlay ? "Chạm vào một điểm hoặc dùng phím mũi tên để chọn." : isWaitingForOpponent ? "Gửi mã mời để người chơi Trắng vào phòng." : "Đợi lượt của bạn để đặt quân."}</p>
          </div>
          <GoBoard
            key={gameState.id}
            gameState={gameState}
            canPlay={canPlay}
            onMove={(x, y) => submitAction({ type: "move", x, y })}
          />
        </section>

        <aside className="game-panel" aria-label="Trạng thái ván cờ">
          <GameStatus
            gameState={gameState}
            isHumanTurn={isHumanTurn}
            isComputerThinking={isComputerThinking}
            isWaitingForOpponent={isWaitingForOpponent}
            opponentName={opponentName}
          />
          {gameState.botEngine === "fallback" && (
            <p className="rules-note" role="status">KataGo không khả dụng. Máy dự phòng đã thực hiện lượt vừa rồi.</p>
          )}
          <div className="capture-list" aria-label="Số quân đã bắt">
            <CaptureRow color="black" player={playerColor === "black" ? "Bạn" : isHumanGame ? "Đối thủ" : "Bạn"} count={gameState.captures.black} />
            <CaptureRow color="white" player={playerColor === "white" ? "Bạn" : opponentName} count={gameState.captures.white} />
          </div>

          <FinalScore gameState={gameState} playerColor={playerColor} opponentName={opponentName} />

          <div className="action-buttons">
            <button
              className="button button--secondary"
              type="button"
              disabled={!canPlay}
              onClick={() => submitAction({ type: "pass" })}
            >
              Bỏ lượt
            </button>
            <button
              className="button button--secondary"
              type="button"
              disabled={!canPlay}
              onClick={() => setIsResignConfirmationOpen(true)}
            >
              Đầu hàng
            </button>
          </div>
          {isResignConfirmationOpen && gameState.status === "active" && (
            <div className="resign-confirmation" role="group" aria-label="Xác nhận đầu hàng">
              <p>Bạn muốn kết thúc ván cờ này?</p>
              <div className="resign-confirmation-actions">
                <button
                  className="button button--danger"
                  type="button"
                  disabled={!canPlay}
                  onClick={() => {
                    setIsResignConfirmationOpen(false);
                    submitAction({ type: "resign" });
                  }}
                >
                  Xác nhận đầu hàng
                </button>
                <button className="text-link" type="button" onClick={() => setIsResignConfirmationOpen(false)}>
                  Tiếp tục ván
                </button>
              </div>
            </div>
          )}
          <p className="rules-note">
            Hai lượt bỏ liên tiếp kết thúc ván. Đếm điểm theo diện tích; Trắng được cộng 7,5 điểm komi.
          </p>
          <Notice notice={notice} />
        </aside>
      </div>
    </main>
  );
}

export default function PlayPage() {
  const { gameState, isRestoring } = useGameSession();

  if (isRestoring) {
    return (
      <main className="loading-page" id="main-content" role="status" aria-live="polite">
        <span className="loading-stone" aria-hidden="true" />
        <p>Đang khôi phục phiên chơi…</p>
      </main>
    );
  }

  return gameState ? <ActiveGamePage /> : <SetupPage />;
}
