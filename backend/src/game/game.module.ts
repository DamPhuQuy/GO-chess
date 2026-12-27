import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module.js';
import { GameController } from './game.controller.js';
import { GameService } from './game.service.js';

@Module({
  imports: [UsersModule],
  controllers: [GameController],
  providers: [GameService],
})
export class GameModule {}
