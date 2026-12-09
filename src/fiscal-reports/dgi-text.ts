const FORBIDDEN_NAME_CHARS = /[-|.,'´`]/g;

/**
 * Nombre apto para la VET: sin guiones, barras, puntos, comas ni comillas, y
 * con los espacios colapsados.
 */
export const sanitizeDgiName = (name: string | null): string => {
  if (!name) return '';
  return name.replace(FORBIDDEN_NAME_CHARS, '').replace(/\s+/g, ' ').trim();
};
