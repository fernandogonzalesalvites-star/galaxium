import type { Body } from './body';
import type { World } from './world';

/*
 * Esfera de Dyson: un enjambre de paneles que gira alrededor de la estrella y
 * un armazón de hexágonos que la envuelve y se va llenando de paneles. Cuanto
 * más construida, menos luz les llega a los planetas.
 */

/** Segundos reales (con el tiempo en marcha) que tarda en terminarse */
export const DYSON_BUILD_SECONDS = 60;
/** Al empezar ya hay algo hecho, para que se vea enseguida */
export const DYSON_START = 0.02;
/** Luz que tapa el enjambre (siempre, desde el principio) */
export const SWARM_BLOCK = 0.1;
/** Luz que tapa el armazón cuando está terminado */
export const SHELL_BLOCK = 0.8;

/** Solo las estrellas que dan luz: ni púlsares ni agujeros negros ni galaxias. */
export function canHaveDyson(body: Pick<Body, 'kind' | 'pulsar' | 'blackHole'>): boolean {
  return body.kind === 'star' && !body.pulsar && !body.blackHole;
}

/** Parte de la luz que sale de la estrella (1 = toda, sin esfera). */
export function dysonTransmission(dyson: number | null | undefined): number {
  if (dyson === null || dyson === undefined) return 1;
  return 1 - SWARM_BLOCK - SHELL_BLOCK * Math.min(1, Math.max(0, dyson));
}

/** Luminosidad que de verdad sale hacia los planetas (L☉). */
export function shinedLuminosity(star: { luminosity: number; dyson?: number | null }): number {
  return star.luminosity * dysonTransmission(star.dyson);
}

/** Empieza a construirla. Devuelve false si esa estrella no puede tenerla o ya la tiene. */
export function startDyson(body: Body): boolean {
  if (!canHaveDyson(body) || body.dyson !== null) return false;
  body.dyson = DYSON_START;
  return true;
}

export function removeDyson(body: Body): void {
  body.dyson = null;
}

/**
 * Avanza la construcción `seconds` segundos reales. Devuelve las estrellas
 * cuya esfera se terminó justo ahora.
 */
export function growDyson(world: World, seconds: number): Body[] {
  const finished: Body[] = [];
  if (seconds <= 0) return finished;
  for (const s of world.bodies) {
    if (s.dyson === null || s.dyson >= 1) continue;
    s.dyson = Math.min(1, s.dyson + seconds / DYSON_BUILD_SECONDS);
    if (s.dyson >= 1) finished.push(s);
  }
  return finished;
}

/** Texto para la ficha: «Construyendo 45 %» o «Terminada». */
export function describeDyson(dyson: number): string {
  return dyson >= 1 ? 'Terminada' : `Construyendo ${Math.floor(dyson * 100)} %`;
}
