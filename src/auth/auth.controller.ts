import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { Request, Response } from 'express';

import { AuthService } from './auth.service';
import type { AuthTokens, SessionMetadata } from './auth.service';
import { PasswordResetService } from './password-reset.service';
import { RegisterInput } from './dto/register.input';
import { LoginInput } from './dto/login.input';
import { ChangePasswordInput } from './dto/change-password.input';
import { ForgotPasswordInput } from './dto/forgot-password.input';
import { ResetPasswordInput } from './dto/reset-password.input';
import { AuthResponse } from './models/auth-response.model';
import { AccessTokenResponse } from './models/access-token.model';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { CurrentUserRest } from './decorators/current-user-rest.decorator';
import type { ValidatedUser } from './strategies/jwt.strategy';
import {
  readRefreshCookie,
  setRefreshCookie,
  clearRefreshCookie,
} from './auth.cookies';
import { UserSession } from '../users/entities/user-session.entity';
import { SuccessResponse } from '../utils/models/success';

/**
 * Espejo REST de la API de autenticación. Existe para clientes que no usan
 * GraphQL (apps móviles, integraciones). La lógica vive en AuthService.
 */
@ApiTags('Autenticación')
@Controller('auth')
@UseGuards(ThrottlerGuard)
@Throttle({ auth: {} })
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly passwordResetService: PasswordResetService,
  ) {}

  @Post('register')
  @ApiOperation({ summary: 'Registra un usuario y abre sesión' })
  async register(
    @Body() input: RegisterInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    const tokens = await this.authService.register(input, this.metadata(req));
    return this.respond(res, tokens);
  }

  @Post('sign-in')
  @ApiOperation({ summary: 'Inicia sesión en una tienda (dueño o vendedor)' })
  async signIn(
    @Body() input: LoginInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    const tokens = await this.authService.signIn(input, this.metadata(req));
    return this.respond(res, tokens);
  }

  @Post('sign-in-console')
  @ApiOperation({ summary: 'Inicia sesión en el console (personal de Nicore)' })
  async signInConsole(
    @Body() input: LoginInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    const tokens = await this.authService.signInConsole(
      input,
      this.metadata(req),
    );
    return this.respond(res, tokens);
  }

  @Post('refresh')
  @ApiOperation({ summary: 'Rota el access token usando la cookie de refresh' })
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AccessTokenResponse> {
    const tokens = await this.authService.refresh(
      readRefreshCookie(req),
      this.metadata(req),
    );
    setRefreshCookie(
      res,
      tokens.refreshToken,
      this.authService.refreshCookieMaxAge,
    );
    return { accessToken: tokens.accessToken, expiresIn: tokens.expiresIn };
  }

  @Post('logout')
  @ApiOperation({ summary: 'Cierra la sesión actual' })
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SuccessResponse> {
    const result = await this.authService.logout(readRefreshCookie(req));
    clearRefreshCookie(res);
    return result;
  }

  @Post('logout-all')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Cierra la sesión en todos los dispositivos' })
  async logoutAll(
    @CurrentUserRest() user: ValidatedUser,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SuccessResponse> {
    const result = await this.authService.logoutAll(user.uuid);
    clearRefreshCookie(res);
    return result;
  }

  @Post('forgot-password')
  @Throttle({ strict: {} })
  @ApiOperation({
    summary: 'Envía el enlace de restablecimiento al correo de la cuenta',
    description:
      'Responde lo mismo exista o no la cuenta, para que no se pueda usar como comprobador de correos.',
  })
  forgotPassword(
    @Body() input: ForgotPasswordInput,
    @Req() req: Request,
  ): Promise<SuccessResponse> {
    return this.passwordResetService.requestReset(input.email, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Post('reset-password')
  @Throttle({ strict: {} })
  @ApiOperation({
    summary: 'Canjea el token del correo por una contraseña nueva',
  })
  resetPassword(
    @Body() input: ResetPasswordInput,
    @Req() req: Request,
  ): Promise<SuccessResponse> {
    return this.passwordResetService.reset(input.token, input.newPassword, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Get('reset-password/valid')
  @Throttle({ strict: {} })
  @ApiOperation({
    summary: 'Dice si un token de restablecimiento sigue sirviendo',
  })
  passwordResetTokenValid(@Query('token') token: string): Promise<boolean> {
    return this.passwordResetService.isValid(token ?? '');
  }

  @Post('change-password')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Cambia la contraseña y revoca las sesiones abiertas',
  })
  changePassword(
    @CurrentUserRest() user: ValidatedUser,
    @Body() input: ChangePasswordInput,
  ): Promise<SuccessResponse> {
    return this.authService.changePassword(user.uuid, input);
  }

  @Get('sessions')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Lista las sesiones activas del usuario' })
  sessions(@CurrentUserRest() user: ValidatedUser): Promise<UserSession[]> {
    return this.authService.findActiveSessions(user.uuid);
  }

  // ─── Helpers ────────────────────────────────────────────────────────────────

  private respond(res: Response, tokens: AuthTokens): AuthResponse {
    setRefreshCookie(
      res,
      tokens.refreshToken,
      this.authService.refreshCookieMaxAge,
    );
    return {
      accessToken: tokens.accessToken,
      expiresIn: tokens.expiresIn,
      user: tokens.user,
    };
  }

  private metadata(req: Request): SessionMetadata {
    return {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    };
  }
}
