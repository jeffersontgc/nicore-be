import { Resolver, Mutation, Query, Args, Context } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';

import { AuthService } from './auth.service';
import type { AuthTokens, SessionMetadata } from './auth.service';
import { PasswordResetService } from './password-reset.service';
import { RegisterInput } from './dto/register.input';
import { LoginInput } from './dto/login.input';
import { ChangePasswordInput } from './dto/change-password.input';
import { ForgotPasswordInput } from './dto/forgot-password.input';
import { ResetPasswordInput } from './dto/reset-password.input';
import { GqlThrottlerGuard } from './guards/gql-throttler.guard';
import { ReqInfo } from '../audit/decorators/request-info.decorator';
import type { RequestInfo } from '../audit/decorators/request-info.decorator';
import { AuthResponse } from './models/auth-response.model';
import { AccessTokenResponse } from './models/access-token.model';
import { GqlAuthGuard } from './guards/gql-auth.guard';
import { SuspensionService } from './suspension.service';
import { SuspensionDetailModel } from './models/suspension.model';
import { AllowSuspended } from './decorators/allow-suspended.decorator';
import { CurrentUser } from './decorators/current-user.decorator';
import type { ValidatedUser } from './strategies/jwt.strategy';
import {
  readRefreshCookie,
  setRefreshCookie,
  clearRefreshCookie,
} from './auth.cookies';
import { UserSession } from '../users/entities/user-session.entity';
import { SuccessResponse } from '../utils/models/success';

/** Contexto GraphQL con acceso a la petición y respuesta HTTP. */
interface GqlContext {
  req: Request;
  res: Response;
}

@Resolver()
export class AuthResolver {
  constructor(
    private readonly authService: AuthService,
    private readonly suspensionService: SuspensionService,
    private readonly passwordResetService: PasswordResetService,
  ) {}

  // ─── Registro e inicio de sesión ────────────────────────────────────────────

  @Mutation(() => AuthResponse)
  async register(
    @Args('input') input: RegisterInput,
    @Context() ctx: GqlContext,
  ): Promise<AuthResponse> {
    const tokens = await this.authService.register(
      input,
      this.metadata(ctx.req),
    );
    return this.respond(ctx.res, tokens);
  }

  /**
   * Inicio de sesión de una tienda: dueño o vendedor.
   * El personal de plataforma entra por `signInConsole`.
   */
  @Mutation(() => AuthResponse)
  async signIn(
    @Args('input') input: LoginInput,
    @Context() ctx: GqlContext,
  ): Promise<AuthResponse> {
    const tokens = await this.authService.signIn(input, this.metadata(ctx.req));
    return this.respond(ctx.res, tokens);
  }

  /**
   * Inicio de sesión del console. Exige una membresía de alcance `SYSTEM`.
   *
   * Es una mutación aparte y no una bandera de `signIn` porque son dos puertas
   * distintas: cada app pide la suya y un fallo de alcance se ve al iniciar
   * sesión, no doce consultas después.
   */
  @Mutation(() => AuthResponse)
  async signInConsole(
    @Args('input') input: LoginInput,
    @Context() ctx: GqlContext,
  ): Promise<AuthResponse> {
    const tokens = await this.authService.signInConsole(
      input,
      this.metadata(ctx.req),
    );
    return this.respond(ctx.res, tokens);
  }

  // ─── Ciclo de vida de los tokens ────────────────────────────────────────────

  /** Rota el par de tokens leyendo el refresh de la cookie httpOnly. */
  @Mutation(() => AccessTokenResponse)
  async refreshToken(@Context() ctx: GqlContext): Promise<AccessTokenResponse> {
    const current = readRefreshCookie(ctx.req);
    const tokens = await this.authService.refresh(
      current,
      this.metadata(ctx.req),
    );
    setRefreshCookie(
      ctx.res,
      tokens.refreshToken,
      this.authService.refreshCookieMaxAge,
    );
    return { accessToken: tokens.accessToken, expiresIn: tokens.expiresIn };
  }

  @Mutation(() => SuccessResponse)
  async logout(@Context() ctx: GqlContext): Promise<SuccessResponse> {
    const result = await this.authService.logout(readRefreshCookie(ctx.req));
    clearRefreshCookie(ctx.res);
    return result;
  }

  @Mutation(() => SuccessResponse)
  @UseGuards(GqlAuthGuard)
  async logoutAll(
    @CurrentUser() user: ValidatedUser,
    @Context() ctx: GqlContext,
  ): Promise<SuccessResponse> {
    const result = await this.authService.logoutAll(user.uuid);
    clearRefreshCookie(ctx.res);
    return result;
  }

  // ─── Recuperación de contraseña ─────────────────────────────────────────────

  /**
   * Pide el enlace de restablecimiento.
   *
   * Va con el perfil `strict` —15 peticiones cada 15 minutos por IP— y no con
   * `auth`: sin freno, esta mutación es un cañón de correo apuntable a
   * cualquier dirección, y gastaría la cuota diaria del relé en minutos.
   *
   * Responde lo mismo exista o no la cuenta. Ver `PasswordResetService`.
   */
  @Mutation(() => SuccessResponse)
  @UseGuards(GqlThrottlerGuard)
  @Throttle({ strict: {} })
  forgotPassword(
    @Args('input') input: ForgotPasswordInput,
    @ReqInfo() request: RequestInfo,
  ): Promise<SuccessResponse> {
    return this.passwordResetService.requestReset(input.email, request);
  }

  /** Canjea el token del correo y deja la contraseña nueva. */
  @Mutation(() => SuccessResponse)
  @UseGuards(GqlThrottlerGuard)
  @Throttle({ strict: {} })
  resetPassword(
    @Args('input') input: ResetPasswordInput,
    @ReqInfo() request: RequestInfo,
  ): Promise<SuccessResponse> {
    return this.passwordResetService.reset(
      input.token,
      input.newPassword,
      request,
    );
  }

  /**
   * Dice si el enlace sigue sirviendo, sin canjearlo.
   *
   * La pantalla lo consulta al abrirse: sin esto, alguien escribiría dos veces
   * una contraseña nueva para enterarse al enviar de que el enlace ya venció.
   */
  @Query(() => Boolean, { name: 'passwordResetTokenValid' })
  @UseGuards(GqlThrottlerGuard)
  @Throttle({ strict: {} })
  passwordResetTokenValid(
    @Args('token', { type: () => String }) token: string,
  ): Promise<boolean> {
    return this.passwordResetService.isValid(token);
  }

  // ─── Gestión de la cuenta y sesiones ────────────────────────────────────────

  @Mutation(() => SuccessResponse)
  @UseGuards(GqlAuthGuard)
  changePassword(
    @CurrentUser() user: ValidatedUser,
    @Args('input') input: ChangePasswordInput,
  ): Promise<SuccessResponse> {
    return this.authService.changePassword(user.uuid, input);
  }

  @Query(() => [UserSession], { name: 'mySessions' })
  @UseGuards(GqlAuthGuard)
  mySessions(@CurrentUser() user: ValidatedUser): Promise<UserSession[]> {
    return this.authService.findActiveSessions(user.uuid);
  }

  // ─── Cuenta suspendida ──────────────────────────────────────────────────────

  /**
   * Detalle de la suspensión. Es de las pocas consultas accesibles con una
   * sesión restringida: sin ella el dueño vería un bloqueo sin explicación ni
   * forma de regularizar.
   */
  @Query(() => SuspensionDetailModel, { name: 'mySuspension', nullable: true })
  @UseGuards(GqlAuthGuard)
  @AllowSuspended()
  mySuspension(
    @CurrentUser() user: ValidatedUser,
  ): Promise<SuspensionDetailModel | null> {
    return this.suspensionService.findSuspensionDetail(user.tenant.id);
  }

  @Mutation(() => SuccessResponse)
  @UseGuards(GqlAuthGuard)
  revokeSession(
    @CurrentUser() user: ValidatedUser,
    @Args('uuid', { type: () => String }) uuid: string,
  ): Promise<SuccessResponse> {
    return this.authService.revokeSessionByUuid(user.uuid, uuid);
  }

  // ─── Helpers ────────────────────────────────────────────────────────────────

  /** Deja el refresh en la cookie y devuelve solo el access token al cliente. */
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
