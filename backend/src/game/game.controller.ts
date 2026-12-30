import { Body, ConflictException, Controller, Get, Headers, HttpCode, Param, Post } from '@nestjs/common';
import { UsersService } from '../users/users.service.js';
import { CreateGameDto } from './create-game.dto.js';
import { GameActionDto } from './game-action.dto.js';
import { GameService } from './game.service.js';
import type { GameSnapshot } from './go-game.js';
import { JoinGameDto } from './join-game.dto.js';

@Controller('api/games')
export class GameController {
  constructor(
    private readonly gameService: GameService,
    private readonly usersService: UsersService,
  ) {}

  @Post()
  createGame(
    @Body() request: CreateGameDto,
    @Headers('cookie') cookie?: string,
    @Headers('x-expected-user') expectedUser?: string,
  ): GameSnapshot {
    return this.gameService.createGame(request, this.getVerifiedSessionUserId(cookie, expectedUser));
  }

  @Post('join')
  @HttpCode(200)
  joinGame(
    @Body() request: JoinGameDto,
    @Headers('cookie') cookie?: string,
    @Headers('x-expected-user') expectedUser?: string,
  ): GameSnapshot {
    return this.gameService.joinGame(request, this.getVerifiedSessionUserId(cookie, expectedUser));
  }

  @Get('code/:inviteCode')
  getGameByInviteCode(
    @Param('inviteCode') inviteCode: string,
    @Headers('cookie') cookie?: string,
    @Headers('x-expected-user') expectedUser?: string,
  ): GameSnapshot {
    return this.gameService.getGameByInviteCode(inviteCode, this.getVerifiedSessionUserId(cookie, expectedUser));
  }

  @Get(':gameId')
  getGame(
    @Param('gameId') gameId: string,
    @Headers('cookie') cookie?: string,
    @Headers('x-expected-user') expectedUser?: string,
  ): GameSnapshot {
    return this.gameService.getGame(gameId, this.getVerifiedSessionUserId(cookie, expectedUser));
  }

  @Post(':gameId/cancel')
  @HttpCode(204)
  cancelRoom(
    @Param('gameId') gameId: string,
    @Headers('cookie') cookie?: string,
    @Headers('x-expected-user') expectedUser?: string,
  ): void {
    this.gameService.cancelRoom(gameId, this.getVerifiedSessionUserId(cookie, expectedUser));
  }

  @Post(':gameId/actions')
  @HttpCode(200)
  playAction(
    @Param('gameId') gameId: string,
    @Body() submittedAction: GameActionDto,
    @Headers('cookie') cookie?: string,
    @Headers('x-expected-user') expectedUser?: string,
  ): Promise<GameSnapshot> {
    return this.gameService.playAction(gameId, submittedAction, this.getVerifiedSessionUserId(cookie, expectedUser));
  }

  private getVerifiedSessionUserId(cookie?: string, expectedUser?: string): string | null {
    const userId = this.usersService.getSessionUserId(cookie);
    if (expectedUser !== undefined && expectedUser !== (userId ?? 'guest')) {
      throw new ConflictException('Your session has changed. Check your account and try again.');
    }
    return userId;
  }
}
