import { Injectable } from '@nestjs/common';
import { DatabaseService } from './database.service.js';
import type { GameRecord, GameStatus } from './database.types.js';

@Injectable()
export class GameRepository {
  constructor(private readonly databaseService: DatabaseService) {}

  create(game: GameRecord): void {
    this.databaseService.db
      .prepare(`
        INSERT INTO games (
          id, invite_code, name, password_game_hash, game_mode,
          board_size, difficulty, custom_visits, status, opponent_type,
          creator_id, black_player_id, white_player_id,
          moves_json, created_at, updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        game.id,
        game.invite_code,
        game.name,
        game.password_game_hash,
        game.game_mode,
        game.board_size,
        game.difficulty,
        game.custom_visits,
        game.status,
        game.opponent_type,
        game.creator_id,
        game.black_player_id,
        game.white_player_id,
        game.moves_json,
        game.created_at,
        game.updated_at,
      );
  }

  findById(id: string): GameRecord | null {
    const row = this.databaseService.db
      .prepare('SELECT * FROM games WHERE id = ?')
      .get(id) as unknown as GameRecord | undefined;
    return row ?? null;
  }

  findByInviteCode(inviteCode: string): GameRecord | null {
    const row = this.databaseService.db
      .prepare('SELECT * FROM games WHERE invite_code = ?')
      .get(inviteCode) as unknown as GameRecord | undefined;
    return row ?? null;
  }

  findByCreatorId(creatorId: string): GameRecord[] {
    return this.databaseService.db
      .prepare('SELECT * FROM games WHERE creator_id = ? ORDER BY created_at DESC')
      .all(creatorId) as unknown as GameRecord[];
  }

  updateMovesAndStatus(id: string, movesJson: string, status: GameStatus, botEngine: GameRecord['bot_engine']): void {
    const now = Date.now();
    this.databaseService.db
      .prepare(`
        UPDATE games
        SET moves_json = ?, status = ?, bot_engine = ?, updated_at = ?
        WHERE id = ?
      `)
      .run(movesJson, status, botEngine, now, id);
  }

  joinGame(id: string, whitePlayerId: string): boolean {
    return this.databaseService.db.prepare(`
      UPDATE games SET white_player_id = ?, updated_at = ?
      WHERE id = ? AND status = 'ACTIVE' AND white_player_id IS NULL
    `).run(whitePlayerId, Date.now(), id).changes === 1;
  }

  cancelWaitingRoom(id: string, creatorId: string): boolean {
    return this.databaseService.db.prepare(`
      UPDATE games SET status = 'CANCELLED', updated_at = ?
      WHERE id = ? AND creator_id = ? AND opponent_type = 'HUMAN'
        AND status = 'ACTIVE' AND white_player_id IS NULL
    `).run(Date.now(), id, creatorId).changes === 1;
  }

  listPublicActive(): GameRecord[] {
    return this.databaseService.db
      .prepare(`
        SELECT * FROM games
        WHERE game_mode = 'PUBLIC' AND status = 'ACTIVE'
        ORDER BY created_at DESC
        LIMIT 50
      `)
      .all() as unknown as GameRecord[];
  }
}
