import {
  GoGame,
  Stone,
  gtpCoordToPosition,
  positionToGtpCoord,
  type DifficultyLevel,
  type GameMove,
  type MovePreview,
  type Position,
} from './go-game.js';

const computerPassThreshold = 10;
const defaultKataGoTimeoutMs = 12000;
// Stagger time limits too, so slow CPUs don't give every level the same search.
const searchSeconds: Record<DifficultyLevel, number> = {
  beginner: 2, easy: 2, medium: 3, hard: 5, master: 9, custom: 10,
};

export class ComputerPlayer {
  private readonly katagoServerUrl: string;

  constructor(customKataGoUrl?: string) {
    this.katagoServerUrl =
      customKataGoUrl || process.env.KATAGO_API_URL || 'http://127.0.0.1:2718';
  }

  async chooseMove(game: GoGame): Promise<{ move: GameMove; engine: 'katago' | 'fallback' }> {
    try {
      const move = await this.queryKataGoEngine(game, Stone.White);
      return { move, engine: 'katago' };
    } catch (engineError) {
      let reason = 'Unknown error';
      if (engineError instanceof Error) {
        reason = engineError.constructor === Error ? engineError.message : engineError.name;
      }
      console.warn(`[ComputerPlayer] KataGo request failed (${reason}). Using local fallback.`);
      return { move: this.chooseFallbackMove(game, Stone.White), engine: 'fallback' };
    }
  }

  private async queryKataGoEngine(game: GoGame, color: Stone): Promise<GameMove> {
    const formattedMoves = game.getFormattedMoveHistory();
    const boardSize = game.getSize();
    const visits = game.getVisits();
    const difficulty = game.getDifficulty();
    const isBeginner = difficulty === 'beginner';

    const requestBody = {
      moves: formattedMoves,
      boardXSize: boardSize,
      boardYSize: boardSize,
      rules: 'chinese',
      komi: 7.5,
      maxVisits: visits,
      ...(isBeginner && { includePolicy: true }),
    };

    const signal = AbortSignal.timeout(defaultKataGoTimeoutMs);
    const analyze = (shouldUseHumanModel: boolean) => fetch(`${this.katagoServerUrl}/api/v1/analysis`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        ...requestBody,
        overrideSettings: {
          maxTime: searchSeconds[difficulty],
          ...(shouldUseHumanModel && { humanSLProfile: 'rank_20k', ignorePreRootHistory: false }),
        },
      }),
      signal,
    });

    let httpResponse = await analyze(isBeginner);
    // Older servers reject humanSLProfile if only the main network is loaded.
    if (isBeginner && httpResponse.status === 400) {
      await httpResponse.body?.cancel();
      httpResponse = await analyze(false);
    }
    if (!httpResponse.ok) {
      await httpResponse.body?.cancel();
      throw new Error(`server responded with HTTP ${httpResponse.status}`);
    }

    const analysis = (await httpResponse.json()) as {
      moveInfos?: unknown;
      humanPolicy?: unknown;
      policy?: unknown;
    };
    const candidates = analysis?.moveInfos;
    if (!Array.isArray(candidates) || candidates.length === 0) {
      throw new Error('KataGo returned no candidates');
    }

    for (const [index, candidate] of candidates.entries()) {
      if (typeof candidate?.moveCoord !== 'string') continue;
      const coordinate = candidate.moveCoord.trim().toUpperCase();
      if (coordinate === 'PASS' || coordinate === 'RESIGN') {
        if (isBeginner && (index !== 0 || (candidate.order ?? 0) !== 0)) continue;
        return { kind: coordinate === 'PASS' ? 'pass' : 'resign' };
      }

      const position = gtpCoordToPosition(coordinate, boardSize);
      if (!position || positionToGtpCoord(position, boardSize) !== coordinate) continue;
      if (!this.isLegalMove(game, color, position)) continue;
      if (isBeginner) {
        const sampled = this.sampleBeginnerMove(game, color, analysis.humanPolicy ?? analysis.policy);
        if (sampled) return sampled;
      }
      return { kind: 'move', position };
    }
    throw new Error('KataGo returned no legal move');
  }

  private sampleBeginnerMove(game: GoGame, color: Stone, policy: unknown): GameMove | undefined {
    const size = game.getSize();
    if (!Array.isArray(policy) || policy.length !== size * size + 1) return;

    // Policy is row-major from the top left. Only the main search may decide to pass.
    const choices: { position: Position; cumulative: number }[] = [];
    let total = 0;
    for (let index = 0; index < size * size; index += 1) {
      const weight = policy[index];
      if (!Number.isFinite(weight) || weight <= 0 || weight > 1) continue;
      const position = { x: index % size, y: Math.floor(index / size) };
      if (!this.isLegalMove(game, color, position)) continue;
      total += weight;
      choices.push({ position, cumulative: total });
    }
    const draw = Math.random() * total;
    const chosen = choices.find(choice => draw < choice.cumulative);
    if (chosen) return { kind: 'move', position: chosen.position };
  }

  private isLegalMove(game: GoGame, color: Stone, position: Position): boolean {
    try {
      game.previewMove(color, position);
      return true;
    } catch {
      return false;
    }
  }

  private chooseFallbackMove(game: GoGame, color: Stone): GameMove {
    let bestMove: GameMove = { kind: 'pass' };
    let bestScore = Number.NEGATIVE_INFINITY;
    let legalMoveCount = 0;

    for (let y = 0; y < game.getSize(); y += 1) {
      for (let x = 0; x < game.getSize(); x += 1) {
        const position = { x, y };
        let preview: MovePreview;
        try {
          preview = game.previewMove(color, position);
        } catch {
          continue;
        }
        legalMoveCount += 1;

        const moveScore = this.evaluateMove(game, color, position, preview);
        if (moveScore > bestScore) {
          bestScore = moveScore;
          bestMove = { kind: 'move', position };
        }
      }
    }

    if (
      legalMoveCount === 0 ||
      (game.getConsecutivePasses() > 0 && bestScore < computerPassThreshold)
    ) {
      return { kind: 'pass' };
    }
    return bestMove;
  }

  private evaluateMove(
    game: GoGame,
    color: Stone,
    position: Position,
    preview: MovePreview,
  ): number {
    let moveScore = preview.capturedStones * 100;
    if (preview.ownLiberties === 1) {
      moveScore -= 80;
    } else {
      moveScore += Math.min(preview.ownLiberties, 4) * 4;
    }

    let emptyNeighbors = 0;
    let friendlyNeighbors = 0;
    for (const neighbor of game.adjacentPositions(position)) {
      const neighborStone = game.getStoneAt(neighbor);
      if (neighborStone === Stone.Empty) {
        emptyNeighbors += 1;
      } else if (neighborStone === color) {
        friendlyNeighbors += 1;
      }
    }
    moveScore += emptyNeighbors * 2;
    moveScore += friendlyNeighbors * 1.5;
    moveScore += this.countFriendlyAtariGroups(game, color, position) * 24;
    moveScore += this.countEnemyGroupsPutInAtari(game, color, position, preview.board) * 14;
    moveScore += this.evaluateBoardPosition(game, position);
    return moveScore;
  }

  private countFriendlyAtariGroups(game: GoGame, color: Stone, position: Position): number {
    const seenGroups = new Set<string>();
    let atariGroups = 0;
    for (const neighbor of game.adjacentPositions(position)) {
      if (game.getStoneAt(neighbor) !== color) {
        continue;
      }

      const group = game.collectGroupAt(neighbor);
      if (group.liberties !== 1) {
        continue;
      }

      const groupKey = this.positionKey(group.stones[0]);
      if (seenGroups.has(groupKey)) {
        continue;
      }
      seenGroups.add(groupKey);
      atariGroups += 1;
    }
    return atariGroups;
  }

  private countEnemyGroupsPutInAtari(
    game: GoGame,
    color: Stone,
    position: Position,
    candidateBoard: Stone[][],
  ): number {
    const opponent = this.opposite(color);
    const seenGroups = new Set<string>();
    let atariGroups = 0;
    for (const neighbor of game.adjacentPositions(position)) {
      if (candidateBoard[neighbor.y][neighbor.x] !== opponent) {
        continue;
      }

      const group = game.collectGroup(candidateBoard, neighbor);
      if (group.liberties !== 1) {
        continue;
      }

      const groupKey = this.positionKey(group.stones[0]);
      if (seenGroups.has(groupKey)) {
        continue;
      }
      seenGroups.add(groupKey);
      atariGroups += 1;
    }
    return atariGroups;
  }

  private evaluateBoardPosition(game: GoGame, position: Position): number {
    const boardSize = game.getSize();
    const targetLine = Math.max(2, Math.floor(boardSize / 5));
    const edgeDistance = Math.min(
      position.x,
      position.y,
      boardSize - 1 - position.x,
      boardSize - 1 - position.y,
    );
    let score = Math.max(0, 6 - Math.abs(edgeDistance - targetLine)) * 1.2;

    let stoneCount = 0;
    let nearestStoneDistance = boardSize * 2;
    for (let y = 0; y < boardSize; y += 1) {
      for (let x = 0; x < boardSize; x += 1) {
        if (game.getStoneAt({ x, y }) === Stone.Empty) {
          continue;
        }
        stoneCount += 1;
        nearestStoneDistance = Math.min(
          nearestStoneDistance,
          Math.abs(x - position.x) + Math.abs(y - position.y),
        );
      }
    }

    if (stoneCount === 0) {
      if (this.isStarPoint(boardSize, position, targetLine)) {
        score += 14;
      }
      return score;
    }

    const preferredSpacing = Math.max(3, Math.floor(boardSize / 4));
    score += Math.max(0, 7 - Math.abs(nearestStoneDistance - preferredSpacing)) * 0.8;
    if (edgeDistance <= 1) {
      score -= 4;
    }
    return score;
  }

  private isStarPoint(boardSize: number, position: Position, targetLine: number): boolean {
    return (
      (position.x === targetLine || position.x === boardSize - 1 - targetLine) &&
      (position.y === targetLine || position.y === boardSize - 1 - targetLine)
    );
  }

  private positionKey(position: Position): string {
    return `${position.x},${position.y}`;
  }

  private opposite(color: Stone): Stone {
    return color === Stone.Black ? Stone.White : Stone.Black;
  }
}
