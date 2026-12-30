import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link } from "wouter";
import BoardPreview from "../components/BoardPreview.jsx";
import GoBoard from "../components/GoBoard.jsx";
import { useGameSession } from "../context/GameSessionContext.jsx";
import { useLanguage } from "../context/LanguageContext.jsx";
import { getNoticeMessage } from "../messages.js";
import { getCoordinate } from "../board.js";

function getDifficultyOptions(t) {
  return [
    { id: "beginner", title: t("Beginner", "Tập sự"), visits: 2 },
    { id: "easy", title: t("Easy", "Dễ"), visits: 4 },
    { id: "medium", title: t("Medium", "Trung bình"), visits: 8 },
    { id: "hard", title: t("Hard", "Khó"), visits: 16 },
    { id: "master", title: t("Master", "Cao thủ"), visits: 32 },
    { id: "custom", title: t("Custom", "Tùy chỉnh") },
  ];
}

function useDifficultyLabel(difficulty, visits) {
  const { t, locale } = useLanguage();
  if (difficulty === "custom") {
    const count = visits.toLocaleString(locale);
    return t(`Custom (${count} ${visits === 1 ? "visit" : "visits"})`, `Tùy chỉnh (${count} lượt)`);
  }
  return getDifficultyOptions(t).find(option => option.id === difficulty)?.title ?? t("Standard", "Tiêu chuẩn");
}

function getGameName(name, inviteCode, t) {
  return inviteCode && name === `Game #${inviteCode}` ? t(name, `Ván #${inviteCode}`) : name;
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
  const { t, locale } = useLanguage();
  const { gameHistory, loadHistory, resumeGame, isRequestPending } = useGameSession();
  return (
    <details className="setup-block" onToggle={(event) => { if (event.currentTarget.open) loadHistory(); }}>
      <summary>{t("Game history", "Lịch sử ván cờ")}</summary>
      {!gameHistory && isRequestPending && <p role="status">{t("Loading game history…", "Đang tải lịch sử…")}</p>}
      {gameHistory?.length === 0 && <p className="form-hint">{t("You haven’t played any games yet.", "Bạn chưa có ván cờ nào.")}</p>}
      {gameHistory?.map((game) => (
        <div className="history-row" key={game.id}>
          <div>
            <strong>{getGameName(game.name, game.invite_code, t)}</strong>
            <p className="form-hint">
              {game.board_size}×{game.board_size} · {game.opponent_type === "BOT" ? t("Computer", "Máy")
                : game.opponent_name || t("Waiting for White", "Chờ Trắng vào phòng")}
              {game.to_move && (game.to_move === "black" ? t(" · Black to play", " · Lượt Đen") : t(" · White to play", " · Lượt Trắng"))}
              {" · "}{new Date(game.updated_at).toLocaleDateString(locale)}
            </p>
          </div>
          <button className="text-link" type="button" disabled={isRequestPending} onClick={() => resumeGame(game.id)}>
            {game.status === "ACTIVE" ? t("Resume", "Tiếp tục") : t("View results", "Xem kết quả")}
          </button>
        </div>
      ))}
    </details>
  );
}

function SetupPage() {
  const { t } = useLanguage();
  const {
    playerProfile, authenticatePlayer, isRequestPending, notice, restoreRetry,
    startGame, joinGame, retryRestore, pausedGuest, resumeGame,
    boardSize, setBoardSize, difficulty, setDifficulty, customVisits, setCustomVisits,
  } = useGameSession();
  const [opponentType, setOpponentType] = useState("BOT");
  const [gameMode, setGameMode] = useState("PUBLIC");
  const [gameName, setGameName] = useState("");
  const [gamePassword, setGamePassword] = useState("");
  const [isRegistering, setIsRegistering] = useState(false);
  const profileForm = useRef(null);
  const [inviteCode, setInviteCode] = useState("");
  const [joinPassword, setJoinPassword] = useState("");
  const usernameHint = t(
    "Use 3–32 letters (A–Z, a–z), digits, underscores or hyphens. For example, dat_01.",
    "Dùng 3–32 ký tự gồm chữ cái không dấu (A–Z, a–z), chữ số, dấu gạch dưới hoặc gạch ngang. Ví dụ dat_01.",
  );
  const passwordHint = t("Use 6–128 characters, up to 72 UTF-8 bytes.", "Dùng 6–128 ký tự, tối đa 72 byte UTF-8.");

  useLayoutEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, []);

  useEffect(() => {
    if (playerProfile) return;
    setGamePassword("");
    setInviteCode("");
    setJoinPassword("");
  }, [playerProfile]);

  const needsProfile = opponentType === "HUMAN";
  const shouldSignIn = needsProfile && !playerProfile;
  const visits = Number(customVisits);
  const hasInvalidVisits = !needsProfile && difficulty === "custom"
    && (!Number.isInteger(visits) || visits < 1 || visits > 2000);
  const canStart = !isRequestPending && !hasInvalidVisits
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
    if (difficulty === "custom" && opponentType === "BOT") settings.customVisits = visits;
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
            <p className="eyebrow">{t("Go · 9×9 and 19×19 boards", "Cờ vây · Bàn 9×9 và 19×19")}</p>
            <h1 id="setup-heading">{t("Choose your opponent and start a game.", "Chọn đối thủ. Bắt đầu một ván cờ.")}</h1>
            <p className="page-intro">
              {t(
                "Play against the computer or invite a friend to a private room. Choose 9×9 for a quick game or 19×19 for a standard game.",
                "Chơi với máy hoặc mời bạn bè vào phòng riêng. Có bàn 9×9 cho ván nhanh và bàn 19×19 cho ván tiêu chuẩn.",
              )}
            </p>

          <Link className="text-link" href="/docs#muc-tieu-va-ban-co">{t("New to Go? Try three moves", "Mới chơi cờ vây? Thử ba nước")}</Link>
        <div className="setup-options" aria-busy={isRequestPending}>
          {pausedGuest && (
            <div className="invite-banner">
              <p className="eyebrow">{pausedGuest.size}×{pausedGuest.size} · {t("Guest game in this tab", "Ván khách trong thẻ này")} · {t("Move", "Nước")} {pausedGuest.moveNumber}</p>
              <button className="button button--secondary" type="button" disabled={isRequestPending} onClick={() => resumeGame(pausedGuest.id)}>
                {t("Resume guest game", "Tiếp tục ván khách")}
              </button>
            </div>
          )}
          <h2 className="setup-section-title">{t("Opponent", "Đối thủ trong ván")}</h2>
          <div className="board-selection-grid" role="radiogroup" aria-label={t("Opponent type", "Loại đối thủ")}>
            {[
              { id: "BOT", title: t("Computer", "Máy"), description: t("Play solo at your preferred difficulty", "Chơi một mình, có thể chọn độ khó") },
              { id: "HUMAN", title: t("Player", "Người chơi"), description: t("Create a room and share the invite code", "Tạo phòng và mời đối thủ bằng mã") },
            ].map((option) => (
              <label key={option.id} className="selection-card">
                <input type="radio" name="opponent" checked={opponentType === option.id}
                  disabled={isRequestPending} onChange={() => setOpponentType(option.id)} />
                <strong>{option.title}</strong>
                <span className="choice-description">{option.description}</span>
              </label>
            ))}
          </div>

          {playerProfile ? <GameHistory key={playerProfile.id} /> : (
            <details className="profile-form setup-block" ref={profileForm} open={needsProfile}>
              <summary>{t("Sign in or sign up", "Đăng nhập hoặc đăng ký")}</summary>
              <form onSubmit={handleAuthentication}>
                <p className="form-hint">{t("Sign in to play with friends and resume saved games.", "Đăng nhập để chơi với bạn bè và tiếp tục các ván đã lưu.")}</p>
                <label htmlFor="player-username">{t("Username", "Tên người chơi")}</label>
                <input id="player-username" name="username" autoComplete="username" minLength="3" maxLength="32" pattern="[a-zA-Z0-9_\-]+" required
                  aria-describedby="username-hint" onInvalid={event => event.target.setCustomValidity(usernameHint)}
                  onInput={event => event.target.setCustomValidity("")} />
                <p className="form-hint" id="username-hint">{usernameHint}</p>
                <label htmlFor="player-password">{t("Password", "Mật khẩu")}</label>
                <input id="player-password" name="password" type="password" autoComplete={isRegistering ? "new-password" : "current-password"} minLength="6" maxLength="128" required
                  aria-describedby="password-hint" onInvalid={event => event.target.setCustomValidity(passwordHint)}
                  onInput={event => event.target.setCustomValidity("")} />
                <p className="form-hint" id="password-hint">{passwordHint}</p>
                <div className="inline-fields">
                  <button className="button button--secondary" type="submit" disabled={isRequestPending}>
                    {isRegistering ? t("Sign up", "Đăng ký") : t("Sign in", "Đăng nhập")}
                  </button>
                  <button className="text-link" type="button" disabled={isRequestPending} onClick={() => setIsRegistering(!isRegistering)}>
                    {isRegistering ? t("Already have an account? Sign in", "Đã có tài khoản? Đăng nhập") : t("New here? Sign up", "Chưa có tài khoản? Đăng ký")}
                  </button>
                </div>
              </form>
            </details>
          )}
          {!notice?.target && <Notice notice={notice} />}
          {restoreRetry && (
            <button className="text-link restore-link" type="button" disabled={isRequestPending} onClick={retryRestore}>
              {restoreRetry === "game" ? t("Try restoring the previous game", "Thử khôi phục ván trước") : t("Try reconnecting", "Thử kết nối lại")}
            </button>
          )}

          {needsProfile && (
            <div className="setup-block">
              <h2 className="setup-section-title">{t("Room settings", "Phòng đấu")}</h2>
              <label className="field-label" htmlFor="game-name">{t("Room name", "Tên phòng")} <span>{t("(optional)", "(không bắt buộc)")}</span></label>
              <input id="game-name" maxLength="64" value={gameName} onChange={(event) => setGameName(event.target.value)} placeholder={t("Tonight’s game", "Ví dụ: Ván tối nay")} disabled={isRequestPending} />
              <div className="inline-fields">
                <label><input type="radio" name="game-mode" checked={gameMode === "PUBLIC"} onChange={() => setGameMode("PUBLIC")} disabled={isRequestPending} /> {t("Public room", "Phòng công khai")}</label>
                <label><input type="radio" name="game-mode" checked={gameMode === "PRIVATE"} onChange={() => setGameMode("PRIVATE")} disabled={isRequestPending} /> {t("Private room", "Phòng riêng")}</label>
              </div>
              {gameMode === "PRIVATE" && (
                <>
                  <label className="field-label" htmlFor="game-password">{t("Room password", "Mật khẩu phòng")}</label>
                  <input id="game-password" type="password" maxLength="128" value={gamePassword} onChange={(event) => setGamePassword(event.target.value)} autoComplete="new-password" disabled={isRequestPending} />
                </>
              )}
            </div>
          )}

          <h2 className="setup-section-title">{t("Board size", "Kích thước bàn")}</h2>
          <div className="board-selection-grid" role="radiogroup" aria-label={t("Board size", "Kích thước bàn cờ")}>
            {[9, 19].map((size) => (
              <label key={size} className="selection-card">
                <input type="radio" name="board-size" checked={boardSize === size}
                  disabled={isRequestPending} onChange={() => setBoardSize(size)} />
                <span className="choice-size">{size}×{size}</span>
                <span className="choice-description">
                  {size === 9 ? t("Small board · Quick practice", "Bàn nhỏ · Ván ngắn luyện nhanh") : t("Standard board · More room for strategy", "Bàn tiêu chuẩn · Thế cờ rộng")}
                </span>
              </label>
            ))}
          </div>

          {opponentType === "BOT" && <div className="difficulty-control">
          <label className="setup-section-title" htmlFor="difficulty-select">{t("KataGo difficulty", "Độ khó KataGo")}</label>
          <select
            id="difficulty-select"
            className="difficulty-select"
            value={difficulty}
            onChange={(event) => setDifficulty(event.target.value)}
            disabled={isRequestPending}
          >
            {getDifficultyOptions(t).map((option) => (
              <option key={option.id} value={option.id}>
                {option.title}{option.visits ? t(` · ${option.visits} visits per move`, ` · ${option.visits} lượt tính toán/nước`) : ""}
              </option>
            ))}
          </select>
          <p className="difficulty-hint">
            {t(
              "KataGo aims for the selected number of visits per move. Time limits and server load can affect the actual count. If KataGo times out, a backup engine plays the move.",
              "Số lượt tính là mục tiêu cho mỗi nước, có thể thay đổi theo thời gian và tải máy. Máy dự phòng sẽ đi thay nếu KataGo không phản hồi kịp.",
            )}
          </p>

          {difficulty === "custom" && (
            <div className="custom-visits-box">
              <label htmlFor="custom-visits-input">
                {t("Maximum visits per move (1–2,000)", "Số lượt tính tối đa (1–2.000)")}
              </label>
              <input
                id="custom-visits-input"
                type="number"
                min="1"
                max="2000"
                value={customVisits}
                onChange={(event) => setCustomVisits(event.target.value)}
                aria-invalid={hasInvalidVisits}
                aria-describedby={hasInvalidVisits ? "custom-visits-error" : undefined}
                className="custom-visits-input"
                disabled={isRequestPending}
              />
              {hasInvalidVisits && (
                <p id="custom-visits-error" className="form-hint" role="alert">{t("Enter a whole number from 1 to 2,000.", "Hãy nhập số nguyên từ 1 đến 2.000.")}</p>
              )}
            </div>
          )}
          </div>}

          <button
            type="button"
            className="button button--primary start-game-button"
            disabled={!canStart}
            onClick={shouldSignIn ? focusLogin : handleStart}
          >
            {shouldSignIn ? t("Sign in to create a room", "Đăng nhập để mở phòng") : t(`Start ${boardSize}×${boardSize} game`, `Bắt đầu ván ${boardSize}×${boardSize}`)}
          </button>

          {notice?.target === "start" && <Notice notice={notice} />}

          <details className="join-room setup-block">
            <summary id="join-room-heading">{t("Join with an invite code", "Mã phòng")}</summary>
            {!playerProfile ? (
              <>
              <p className="form-hint">{t("Sign in to join a room.", "Đăng nhập trước khi vào phòng.")}</p>
              <button className="text-link" type="button" onClick={focusLogin}>{t("Sign in or sign up", "Đăng nhập hoặc đăng ký")}</button>
              </>
            ) : (
              <form onSubmit={handleJoin}>
                <label className="field-label" htmlFor="invite-code">{t("6-digit invite code", "Mã mời gồm 6 chữ số")}</label>
                <input id="invite-code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength="6" required value={inviteCode} onChange={(event) => setInviteCode(event.target.value.replace(/\D/g, "").slice(0, 6))} disabled={isRequestPending} />
                <label className="field-label" htmlFor="join-password">{t("Room password", "Mật khẩu phòng")} <span>{t("(if required)", "(nếu có)")}</span></label>
                <input id="join-password" type="password" autoComplete="off" value={joinPassword} onChange={(event) => setJoinPassword(event.target.value)} disabled={isRequestPending} />
                <button className="button button--secondary" type="submit" disabled={isRequestPending || inviteCode.length !== 6}>{t("Join room", "Vào phòng")}</button>
              </form>
            )}
            {notice?.target === "join" && <Notice notice={notice} />}
          </details>
          </div>
          </div>
          <aside className="setup-art" aria-label={t("Go board preview", "Hình minh họa bàn cờ vây")}>
            <div className="preview-label">
              <span className="preview-ring" aria-hidden="true" />
              <span>{t("Board ·", "Bàn cờ ·")} {boardSize}×{boardSize} · {opponentType === "BOT" ? t("Computer", "Máy") : t("Player", "Đối kháng")}</span>
            </div>
            <BoardPreview boardSize={boardSize} />
          </aside>
        </div>
      </section>
    </main>
  );
}

function FinalScore({ gameState, playerColor, opponentName }) {
  const { t, locale } = useLanguage();
  const { winner, reason, score } = gameState.result;
  const hasWon = winner === playerColor;
  const { format } = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  let resultMessage = t("The game ended in a draw.", "Ván cờ hòa.");
  if (reason === "resignation") {
    resultMessage = hasWon ? t(`${opponentName} resigned. You win.`, `${opponentName} đã đầu hàng. Bạn thắng.`) : t("You resigned.", "Bạn đã đầu hàng.");
  } else if (score && winner !== "draw") {
    const margin = format(Math.abs(score.blackTotal - score.whiteTotal));
    resultMessage = hasWon
      ? t(`You win by ${margin} points.`, `Bạn thắng ${margin} điểm.`)
      : t(`${opponentName} wins by ${margin} points.`, `${opponentName} thắng ${margin} điểm.`);
  }

  return (
    <section className="turn-card final-score" role="status" aria-labelledby="final-score-heading">
      <h2 id="final-score-heading">{t("Result", "Kết quả")}
        {winner === "black" && t(" · Black wins", " · Đen thắng")}
        {winner === "white" && t(" · White wins", " · Trắng thắng")}
      </h2>
      <p className="result-message">{resultMessage}</p>
      {score && <p className="score-details">
        {t("Black", "Đen")} {format(score.blackTotal)} · {t("White", "Trắng")} {format(score.whiteTotal)} · {t("Neutral", "Trung lập")} {score.neutralArea}
      </p>}
    </section>
  );
}

function ScoreBreakdown({ board, score }) {
  const { t, locale } = useLanguage();
  const { format } = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  return (
    <div className="score-breakdown">
      <h2>{t("How the score adds up", "Cách tính điểm")}</h2>
      {["black", "white"].map(color => {
        const stones = board.flat().filter(stone => stone === color).length;
        const area = score[`${color}Area`];
        return (
          <p key={color} className="score-details">
            <strong>{color === "black" ? t("Black", "Đen") : t("White", "Trắng")}</strong>
            {" · "}{stones} {t(stones === 1 ? "stone" : "stones", "quân")} + {area - stones} {t(area - stones === 1 ? "empty point" : "empty points", "điểm đất")}
            {color === "white" && ` + ${format(score.whiteKomi)} komi`} = <strong>{format(score[`${color}Total`])}</strong>
          </p>
        );
      })}
      <p className="score-details">{t("Captures are shown for reference. They add no extra points.", "Số quân bắt được chỉ để tham khảo, không cộng thêm vào điểm.")}</p>
    </div>
  );
}

function lastMoveText(gameState, t) {
  const { board, size, lastMove, lastMoveCaptures, consecutivePasses, toMove } = gameState;
  if (consecutivePasses) return toMove === "white" ? t("Black passed.", "Đen bỏ lượt.") : t("White passed.", "Trắng bỏ lượt.");
  if (!lastMove) return null;
  const color = board[lastMove.y][lastMove.x] === "black" ? t("Black", "Đen") : t("White", "Trắng");
  const point = getCoordinate(lastMove, size);
  const move = t(`${color} played ${point}.`, `${color} đi ${point}.`);
  if (!lastMoveCaptures) return move;
  return move + t(` Captured ${lastMoveCaptures} ${lastMoveCaptures === 1 ? "stone" : "stones"}.`, ` Bắt ${lastMoveCaptures} quân.`);
}

function GameStatus({ gameState, isHumanTurn, pendingAction, isWaitingForOpponent, isOutOfSync, opponentName }) {
  const { t } = useLanguage();
  const isAwaitingBot = gameState.opponentType === "BOT" && (gameState.toMove === "white" || pendingAction?.type === "move"
    || (pendingAction?.type === "pass" && !gameState.consecutivePasses));
  let statusText = isHumanTurn ? t("Your turn", "Đến lượt bạn") : t("Opponent’s turn", "Lượt đối thủ");

  if (isOutOfSync) {
    statusText = t("Resyncing…", "Đang đồng bộ lại…");
  } else if (isWaitingForOpponent) {
    statusText = t("Waiting for an opponent…", "Đang chờ đối thủ…");
  } else if (isAwaitingBot) {
    statusText = t("Waiting for White’s reply…", "Đang chờ máy đi Trắng…");
  } else if (pendingAction) {
    statusText = t("Sending…", "Đang gửi…");
  }

  return (
    <div className="turn-card" aria-live="polite" aria-atomic="true">
      <span className={`turn-stone turn-stone--${isAwaitingBot ? "white" : gameState.toMove}`} aria-hidden="true" />
      <div>
        <p className="eyebrow">{gameState.opponentType === "BOT" ? opponentName
          : isWaitingForOpponent ? t("Two-player game", "Ván hai người")
          : gameState.toMove === "black" ? t("Black to play", "Lượt Đen") : t("White to play", "Lượt Trắng")}</p>
        <p className="game-status">{statusText}</p>
        {!pendingAction && <p className="move-summary">{lastMoveText(gameState, t)}</p>}
      </div>
    </div>
  );
}

function CaptureRow({ color, player, count }) {
  const { t } = useLanguage();
  return (
    <div className="score-row">
      <span className="player-label">
        <span className={`mini-stone mini-stone--${color}`} aria-hidden="true" />
        {color === "black" ? t("Black", "Đen") : t("White", "Trắng")} · {player}
      </span>
      <span className="capture-count">{t(`${count} ${count === 1 ? "capture" : "captures"}`, `Bắt ${count}`)}</span>
    </div>
  );
}

function ActiveGamePage() {
  const { t } = useLanguage();
  const {
    gameState, playerProfile, playerColor, isHumanTurn, canResign, isRequestPending,
    notice, submitAction, leaveGame, cancelRoom, isOutOfSync, pendingAction,
  } = useGameSession();
  const canPlay = isHumanTurn && !isRequestPending && !isOutOfSync;
  const canConcede = canResign && !isRequestPending && !isOutOfSync;
  const [resignMoveNumber, setResignMoveNumber] = useState(null);
  const [copyStatus, setCopyStatus] = useState(null);
  const inviteCode = useRef(null);
  const [shouldShowCoordinates, setShouldShowCoordinates] = useState(true);
  const [isTerritoryVisible, setTerritoryVisible] = useState(true);
  const score = gameState.result?.score;
  const [shouldConfirmPlacement, setShouldConfirmPlacement] = useState(() =>
    gameState.size === 19 && window.matchMedia("(pointer: coarse), (max-width: 600px)").matches);
  const isHumanGame = gameState.opponentType === "HUMAN";
  const botName = { katago: "KataGo", fallback: t("Backup engine", "Máy dự phòng") }[gameState.botEngine] ?? t("Computer", "Máy");
  const opponentName = isHumanGame ? t("Your opponent", "Đối thủ") : botName;
  const isWaitingForOpponent = isHumanGame && !gameState.whitePlayerId;
  const roomLabel = gameState.gameMode === "PRIVATE" ? t("Private room", "Phòng riêng") : t("Public room", "Phòng công khai");
  const botLabel = useDifficultyLabel(gameState.difficulty, gameState.visits);
  const isFinalPass = isHumanTurn && gameState.consecutivePasses === 1;
  const boardNotice = isOutOfSync
    ? { type: "error", message: t("Connection lost. The board may be out of date. Resyncing…", "Mất kết nối. Bàn cờ có thể đã cũ. Đang đồng bộ lại…") }
    : notice;
  let boardHint = t("Wait for your turn to place a stone.", "Đợi lượt của bạn để đặt quân.");
  if (pendingAction?.type === "move") {
    const coordinate = getCoordinate(pendingAction, gameState.size);
    const color = playerColor === "black" ? t("Black", "Đen") : t("White", "Trắng");
    boardHint = t(`${color} ${coordinate} · Sending move…`, `${color} ${coordinate} · Đang gửi nước đi…`);
  } else if (pendingAction?.type === "pass") boardHint = t("Sending pass…", "Đang gửi lượt bỏ…");
  else if (pendingAction?.type === "resign") boardHint = t("Sending resignation…", "Đang gửi yêu cầu đầu hàng…");
  else if (score) boardHint = isTerritoryVisible
    ? t("Squares mark territory by color. × marks neutral points.", "Ô vuông chỉ đất từng màu. Dấu × chỉ điểm trung lập.")
    : t("Turn on territory below to check the count.", "Bật hiển thị đất dưới bàn để kiểm điểm.");
  else if (gameState.status === "finished") boardHint = t("Final position", "Thế cờ cuối ván");
  else if (isWaitingForOpponent) boardHint = t("Share the invite code so your opponent can join as White.", "Gửi mã mời để người chơi Trắng vào phòng.");
  else if (!isHumanGame && gameState.toMove === "white") boardHint = t("Move accepted. White is thinking…", "Đã nhận nước đi. Trắng đang suy nghĩ…");
  else if (canPlay) boardHint = shouldConfirmPlacement
    ? t("Tap to aim. Confirm below the board or tap another point.", "Chạm để chọn. Xác nhận dưới bàn hoặc chạm điểm khác.")
    : t("Tap to play, or use the arrow keys and press Enter.", "Chạm để đặt quân. Dùng phím mũi tên để chọn, Enter để đi.");

  useLayoutEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [gameState.id, gameState.status]);

  const copyInviteCode = async () => {
    try {
      await navigator.clipboard.writeText(gameState.inviteCode || "");
      setCopyStatus("copied");
    } catch {
      if (inviteCode.current) window.getSelection()?.selectAllChildren(inviteCode.current);
      setCopyStatus("manual");
    }
  };

  return (
    <main className="game-page" id="main-content" data-enter>
      <header className="game-heading">
        <div>
          <p className="eyebrow">
            {t("Move", "Nước")} {gameState.moveNumber} · {isHumanGame ? roomLabel : t(`Difficulty · ${botLabel}`, `Mức đã chọn · ${botLabel}`)}
          </p>
          <h1>{getGameName(gameState.name, gameState.inviteCode, t) || t(`${gameState.size}×${gameState.size} board`, `Bàn ${gameState.size}×${gameState.size}`)}</h1>
        </div>
        {isWaitingForOpponent && playerProfile && gameState.creatorId === playerProfile.id ? (
          <button className="button button--secondary" type="button" disabled={isRequestPending || isOutOfSync} onClick={cancelRoom}>
            {t("Cancel room", "Hủy phòng")}
          </button>
        ) : (
          <button className="button button--secondary" type="button" disabled={isRequestPending} onClick={leaveGame}>
            {gameState.status === "finished" ? t("New game", "Chơi ván mới") : t("Back to setup", "Về trang chọn ván")}
          </button>
        )}
      </header>

      {isWaitingForOpponent && gameState.inviteCode && (
        <section className="invite-banner" aria-label={t("Room invite code", "Mã mời phòng")}>
          <div>
            <p className="eyebrow">{t("Invite code ·", "MÃ MỜI ·")} {roomLabel}</p>
            <strong className="invite-code" ref={inviteCode}>{gameState.inviteCode}</strong>
          </div>
          <button className="button button--secondary" type="button" onClick={copyInviteCode}>
            {t("Copy code", "Sao chép mã")}
          </button>
          <p className="form-hint" role="status">
            {copyStatus === "copied" && t("Copied.", "Đã sao chép mã.")}
            {copyStatus === "manual" && t("Clipboard unavailable. Copy the six digits manually.", "Không thể tự sao chép. Hãy sao chép thủ công sáu chữ số trên.")}
            {!copyStatus && t("Your friend signs in on another device or browser profile and opens “Join with an invite code”.",
              "Bạn chơi đăng nhập trên thiết bị hoặc hồ sơ trình duyệt khác, rồi mở “Mã phòng”.")}
          </p>
        </section>
      )}

      <div className="game-layout">
        {gameState.result ? <FinalScore gameState={gameState} playerColor={playerColor} opponentName={opponentName} /> : <GameStatus
          gameState={gameState}
          isHumanTurn={isHumanTurn}
          pendingAction={pendingAction}
          isWaitingForOpponent={isWaitingForOpponent}
          isOutOfSync={isOutOfSync}
          opponentName={opponentName}
        />}
        <section className="board-section" aria-labelledby="board-heading">
          <div className="board-section-heading">
            <h2 id="board-heading">{t("Board", "Bàn cờ")}</h2>
            {boardNotice ? <Notice notice={boardNotice} /> : <p aria-live="polite">{boardHint}</p>}
          </div>
          <GoBoard
            key={gameState.id}
            gameState={gameState}
            canPlay={canPlay}
            shouldConfirmPlacement={shouldConfirmPlacement}
            shouldShowCoordinates={shouldShowCoordinates}
            marks={isTerritoryVisible ? score?.territory : null}
            pendingMove={pendingAction?.type === "move" ? pendingAction : null}
            onMove={(x, y) => submitAction({ type: "move", x, y })}
          />
          <div className="board-options">
            <label><input type="checkbox" checked={shouldShowCoordinates} onChange={event => setShouldShowCoordinates(event.target.checked)} />
              {t("Coordinates", "Tọa độ")}</label>
            {score?.territory && (
              <label><input type="checkbox" checked={isTerritoryVisible} onChange={event => setTerritoryVisible(event.target.checked)} />
                {t("Show territory", "Hiện đất")}</label>
            )}
            {gameState.status === "active" && (
              <label><input type="checkbox" checked={shouldConfirmPlacement} onChange={event => setShouldConfirmPlacement(event.target.checked)} />
                {t("Confirm taps", "Xác nhận khi chạm")}</label>
            )}
          </div>
          <p className="board-legend">{t("Ring · Selected point", "Vòng tròn · Điểm chọn")}
            {gameState.lastMove && <span>{t("Red dot · Last move", "Chấm đỏ · Nước vừa đi")}</span>}
          </p>
        </section>

        <aside className="game-panel" aria-label={t("Game status", "Trạng thái ván cờ")}>
          {score && <ScoreBreakdown board={gameState.board} score={score} />}
          {gameState.botEngine === "fallback" && (
            <p className="rules-note" role="status">{t("KataGo was unavailable. The backup engine played the last move.", "KataGo không khả dụng. Máy dự phòng đã thực hiện lượt vừa rồi.")}</p>
          )}
          <div className="capture-list" aria-label={t("Captured stones", "Số quân đã bắt")}>
            <CaptureRow color="black" player={playerColor === "black" ? t("You", "Bạn") : opponentName} count={gameState.captures.black} />
            <CaptureRow color="white" player={playerColor === "white" ? t("You", "Bạn") : opponentName} count={gameState.captures.white} />
          </div>

          {isFinalPass && (
            <p className="notice" role="status">
              {t(
                `${opponentName} passed. If you pass too, the game ends. Capture any dead groups before scoring.`,
                `${opponentName} vừa bỏ lượt. Nếu bạn cũng bỏ lượt, ván sẽ kết thúc. Hãy bắt hết nhóm chết trước khi tính điểm.`,
              )}
            </p>
          )}
          {gameState.status === "active" && <div className="action-buttons">
            <button
              className="button button--secondary"
              type="button"
              disabled={!canPlay}
              onClick={() => submitAction({ type: "pass" })}
            >
              {isFinalPass ? t("Pass and score", "Bỏ lượt và tính điểm") : t("Pass", "Bỏ lượt")}
            </button>
            <button
              className="button button--secondary"
              type="button"
              disabled={!canConcede}
              onClick={() => setResignMoveNumber(gameState.moveNumber)}
            >
              {t("Resign", "Đầu hàng")}
            </button>
          </div>}
          {resignMoveNumber === gameState.moveNumber && gameState.status === "active" && (
            <div className="resign-confirmation" role="group" aria-label={t("Confirm resignation", "Xác nhận đầu hàng")}>
              <p>{t("Resign and give your opponent the win?", "Bạn muốn đầu hàng và nhận thua ván này?")}</p>
              <div className="resign-confirmation-actions">
                <button
                  className="button button--danger"
                  type="button"
                  disabled={!canConcede}
                  onClick={() => {
                    setResignMoveNumber(null);
                    submitAction({ type: "resign" });
                  }}
                >
                  {t("Confirm resignation", "Xác nhận đầu hàng")}
                </button>
                <button className="text-link" type="button" onClick={() => setResignMoveNumber(null)}>
                  {t("Keep playing", "Tiếp tục ván")}
                </button>
              </div>
            </div>
          )}
          <p className="rules-note">
            {t(
              "Two consecutive passes end the game. Area scoring applies. White gets 7.5 points of komi.",
              "Hai lượt bỏ liên tiếp kết thúc ván. Đếm điểm theo diện tích; Trắng được cộng 7,5 điểm komi.",
            )}
          </p>
        </aside>
      </div>
    </main>
  );
}

export default function PlayPage() {
  const { t } = useLanguage();
  const { gameState, isRestoring } = useGameSession();

  if (isRestoring) {
    return (
      <main className="loading-page" id="main-content" role="status" aria-live="polite">
        <span className="loading-stone" aria-hidden="true" />
        <p>{t("Restoring your session…", "Đang khôi phục phiên chơi…")}</p>
      </main>
    );
  }

  return gameState ? <ActiveGamePage key={gameState.id} /> : <SetupPage />;
}
