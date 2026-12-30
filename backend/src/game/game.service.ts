import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { generateInviteCode } from '../common/invite-code.js';
import { hashPassword, verifyPassword } from '../common/security.js';
import { generateUuidV7 } from '../common/uuidv7.js';
import type { GameMode, GameRecord, OpponentType } from '../database/database.types.js';
import { GameRepository } from '../database/game.repository.js';
import { ComputerPlayer } from './computer-player.js';
import type { CreateGameDto } from './create-game.dto.js';
import { GameActionDto } from './game-action.dto.js';
import {
  GameRuleError,
  GoGame,
  Stone,
  type DifficultyLevel,
  type GameMove,
  type GameSnapshot,
} from './go-game.js';
import type { JoinGameDto } from './join-game.dto.js';

@Injectable()
export class GameService {
  private readonly logger = new Logger(GameService.name);
  private readonly gamesById = new Map<string, GoGame>();
  private readonly computerPlayer = new ComputerPlayer();

  constructor(private readonly gameRepository: GameRepository) {}

  createGame(dto: CreateGameDto, creatorId: string | null): GameSnapshot {
    const gameId = generateUuidV7();
    const boardSize = dto.boardSize ?? 19;
    const difficulty: DifficultyLevel = dto.difficulty ?? 'medium';
    const opponentType: OpponentType = dto.opponentType ?? 'BOT';
    const gameMode: GameMode = dto.gameMode ?? 'PUBLIC';

    if (opponentType === 'HUMAN' && !creatorId) {
      throw new UnauthorizedException('Sign in to create a room.');
    }

    let passwordGameHash: string | null = null;
    if (gameMode === 'PRIVATE') {
      if (!dto.password || dto.password.trim().length === 0) {
        throw new BadRequestException('Set a password for your private room.');
      }
      passwordGameHash = hashPassword(dto.password);
    }

    // Generate unique 6-digit numeric invite code
    let inviteCode = generateInviteCode();
    let attempts = 0;
    while (this.gameRepository.findByInviteCode(inviteCode) && attempts < 10) {
      inviteCode = generateInviteCode();
      attempts++;
    }

    const gameName = dto.name?.trim() || `Game #${inviteCode}`;

    let game: GoGame;
    try {
      game = new GoGame(gameId, boardSize, difficulty, dto.customVisits);
    } catch (error) {
      if (error instanceof GameRuleError) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }

    game.setMetadata({
      name: gameName,
      inviteCode,
      gameMode,
      opponentType,
      creatorId,
      blackPlayerId: creatorId,
      whitePlayerId: null,
    });

    const now = Date.now();
    const gameRecord: GameRecord = {
      id: gameId,
      invite_code: inviteCode,
      name: gameName,
      password_game_hash: passwordGameHash,
      game_mode: gameMode,
      board_size: game.getSize(),
      difficulty: opponentType === 'BOT' ? difficulty : null,
      custom_visits: difficulty === 'custom' ? game.getVisits() : null,
      bot_engine: null,
      status: 'ACTIVE',
      opponent_type: opponentType,
      creator_id: creatorId,
      black_player_id: creatorId,
      white_player_id: null,
      moves_json: JSON.stringify(game.getMoveHistory()),
      created_at: now,
      updated_at: now,
    };

    this.gameRepository.create(gameRecord);
    this.gamesById.set(gameId, game);

    return game.getSnapshot();
  }

  getGame(gameId: string, playerId: string | null): GameSnapshot {
    return this.findGame(gameId, playerId).getSnapshot();
  }

  getGameByInviteCode(inviteCode: string, playerId: string | null): GameSnapshot {
    const record = this.gameRepository.findByInviteCode(inviteCode);
    if (!record || record.opponent_type !== 'HUMAN') {
      throw new NotFoundException('Room not found.');
    }
    return this.getGame(record.id, playerId);
  }

  cancelRoom(gameId: string, playerId: string | null): void {
    if (!playerId) throw new UnauthorizedException('Sign in to cancel the room.');
    const record = this.gameRepository.findById(gameId);
    if (!record || record.status === 'CANCELLED') throw new NotFoundException('Room not found.');
    if (record.creator_id !== playerId) throw new ForbiddenException('Only the host can cancel this room.');
    if (!this.gameRepository.cancelWaitingRoom(gameId, playerId)) {
      throw new BadRequestException('You can only cancel a room while waiting for an opponent.');
    }
    this.gamesById.delete(gameId);
  }

  joinGame(dto: JoinGameDto, playerId: string | null): GameSnapshot {
    if (!playerId) throw new UnauthorizedException('Sign in to join a room.');
    const record = this.gameRepository.findByInviteCode(dto.inviteCode);
    if (!record || record.status !== 'ACTIVE' || record.opponent_type !== 'HUMAN') {
      throw new NotFoundException('No open room matches that invite code.');
    }
    if (!record.black_player_id || record.black_player_id === playerId || record.white_player_id) {
      throw new BadRequestException('This room is full or you are already in it.');
    }

    if (record.game_mode === 'PRIVATE') {
      if (!dto.password || !record.password_game_hash) {
        throw new BadRequestException('Enter the room password.');
      }
      if (!verifyPassword(dto.password, record.password_game_hash)) {
        throw new BadRequestException('Incorrect room password.');
      }
    }

    if (!this.gameRepository.joinGame(record.id, playerId)) {
      throw new BadRequestException('This room is full.');
    }
    this.gamesById.get(record.id)?.setMetadata({ whitePlayerId: playerId });
    return this.getGame(record.id, playerId);
  }

  async playAction(
    gameId: string,
    submittedAction: GameActionDto,
    actingPlayerId: string | null,
  ): Promise<GameSnapshot> {
    const game = this.findGame(gameId, actingPlayerId);
    const snapshot = game.getSnapshot();
    if (submittedAction.expectedMoveNumber !== snapshot.moveNumber) {
      throw new ConflictException('The board has changed. Refresh the game and try again.');
    }
    const move = this.toGameMove(submittedAction);

    if (snapshot.opponentType === 'HUMAN') {
      if (!snapshot.whitePlayerId) {
        throw new BadRequestException('Wait for your opponent to join.');
      }
      const isBlack = actingPlayerId === snapshot.blackPlayerId;
      if (move.kind !== 'resign' && isBlack !== (snapshot.toMove === 'black')) {
        throw new ForbiddenException('Wait for your turn.');
      }
      this.playMove(game, isBlack ? Stone.Black : Stone.White, move);
    } else {
      // Versus BOT: human plays Black, then bot plays White
      this.playMove(game, Stone.Black, move);
      if (game.getStatus() === 'active') {
        const reply = await this.computerPlayer.chooseMove(game);
        try {
          game.play(Stone.White, reply.move);
          game.setMetadata({ botEngine: reply.engine });
        } catch (error) {
          if (error instanceof GameRuleError) {
            throw new InternalServerErrorException('computer could not make a legal move');
          }
          throw error;
        }
      }
    }

    // Persist latest moves and status to SQLite
    const status = game.getStatus() === 'active' ? 'ACTIVE' : 'FINISHED';
    this.gameRepository.updateMovesAndStatus(
      gameId,
      JSON.stringify(game.getMoveHistory()),
      status,
      game.getMetadata()?.botEngine ?? null,
    );

    return game.getSnapshot();
  }

  private findGame(gameId: string, playerId: string | null): GoGame {
    const record = this.gameRepository.findById(gameId);
    if (!record || record.status === 'CANCELLED') {
      throw new NotFoundException('Game not found.');
    }
    if (record.opponent_type === 'HUMAN' || record.creator_id) {
      if (!playerId) throw new UnauthorizedException('Sign in to resume this game.');
      if (playerId !== record.black_player_id && playerId !== record.white_player_id) {
        throw new ForbiddenException('You are not a player in this game.');
      }
    }
    const cachedGame = this.gamesById.get(gameId);
    if (cachedGame) return cachedGame;

    const difficulty = (record.difficulty as DifficultyLevel) || 'medium';
    const game = new GoGame(record.id, record.board_size, difficulty, record.custom_visits ?? undefined);

    game.setMetadata({
      botEngine: record.bot_engine ?? undefined,
      name: record.name,
      inviteCode: record.invite_code,
      gameMode: record.game_mode,
      opponentType: record.opponent_type,
      creatorId: record.creator_id,
      blackPlayerId: record.black_player_id,
      whitePlayerId: record.white_player_id,
    });

    if (record.moves_json) {
      try {
        const history = JSON.parse(record.moves_json) as Array<{
          color: Stone;
          move: GameMove;
        }>;
        for (const entry of history) {
          game.play(entry.color, entry.move);
        }
      } catch (error) {
        this.logger.error(`Could not replay history for game ${gameId}`, error);
        throw new InternalServerErrorException('Could not restore this game.');
      }
    }

    this.gamesById.set(gameId, game);
    return game;
  }

  private playMove(game: GoGame, color: Stone, move: GameMove): void {
    try {
      game.play(color, move);
    } catch (error) {
      if (error instanceof GameRuleError) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }
  }

  private toGameMove(submittedAction: GameActionDto): GameMove {
    switch (submittedAction.type) {
      case 'move':
        if (submittedAction.x == null || submittedAction.y == null) {
          throw new BadRequestException('move action requires x and y coordinates');
        }
        return {
          kind: 'move',
          position: { x: submittedAction.x, y: submittedAction.y },
        };
      case 'pass':
        if (submittedAction.x != null || submittedAction.y != null) {
          throw new BadRequestException('pass action does not accept coordinates');
        }
        return { kind: 'pass' };
      case 'resign':
        if (submittedAction.x != null || submittedAction.y != null) {
          throw new BadRequestException('resign action does not accept coordinates');
        }
        return { kind: 'resign' };
      default:
        throw new BadRequestException('move type must be move, pass, or resign');
    }
  }
}
