import { createHash, randomBytes } from 'node:crypto';
import { ConflictException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { hashPassword, verifyPassword } from '../common/security.js';
import type { UserRecord } from '../database/database.types.js';
import { UserRepository, type GameHistoryRecord } from '../database/user.repository.js';
import { CreateUserDto } from './create-user.dto.js';

export type UserPublicProfile = Omit<UserRecord, 'password_hash'>;
export type GamePublicRecord = Omit<GameHistoryRecord, 'password_game_hash'>;

function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function readSessionHash(cookie?: string): string | null {
  const token = cookie?.match(/(?:^|;\s*)goban_session=([a-f0-9]{64})(?:;|$)/)?.[1];
  return token ? hashSessionToken(token) : null;
}

@Injectable()
export class UsersService {
  constructor(private readonly userRepository: UserRepository) {}

  registerUser(dto: CreateUserDto): UserPublicProfile {
    const existing = this.userRepository.findByUsername(dto.username);
    if (existing) {
      throw new ConflictException('That username is taken. Try another one.');
    }

    const passwordHash = hashPassword(dto.password);
    const user = this.userRepository.create({
      username: dto.username,
      password_hash: passwordHash,
    });

    const { password_hash: _omitted, ...profile } = user;
    return profile;
  }

  login(dto: CreateUserDto): UserPublicProfile {
    const user = this.userRepository.findByUsername(dto.username);
    if (!user || !verifyPassword(dto.password, user.password_hash)) {
      throw new UnauthorizedException('Incorrect username or password.');
    }
    const { password_hash: _omitted, ...profile } = user;
    return profile;
  }

  createSession(id: string, lifetimeMs: number): string {
    const token = randomBytes(32).toString('hex');
    this.userRepository.createSession(hashSessionToken(token), id, Date.now() + lifetimeMs);
    return token;
  }

  getSessionUserId(cookie?: string): string | null {
    const tokenHash = readSessionHash(cookie);
    return tokenHash ? this.userRepository.findSessionUserId(tokenHash) : null;
  }

  endSession(cookie?: string): void {
    const tokenHash = readSessionHash(cookie);
    if (tokenHash) this.userRepository.deleteSession(tokenHash);
  }

  getUser(id: string): UserPublicProfile {
    const user = this.userRepository.findById(id);
    if (!user) {
      throw new NotFoundException('user not found');
    }
    const { password_hash: _omitted, ...profile } = user;
    return profile;
  }

  getUserWithGames(id: string): { user: UserPublicProfile; games: GamePublicRecord[] } {
    const result = this.userRepository.findWithGames(id);
    if (!result) {
      throw new NotFoundException('user not found');
    }
    const { password_hash: _omitted, ...profile } = result.user;
    const sanitizedGames: GamePublicRecord[] = result.games.map(
      ({ password_game_hash: _hash, ...game }) => game,
    );
    return {
      user: profile,
      games: sanitizedGames,
    };
  }
}
