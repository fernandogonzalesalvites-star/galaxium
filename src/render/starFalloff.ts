import * as THREE from 'three';
import type { LightRange } from '../sim/starlight';

/** La función de three.js que apaga la luz con la distancia, hasta su llave de cierre */
const ORIGINAL = /float getDistanceAttenuation\([\s\S]*?\n}\n/;

/**
 * Cambia cómo se apaga la luz de las estrellas con la distancia (para todas):
 * plena hasta `light.distance` y luego se va apagando hasta la oscuridad total.
 * `light.decay` lleva cuánto dura el tramo que se apaga (ver `applyLightRange`).
 * Misma cuenta que `lightFactor` en sim/starlight.ts. Con `distance` 0 no se apaga.
 */
export function installStarFalloff(): boolean {
  const chunk = THREE.ShaderChunk.lights_pars_begin;
  if (chunk.includes('Galaxium')) return true;
  if (!ORIGINAL.test(chunk)) return false;
  THREE.ShaderChunk.lights_pars_begin = chunk.replace(
    ORIGINAL,
    `float getDistanceAttenuation( const in float lightDistance, const in float cutoffDistance, const in float decayExponent ) {
	// Galaxium: luz plena hasta cutoffDistance; se apaga hasta cutoffDistance · e^decayExponent
	if ( cutoffDistance <= 0.0 || decayExponent <= 0.0 ) return 1.0;
	float t = min( 1.0, log( max( lightDistance / cutoffDistance, 1.0 ) ) / decayExponent );
	return 1.0 - t * t * ( 3.0 - 2.0 * t );
}
`,
  );
  return true;
}

/** Pone en una luz de three.js hasta dónde alumbra. */
export function applyLightRange(light: THREE.PointLight, range: LightRange): void {
  light.distance = range.full;
  light.decay = Math.log(range.dark / range.full);
}
