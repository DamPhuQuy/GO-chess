import { Body, Controller, Get, Headers, HttpCode, Param, Post } from '@nestjs/common';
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
  createGame(@Body() request: CreateGameDto, @Headers('cookie') cookie?: string): GameSnapshot {
    return this.gameService.createGame(request, this.usersService.getSessionUserId(cookie));
  }

  @Post('join')
  @HttpCode(200)
  joinGame(@Body() request: JoinGameDto, @Headers('cookie') cookie?: string): GameSnapshot {
    return this.gameService.joinGame(request, this.usersService.getSessionUserId(cookie));
  }

  @Get('code/:inviteCode')
  getGameByInviteCode(
    @Param('inviteCode') inviteCode: string,
    @Headers('cookie') cookie?: string,
  ): GameSnapshot {
    return this.gameService.getGameByInviteCode(inviteCode, this.usersService.getSessionUserId(cookie));
  }

  @Get(':gameId')
  getGame(@Param('gameId') gameId: string, @Headers('cookie') cookie?: string): GameSnapshot {
    return this.gameService.getGame(gameId, this.usersService.getSessionUserId(cookie));
  }

  @Post(':gameId/cancel')
  @HttpCode(204)
  cancelRoom(@Param('gameId') gameId: string, @Headers('cookie') cookie?: string): void {
    this.gameService.cancelRoom(gameId, this.usersService.getSessionUserId(cookie));
  }

  @Post(':gameId/actions')
  @HttpCode(200)
  playAction(
    @Param('gameId') gameId: string,
    @Body() submittedAction: GameActionDto,
    @Headers('cookie') cookie?: string,
  ): Promise<GameSnapshot> {
    return this.gameService.playAction(gameId, submittedAction, this.usersService.getSessionUserId(cookie));
  }
}
