import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule } from '@nestjs/config';
import type { ConfigType } from '@nestjs/config';
import type { StringValue } from 'ms';

import config from '../config';
import { User } from '../users/entities/user.entity';
import { UserSession } from '../users/entities/user-session.entity';
import { AuthService } from './auth.service';
import { AuthResolver } from './auth.resolver';
import { AuthController } from './auth.controller';
import { JwtStrategy } from './strategies/jwt.strategy';
import { SuspensionService } from './suspension.service';
import { UsersModule } from '../users/users.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([User, UserSession]),
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [config.KEY],
      useFactory: (configService: ConfigType<typeof config>) => ({
        secret: configService.jwt.secret,
        signOptions: {
          expiresIn: configService.jwt.accessExpiration as StringValue,
        },
      }),
    }),
    // UsersService es necesario para que JwtStrategy revalide al usuario.
    UsersModule,
  ],
  controllers: [AuthController],
  providers: [AuthService, AuthResolver, JwtStrategy, SuspensionService],
  exports: [AuthService, SuspensionService, JwtModule, PassportModule],
})
export class AuthModule {}
