import {
  Body, Controller, ForbiddenException, Get, Headers, HttpCode, Param, Post, Res,
  UnauthorizedException,
} from '@nestjs/common';
import type { Response } from 'express';
import { CreateUserDto } from './create-user.dto.js';
import { UsersService, type UserPublicProfile } from './users.service.js';

const sessionLifetimeMs = 7 * 24 * 60 * 60 * 1000;

@Controller('api/users')
export class UsersController {
  private readonly sessionCookie = {
    httpOnly: true,
    sameSite: 'strict' as const,
    path: '/api',
    secure: process.env.NODE_ENV === 'production',
  };

  constructor(private readonly usersService: UsersService) {}

  @Post('register')
  register(
    @Body() request: CreateUserDto,
    @Res({ passthrough: true }) response: Response,
  ): UserPublicProfile {
    const user = this.usersService.registerUser(request);
    this.startSession(user.id, response);
    return user;
  }

  @Post('login')
  @HttpCode(200)
  login(
    @Body() request: CreateUserDto,
    @Res({ passthrough: true }) response: Response,
  ): UserPublicProfile {
    const user = this.usersService.login(request);
    this.startSession(user.id, response);
    return user;
  }

  @Post('logout')
  @HttpCode(204)
  logout(@Res({ passthrough: true }) response: Response): void {
    this.usersService.endSession(response.req.headers.cookie);
    response.clearCookie('goban_session', this.sessionCookie);
  }

  @Get('me')
  getSession(@Headers('cookie') cookie?: string) {
    const id = this.usersService.getSessionUserId(cookie);
    return { user: id ? this.usersService.getUser(id) : null };
  }

  @Get(':id')
  getUser(@Param('id') id: string, @Headers('cookie') cookie?: string): UserPublicProfile {
    this.requireOwner(id, cookie);
    return this.usersService.getUser(id);
  }

  @Get(':id/games')
  getUserGames(@Param('id') id: string, @Headers('cookie') cookie?: string) {
    this.requireOwner(id, cookie);
    return this.usersService.getUserWithGames(id);
  }

  private startSession(id: string, response: Response): void {
    this.usersService.endSession(response.req.headers.cookie);
    const token = this.usersService.createSession(id, sessionLifetimeMs);
    response.cookie('goban_session', token, { ...this.sessionCookie, maxAge: sessionLifetimeMs });
  }

  private requireOwner(id: string, cookie?: string): void {
    const userId = this.usersService.getSessionUserId(cookie);
    if (!userId) throw new UnauthorizedException('Sign in to continue.');
    if (id !== userId) throw new ForbiddenException('You do not have access to this profile.');
  }
}
