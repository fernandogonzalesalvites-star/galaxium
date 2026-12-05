import type { Body } from './body';
import type { World } from './world';
import { shinedLuminosity } from './dyson';

/**
 * Luz de las estrellas según la distancia. El flujo es L / d² (la Tierra recibe 1).
 * Hasta un flujo de 0,1 la luz es plena (con el Sol, hasta ~3 UA); después se
 * apaga poco a poco hasta la oscuridad total (con el Sol, a 45 UA). Así, con
 * cualquier estrella: lejos apenas se ve y muchísimo más lejos queda oscuro.
 */
export const FULL_LIGHT_FLUX = 0.1;
/** Con una estrella como el Sol (o más débil), oscuridad total a 45 UA × √L */
const SUN_DARK_AU = 45;
/**
 * Las estrellas muy brillantes alumbran muchísimo, pero los planetas salen
 * despedidos a 10 veces el borde de la zona habitable (~11,4 UA × √L): la
 * oscuridad llega un poco antes, para que se pueda ver.
 */
const BRIGHT_DARK_AU = 10.2;
/** La luz se apaga en un tramo de al menos 3 veces la distancia de luz plena */
const MIN_FADE_RATIO = 3;
/** El disco de un agujero negro alumbra un poco, como una estrella muy débil */
export const BLACK_HOLE_GLOW_LUMINOSITY = 0.05;

export interface LightRange {
  /** Hasta aquí (UA) la luz es plena */
  full: number;
  /** Desde aquí (UA) ya no llega luz */
  dark: number;
}

/** Hasta dónde alumbra una estrella de esa luminosidad (L☉). */
export function lightRange(luminosity: number): LightRange {
  const root = Math.sqrt(Math.max(luminosity, 1e-9));
  const full = root / Math.sqrt(FULL_LIGHT_FLUX);
  const dark = Math.max(MIN_FADE_RATIO * full, Math.min(SUN_DARK_AU * root, Math.max(SUN_DARK_AU, BRIGHT_DARK_AU * root)));
  return { full, dark };
}

/**
 * Cuánta luz llega a esa distancia: 1 plena, 0 oscuridad. Es la misma cuenta que
 * hace la tarjeta gráfica al dibujar (render/starFalloff.ts).
 */
export function lightFactor(distance: number, luminosity: number): number {
  if (luminosity <= 0) return 0;
  const { full, dark } = lightRange(luminosity);
  const t = Math.min(1, Math.log(Math.max(distance / full, 1)) / Math.log(dark / full));
  return 1 - t * t * (3 - 2 * t);
}

/** Luz que recibe un cuerpo, sumando todas las estrellas (de 0 a 1). */
export function illumination(world: World, body: Body): number {
  let total = 0;
  for (const s of world.stars()) {
    if (s.id === body.id) continue;
    total += lightFactor(Math.hypot(body.x - s.x, body.y - s.y, body.z - s.z), shinedLuminosity(s));
  }
  return Math.min(1, total);
}

export function describeLight(f: number): string {
  if (f >= 0.8) return 'Plena';
  if (f >= 0.4) return 'Tenue (está lejos)';
  if (f >= 0.05) return 'Muy poca: apenas se ve';
  return 'Oscuridad: está demasiado lejos';
}
