import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useLanguage } from "./LanguageContext.jsx";

const GameSessionContext = createContext(null);
const STORAGE_KEY = "go-game-session-id";
const VALID_STONES = new Set(["empty", "black", "white"]);

function getPlayerColor(gameState, playerProfile) {
  if (!gameState) return null;
  if (gameState.opponentType !== "HUMAN") return gameState.humanColor;
  if (!playerProfile) return null;
  return gameState.blackPlayerId === playerProfile.id
    ? "black"
    : gameState.whitePlayerId === playerProfile.id
      ? "white"
      : null;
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
      && Number.isInteger(snapshot.moveNumber) && snapshot.moveNumber >= 0
      && Number.isInteger(snapshot.consecutivePasses)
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
  }).catch(() => {
    throw new Error("Could not reach the server. Check your connection and try again.");
  });
  if (response.status === 204) return null;

  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new Error("The server sent an invalid response.");
  }
  if (!response.ok) {
    const error = new Error(payload?.error || "Could not complete this action. Please try again.");
    error.status = response.status;
    throw error;
  }
  return payload;
}

function gamePath(id) {
  return `/api/games/${encodeURIComponent(id)}`;
}

function gameRequest(profile, options = {}) {
  return { ...options, headers: { ...options.headers, "X-Expected-User": profile?.id ?? "guest" } };
}

async function requestGameSnapshot(url, profile, options) {
  const snapshot = await requestJSON(url, gameRequest(profile, options));
  if (!isGameSnapshot(snapshot)) {
    throw new Error("The server returned an invalid game state.");
  }
  return snapshot;
}

async function getCurrentPlayer(signal) {
  const { user } = await requestJSON("/api/users/me", { signal });
  if (user !== null && !isPlayerProfile(user)) throw new Error("Invalid player profile.");
  return user;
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
  const { t } = useLanguage();
  const [boardSize, setBoardSize] = useState(9);
  const [difficulty, setDifficulty] = useState("medium");
  const [customVisits, setCustomVisits] = useState("100");
  const [gameState, setGameState] = useState(null);
  const [pausedGuest, setPausedGuest] = useState(null);
  const [playerProfile, setPlayerProfile] = useState(null);
  const [gameHistory, setGameHistory] = useState(null);
  const [isRestoring, setIsRestoring] = useState(true);
  const [isRequestPending, setIsRequestPending] = useState(false);
  const [pendingAction, setPendingAction] = useState(null);
  const [notice, setNotice] = useState(null);
  const [restoreRetry, setRestoreRetry] = useState(null);
  const [isOutOfSync, setIsOutOfSync] = useState(false);
  const [restoreAttempt, setRestoreAttempt] = useState(0);
  const requestInFlight = useRef(false);
  const sessionChannel = useRef(null);
  const shouldRefreshAfterRequest = useRef(false);
  const interruptedGameID = useRef(null);
  const playerColor = getPlayerColor(gameState, playerProfile);
  const isSeated = Boolean(playerColor && gameState.status === "active"
    && (gameState.opponentType !== "HUMAN" || gameState.whitePlayerId));
  const isHumanTurn = isSeated && playerColor === gameState.toMove;
  const canResign = isSeated && (gameState.opponentType === "HUMAN" || isHumanTurn);

  const refreshSession = useCallback(() => {
    if (requestInFlight.current) {
      shouldRefreshAfterRequest.current = true;
      return;
    }
    setIsRestoring(true);
    setPlayerProfile(null);
    setGameHistory(null);
    setGameState(null);
    setIsOutOfSync(false);
    setRestoreAttempt(attempt => attempt + 1);
  }, []);

  useEffect(() => {
    if (!window.BroadcastChannel) return;
    const channel = new BroadcastChannel("go-session");
    sessionChannel.current = channel;
    channel.onmessage = refreshSession;
    return () => channel.close();
  }, [refreshSession]);

  useEffect(() => {
    if (isRestoring) return;
    const controller = new AbortController();
    async function checkAccount() {
      if (document.hidden) return;
      try {
        const current = await getCurrentPlayer(controller.signal);
        if (!controller.signal.aborted && current?.id !== playerProfile?.id) refreshSession();
      } catch {
        if (!controller.signal.aborted && gameState?.status === "active") setIsOutOfSync(true);
      }
    }
    window.addEventListener("focus", checkAccount);
    document.addEventListener("visibilitychange", checkAccount);
    return () => {
      controller.abort();
      window.removeEventListener("focus", checkAccount);
      document.removeEventListener("visibilitychange", checkAccount);
    };
  }, [playerProfile?.id, gameState?.status, isRestoring, refreshSession]);

  const returnToSetup = useCallback((guest = null) => {
    if (!guest) removeStoredGameID();
    interruptedGameID.current = null;
    setPausedGuest(guest);
    setGameState(null);
    setGameHistory(null);
    setRestoreRetry(null);
    setIsOutOfSync(false);
    setNotice(null);
  }, []);

  function leaveGame() {
    const { id, creatorId, status, size, moveNumber } = gameState;
    returnToSetup(!creatorId && status === "active" ? { id, size, moveNumber } : null);
  }

  const handleAccessError = useCallback((error) => {
    if (![401, 403, 404].includes(error.status)) return false;
    returnToSetup();
    if (error.status === 401) setPlayerProfile(null);
    setNotice({
      type: "error",
      message: error.status === 401
        ? "Your session expired. Sign in again to continue."
        : "This game is no longer available or you do not have access to it.",
    });
    return true;
  }, [returnToSetup]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const storedGameID = pausedGuest ? null : readStoredGameID() ?? interruptedGameID.current;
    setIsRestoring(true);
    setRestoreRetry(null);

    async function restoreSession() {
      try {
        const user = await getCurrentPlayer(signal);
        if (signal.aborted) return;
        setPlayerProfile(user);
        let color = null;
        if (storedGameID) {
          const snapshot = await requestGameSnapshot(gamePath(storedGameID), user, { signal });
          if (signal.aborted) return;
          setGameState(snapshot);
          color = getPlayerColor(snapshot, user);
          interruptedGameID.current = null;
          storeGameID(snapshot.id);
        }
        setNotice(restoreAttempt && user ? { type: "status", username: user.username, color } : null);
      } catch (error) {
        if (signal.aborted) return;
        if (handleAccessError(error)) {
          // A second tab can sign out and back in as the other player between polls.
          if (error.status === 401) interruptedGameID.current = storedGameID;
          return;
        }
        setRestoreRetry(storedGameID ? "game" : "profile");
        setNotice({ type: "error", message: error.message, isGameRestore: Boolean(storedGameID) });
      } finally {
        if (!signal.aborted) setIsRestoring(false);
      }
    }

    restoreSession();
    return () => controller.abort();
  }, [restoreAttempt, handleAccessError]);

  async function runRequest(operation, target) {
    if (requestInFlight.current || isRestoring) return;
    requestInFlight.current = true;
    setIsRequestPending(true);
    setNotice(null);
    try {
      await operation();
      return true;
    } catch (error) {
      if (error.status === 409 && gameState) {
        shouldRefreshAfterRequest.current = true;
        return;
      }
      if ((gameState || (playerProfile && error.status === 401)) && handleAccessError(error)) return;
      setNotice({ type: "error", message: error.message, target });
    } finally {
      requestInFlight.current = false;
      setIsRequestPending(false);
      setPendingAction(null);
      if (shouldRefreshAfterRequest.current) {
        shouldRefreshAfterRequest.current = false;
        refreshSession();
      }
    }
  }

  function authenticatePlayer(credentials, isRegistering) {
    return runRequest(async () => {
      const url = isRegistering ? "/api/users/register" : "/api/users/login";
      const profile = await requestJSON(url, postJSON(credentials));
      if (!isPlayerProfile(profile)) throw new Error("Invalid player profile.");
      if (restoreRetry !== "game") setRestoreRetry(null);
      setPlayerProfile(profile);
      sessionChannel.current?.postMessage("changed");
    });
  }

  function logout() {
    return runRequest(async () => {
      await requestJSON("/api/users/logout", postJSON({}));
      if (gameState?.creatorId) returnToSetup();
      setGameHistory(null);
      setPlayerProfile(null);
      sessionChannel.current?.postMessage("changed");
    });
  }

  function loadHistory() {
    return runRequest(async () => {
      setGameHistory(null);
      try {
        const { games } = await requestJSON(`/api/users/${encodeURIComponent(playerProfile.id)}/games`);
        if (!Array.isArray(games)) throw new Error("Invalid game history.");
        setGameHistory(games);
      } catch (error) {
        if (![401, 403, 404].includes(error.status)) throw error;
        setPlayerProfile(null);
        setNotice({ type: "error", message: "Sign in again to view your game history." });
      }
    });
  }

  function openGame(url, payload, target) {
    const isReplacingGuest = pausedGuest?.moveNumber > 0 && gamePath(pausedGuest.id) !== url;
    if ((restoreRetry === "game" || isReplacingGuest) && !window.confirm(t(
      "Opening another game will replace the saved game in this tab. You may lose access to the previous game. Continue?",
      "Mở ván khác sẽ thay ván đã lưu trong thẻ này. Bạn có thể mất quyền truy cập ván trước. Tiếp tục?",
    ))) return;
    return runRequest(async () => {
      const options = payload && postJSON(payload);
      const nextGame = await requestGameSnapshot(url, playerProfile, options).catch(async (error) => {
        if (!options && !isReplacingGuest && handleAccessError(error)) return null;
        if (error.status === 409) {
          setGameHistory(null);
          setPlayerProfile(null);
          const user = await getCurrentPlayer();
          setPlayerProfile(user);
          if (!user) throw new Error("Your session expired. Sign in again or play the computer as a guest.");
          setNotice({ type: "error", username: user.username, target });
          return null;
        }
        throw error;
      });
      if (!nextGame) return;
      interruptedGameID.current = null;
      setPausedGuest(null);
      setGameState(nextGame);
      setRestoreRetry(null);
      setGameHistory(null);
      if (!storeGameID(nextGame.id)) {
        setNotice({
          type: "status",
          message: "Your game has started, but the browser could not save the game ID. You may lose access if you reload.",
        });
      }
    }, target);
  }

  function cancelRoom() {
    return runRequest(async () => {
      await requestJSON(`${gamePath(gameState.id)}/cancel`, gameRequest(playerProfile, postJSON({})));
      returnToSetup();
      setNotice({ type: "status", message: "Room canceled." });
    });
  }

  function submitAction(action) {
    if (isOutOfSync || !(action.type === "resign" ? canResign : isHumanTurn)) return;
    return runRequest(async () => {
      setPendingAction(action);
      const gameUrl = gamePath(gameState.id);
      try {
        const payload = { ...action, expectedMoveNumber: gameState.moveNumber };
        setGameState(await requestGameSnapshot(`${gameUrl}/actions`, playerProfile, postJSON(payload)));
      } catch (actionError) {
        // A stale turn can also return 403. Refresh once to distinguish it from lost access.
        if (actionError.status !== 403 && handleAccessError(actionError)) return;
        try {
          const latestGame = await requestGameSnapshot(gameUrl, playerProfile);
          setGameState(latestGame);
          let message = actionError.message;
          if (actionError.status === 409) {
            message = "The board has changed. Check the latest move and try again.";
          } else if (!actionError.status && latestGame.moveNumber !== gameState.moveNumber) {
            message = "The connection was interrupted. The board is back in sync.";
          }
          setNotice({ type: "error", message });
        } catch (error) {
          if (error.status === 409) return refreshSession();
          if (handleAccessError(error)) return;
          setIsOutOfSync(true);
        }
      }
    });
  }

  useEffect(() => {
    if (gameState?.status !== "active") return;
    const isBotGame = gameState.opponentType === "BOT";
    const shouldCheckSubmission = isBotGame && (pendingAction?.type === "move" || pendingAction?.type === "pass");
    if (!shouldCheckSubmission && (isRequestPending || (!isOutOfSync && isBotGame && gameState.toMove === gameState.humanColor))) return;
    const controller = new AbortController();
    const { signal } = controller;
    let timer;
    async function refreshGame() {
      try {
        const snapshot = await requestGameSnapshot(gamePath(gameState.id), playerProfile, { signal });
        // The action response waits for KataGo. Check once for an accepted turn during a long search.
        if (shouldCheckSubmission) {
          if (!signal.aborted && requestInFlight.current && snapshot.status === "active"
            && snapshot.toMove === "white" && snapshot.moveNumber === gameState.moveNumber + 1) {
            setGameState(snapshot);
            setPendingAction(null);
          }
          return;
        }
        if (signal.aborted || requestInFlight.current) return;
        if (snapshot.moveNumber !== gameState.moveNumber || snapshot.status !== gameState.status) setNotice(null);
        setGameState(snapshot);
        setIsOutOfSync(false);
      } catch (error) {
        if (signal.aborted || requestInFlight.current || handleAccessError(error)) return;
        if (error.status === 409) return refreshSession();
        setIsOutOfSync(true);
      }
      if (!signal.aborted) timer = window.setTimeout(refreshGame, 2000);
    }
    timer = window.setTimeout(refreshGame, shouldCheckSubmission ? 850 : 2000);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [gameState?.id, gameState?.status, gameState?.moveNumber, gameState?.opponentType, gameState?.toMove,
    gameState?.humanColor, playerProfile, pendingAction, isRequestPending, isOutOfSync, handleAccessError, refreshSession]);

  const session = {
    boardSize, setBoardSize,
    difficulty, setDifficulty,
    customVisits, setCustomVisits,
    gameState,
    pausedGuest,
    playerProfile,
    gameHistory,
    isRestoring,
    isRequestPending,
    pendingAction,
    isHumanTurn,
    playerColor,
    canResign,
    isOutOfSync,
    notice,
    restoreRetry,
    authenticatePlayer,
    logout,
    loadHistory,
    resumeGame: (id) => openGame(gamePath(id)),
    startGame: (settings) => openGame("/api/games", settings, "start"),
    joinGame: (invite) => openGame("/api/games/join", invite, "join"),
    cancelRoom,
    submitAction,
    leaveGame,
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
