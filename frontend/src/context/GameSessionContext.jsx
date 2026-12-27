import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

const GameSessionContext = createContext(null);
const STORAGE_KEY = "go-game-session-id";
const VALID_STONES = new Set(["empty", "black", "white"]);

function canHumanMove(gameState, playerProfile) {
  if (gameState?.status !== "active") return false;
  if (gameState.opponentType !== "HUMAN") return gameState.toMove === gameState.humanColor;
  if (!playerProfile || !gameState.whitePlayerId) return false;

  const playerColor = gameState.blackPlayerId === playerProfile.id
    ? "black"
    : gameState.whitePlayerId === playerProfile.id
      ? "white"
      : null;
  return playerColor === gameState.toMove;
}

function isGameSnapshot(snapshot) {
  return Boolean(
    snapshot
      && typeof snapshot.id === "string"
      && (snapshot.size === 9 || snapshot.size === 19)
      && Array.isArray(snapshot.board)
      && snapshot.board.length === snapshot.size
      && snapshot.board.every((row) => (
        Array.isArray(row)
          && row.length === snapshot.size
          && row.every((stone) => VALID_STONES.has(stone))
      ))
      && ["black", "white"].includes(snapshot.toMove)
      && ["active", "finished"].includes(snapshot.status)
      && Number.isInteger(snapshot.captures?.black)
      && Number.isInteger(snapshot.captures?.white),
  );
}

function postJSON(payload) {
  return {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  };
}

async function requestJSON(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { Accept: "application/json", ...options.headers },
  });
  if (response.status === 204) return null;

  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new Error("Máy chủ trả về phản hồi không hợp lệ.");
  }
  if (!response.ok) {
    const error = new Error(payload?.error || "Không thể thực hiện thao tác.");
    error.status = response.status;
    throw error;
  }
  return payload;
}

async function requestGameSnapshot(url, options) {
  const snapshot = await requestJSON(url, options);
  if (!isGameSnapshot(snapshot)) {
    throw new Error("Máy chủ trả về trạng thái ván cờ không hợp lệ.");
  }
  return snapshot;
}

function isPlayerProfile(profile) {
  return typeof profile?.id === "string" && typeof profile.username === "string";
}

function readStoredGameID() {
  try {
    return window.sessionStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function storeGameID(gameID) {
  try {
    window.sessionStorage.setItem(STORAGE_KEY, gameID);
    return true;
  } catch {
    return false;
  }
}

function removeStoredGameID() {
  try {
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Keep the in-memory session usable if this browser blocks storage.
  }
}

export function GameSessionProvider({ children }) {
  const [gameState, setGameState] = useState(null);
  const [playerProfile, setPlayerProfile] = useState(null);
  const [gameHistory, setGameHistory] = useState(null);
  const [isRestoring, setIsRestoring] = useState(true);
  const [isRequestPending, setIsRequestPending] = useState(false);
  const [isComputerThinking, setIsComputerThinking] = useState(false);
  const [notice, setNotice] = useState(null);
  const [canRetryRestore, setCanRetryRestore] = useState(false);
  const [restoreAttempt, setRestoreAttempt] = useState(0);
  const requestInFlight = useRef(false);

  const returnToSetup = useCallback(() => {
    removeStoredGameID();
    setGameState(null);
    setGameHistory(null);
    setCanRetryRestore(false);
    setNotice(null);
  }, []);

  const handleAccessError = useCallback((error) => {
    if (![401, 403, 404].includes(error.status)) return false;
    returnToSetup();
    if (error.status === 401) setPlayerProfile(null);
    setNotice({
      type: "error",
      message: error.status === 401
        ? "Phiên đã hết hạn. Hãy đăng nhập lại để tiếp tục."
        : "Ván cờ không còn hoặc bạn không có quyền truy cập.",
    });
    return true;
  }, [returnToSetup]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const storedGameID = readStoredGameID();
    setIsRestoring(true);
    setCanRetryRestore(false);

    async function restoreSession() {
      try {
        const { user } = await requestJSON("/api/users/me", { signal });
        if (signal.aborted) return;
        if (user !== null && !isPlayerProfile(user)) throw new Error("Hồ sơ người chơi không hợp lệ.");
        setPlayerProfile(user);
        if (storedGameID) {
          const snapshot = await requestGameSnapshot(`/api/games/${encodeURIComponent(storedGameID)}`, { signal });
          if (!signal.aborted) setGameState(snapshot);
        }
        if (!signal.aborted) setNotice(null);
      } catch (error) {
        if (signal.aborted || handleAccessError(error)) return;
        setCanRetryRestore(true);
        setNotice({ type: "error", message: `Chưa khôi phục được phiên chơi. ${error.message}` });
      } finally {
        if (!signal.aborted) setIsRestoring(false);
      }
    }

    restoreSession();
    return () => controller.abort();
  }, [restoreAttempt, handleAccessError]);

  async function runRequest(operation) {
    if (requestInFlight.current || isRestoring) return;
    requestInFlight.current = true;
    setIsRequestPending(true);
    setNotice(null);
    try {
      await operation();
      return true;
    } catch (error) {
      if ((gameState || (playerProfile && error.status === 401)) && handleAccessError(error)) return;
      setNotice({ type: "error", message: error.message });
    } finally {
      requestInFlight.current = false;
      setIsRequestPending(false);
      setIsComputerThinking(false);
    }
  }

  function authenticatePlayer(credentials, isRegistering) {
    return runRequest(async () => {
      const url = isRegistering ? "/api/users/register" : "/api/users/login";
      const profile = await requestJSON(url, postJSON(credentials));
      if (!isPlayerProfile(profile)) throw new Error("Hồ sơ người chơi không hợp lệ.");
      returnToSetup();
      setPlayerProfile(profile);
    });
  }

  function logout() {
    return runRequest(async () => {
      await requestJSON("/api/users/logout", postJSON({}));
      returnToSetup();
      setPlayerProfile(null);
    });
  }

  function loadHistory() {
    return runRequest(async () => {
      setGameHistory(null);
      try {
        const { games } = await requestJSON(`/api/users/${encodeURIComponent(playerProfile.id)}/games`);
        if (!Array.isArray(games)) throw new Error("Lịch sử ván cờ không hợp lệ.");
        setGameHistory(games);
      } catch (error) {
        if (![401, 403, 404].includes(error.status)) throw error;
        setPlayerProfile(null);
        returnToSetup();
        setNotice({ type: "error", message: "Hãy đăng nhập lại để xem lịch sử." });
      }
    });
  }

  function openGame(url, options) {
    return runRequest(async () => {
      const nextGame = await requestGameSnapshot(url, options).catch((error) => {
        if (!options && handleAccessError(error)) return null;
        throw error;
      });
      if (!nextGame) return;
      if (playerProfile && nextGame.opponentType === "BOT" && !nextGame.creatorId) {
        setPlayerProfile(null);
        setNotice({ type: "status", message: "Phiên đã hết hạn. Bạn đang chơi với tư cách khách." });
      }
      setGameState(nextGame);
      setCanRetryRestore(false);
      setGameHistory(null);
      if (!storeGameID(nextGame.id)) {
        setNotice({
          type: "status",
          message: "Ván đang chạy. Trình duyệt không lưu được mã để khôi phục sau khi tải lại.",
        });
      }
    });
  }

  function cancelRoom() {
    return runRequest(async () => {
      await requestJSON(`/api/games/${encodeURIComponent(gameState.id)}/cancel`, postJSON({}));
      returnToSetup();
      setNotice({ type: "status", message: "Đã hủy phòng." });
    });
  }

  function submitAction(action) {
    if (!canHumanMove(gameState, playerProfile)) return;
    return runRequest(async () => {
      setIsComputerThinking(gameState.opponentType === "BOT" && action.type !== "resign");
      const gameUrl = `/api/games/${encodeURIComponent(gameState.id)}`;
      try {
        setGameState(await requestGameSnapshot(`${gameUrl}/actions`, postJSON(action)));
      } catch (actionError) {
        // A stale turn can also return 403. Refresh once to distinguish it from lost access.
        if (actionError.status !== 403 && handleAccessError(actionError)) return;
        try {
          const latestGame = await requestGameSnapshot(gameUrl);
          setGameState(latestGame);
          setNotice({
            type: "error",
            message: actionError.status === 403 || JSON.stringify(latestGame) === JSON.stringify(gameState)
              ? actionError.message
              : "Kết nối bị gián đoạn. Bàn cờ đã được đồng bộ lại với máy chủ.",
          });
        } catch (error) {
          if (handleAccessError(error)) return;
          throw new Error(`${actionError.message} Chưa thể đồng bộ lại trạng thái ván cờ. Hãy thử lại sau.`);
        }
      }
    });
  }

  useEffect(() => {
    if (isRequestPending || gameState?.status !== "active") return;
    if (gameState.opponentType === "BOT" && gameState.toMove === gameState.humanColor) return;
    const controller = new AbortController();
    const { signal } = controller;
    let timer;
    async function refreshGame() {
      try {
        const snapshot = await requestGameSnapshot(`/api/games/${encodeURIComponent(gameState.id)}`, { signal });
        if (!signal.aborted && !requestInFlight.current) setGameState(snapshot);
      } catch (error) {
        if (!signal.aborted && !requestInFlight.current && handleAccessError(error)) return;
      }
      if (!signal.aborted) timer = window.setTimeout(refreshGame, 2000);
    }
    timer = window.setTimeout(refreshGame, 2000);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [gameState?.id, gameState?.status, gameState?.opponentType, gameState?.toMove, gameState?.humanColor, isRequestPending, handleAccessError]);

  const session = {
    gameState,
    playerProfile,
    gameHistory,
    isRestoring,
    isRequestPending,
    isComputerThinking,
    isHumanTurn: canHumanMove(gameState, playerProfile),
    notice,
    canRetryRestore,
    authenticatePlayer,
    logout,
    loadHistory,
    resumeGame: (id) => openGame(`/api/games/${encodeURIComponent(id)}`),
    startGame: (settings) => openGame("/api/games", postJSON(settings)),
    joinGame: (invite) => openGame("/api/games/join", postJSON(invite)),
    cancelRoom,
    submitAction,
    returnToSetup,
    retryRestore: () => setRestoreAttempt((attempt) => attempt + 1),
  };

  return (
    <GameSessionContext.Provider value={session}>
      {children}
    </GameSessionContext.Provider>
  );
}

export function useGameSession() {
  const session = useContext(GameSessionContext);
  if (!session) {
    throw new Error("useGameSession must be used inside GameSessionProvider.");
  }
  return session;
}
