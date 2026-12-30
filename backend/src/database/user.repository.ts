import { Injectable } from '@nestjs/common';
import { generateUuidV7 } from '../common/uuidv7.js';
import { DatabaseService } from './database.service.js';
import type { GameRecord, UserRecord, UserRole } from './database.types.js';

export interface GameHistoryRecord extends GameRecord {
  opponent_name: string | null;
  to_move: 'black' | 'white' | null;
}

@Injectable()
export class UserRepository {
  constructor(private readonly databaseService: DatabaseService) {}

  create(data: {
    id?: string;
    username: string;
    password_hash: string;
    role?: UserRole;
  }): UserRecord {
    const id = data.id || generateUuidV7();
    const role: UserRole = data.role || 'USER';
    const now = Date.now();

    this.databaseService.db
      .prepare(`
        INSERT INTO users (id, username, password_hash, role, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `)
      .run(id, data.username, data.password_hash, role, now, now);

    return {
      id,
      username: data.username,
      password_hash: data.password_hash,
      role,
      created_at: now,
      updated_at: now,
    };
  }

  findById(id: string): UserRecord | null {
    const row = this.databaseService.db
      .prepare('SELECT * FROM users WHERE id = ?')
      .get(id) as unknown as UserRecord | undefined;
    return row ?? null;
  }

  findByUsername(username: string): UserRecord | null {
    const row = this.databaseService.db
      .prepare('SELECT * FROM users WHERE username = ?')
      .get(username) as unknown as UserRecord | undefined;
    return row ?? null;
  }

  createSession(tokenHash: string, userId: string, expiresAtMs: number): void {
    const db = this.databaseService.db;
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(Date.now());
    db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
      .run(tokenHash, userId, expiresAtMs);
  }

  findSessionUserId(tokenHash: string): string | null {
    const session = this.databaseService.db
      .prepare('SELECT user_id FROM sessions WHERE token_hash = ? AND expires_at > ?')
      .get(tokenHash, Date.now());
    return typeof session?.user_id === 'string' ? session.user_id : null;
  }

  deleteSession(tokenHash: string): void {
    this.databaseService.db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
  }

  findWithGames(id: string): { user: UserRecord; games: GameHistoryRecord[] } | null {
    const user = this.findById(id);
    if (!user) {
      return null;
    }

    const games = this.databaseService.db
      .prepare(`
        SELECT games.*, opponent.username AS opponent_name,
          CASE WHEN games.status = 'ACTIVE' AND games.white_player_id IS NOT NULL AND json_valid(moves_json)
            THEN CASE WHEN json_array_length(moves_json) % 2 = 0 THEN 'black' ELSE 'white' END
          END AS to_move
        FROM games
        LEFT JOIN users AS opponent ON opponent.id =
          CASE WHEN games.black_player_id = ? THEN games.white_player_id ELSE games.black_player_id END
        WHERE (games.creator_id = ? OR games.white_player_id = ?) AND games.status != 'CANCELLED'
        ORDER BY games.updated_at DESC
      `)
      .all(id, id, id) as unknown as GameHistoryRecord[];

    return { user, games };
  }
}
