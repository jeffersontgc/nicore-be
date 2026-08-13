import type { Request, Response } from 'express';

/** Nombre de la cookie httpOnly que transporta el refresh token. */
export const REFRESH_COOKIE = 'ms_refresh_token';

/**
 * Lee el refresh token de la petición.
 * `Request.cookies` está tipado como `any` en Express, así que se valida aquí
 * una sola vez en lugar de propagar el `any` a cada llamador.
 */
export function readRefreshCookie(req: Request): string | undefined {
  const cookies = (req as { cookies?: Record<string, unknown> }).cookies;
  const value = cookies?.[REFRESH_COOKIE];
  return typeof value === 'string' ? value : undefined;
}

/**
 * Escribe el refresh token en una cookie httpOnly.
 * `sameSite: 'strict'` protege contra CSRF; `secure` solo en producción para
 * que el desarrollo sobre http siga funcionando.
 */
export function setRefreshCookie(
  res: Response,
  token: string,
  maxAge: number,
): void {
  res.cookie(REFRESH_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
    maxAge,
  });
}

/** Borra la cookie del refresh token (logout). */
export function clearRefreshCookie(res: Response): void {
  res.clearCookie(REFRESH_COOKIE, { path: '/' });
}
