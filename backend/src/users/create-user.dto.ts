import { IsNotEmpty, IsString, Length, Matches } from 'class-validator';

export class CreateUserDto {
  @IsString()
  @IsNotEmpty()
  @Length(3, 32)
  @Matches(/^[a-zA-Z0-9_-]+$/, {
    message: 'username may only contain letters, numbers, underscores, and dashes',
  })
  username!: string;

  @IsString()
  @IsNotEmpty()
  @Length(6, 128)
  password!: string;
}
