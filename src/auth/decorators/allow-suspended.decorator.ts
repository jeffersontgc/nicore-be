import { SetMetadata } from '@nestjs/common';

export const ALLOW_SUSPENDED_KEY = 'allowSuspended';

/**
 * Permite que un handler se ejecute con una sesión restringida, es decir, con
 * la tienda suspendida por falta de pago.
 *
 * Por defecto `GqlAuthGuard` rechaza esas sesiones: la lista de excepciones es
 * corta y explícita —la pantalla de suspensión y la exportación del histórico—
 * para que añadir un resolver nuevo nunca abra un agujero por descuido.
 */
export const AllowSuspended = () => SetMetadata(ALLOW_SUSPENDED_KEY, true);
