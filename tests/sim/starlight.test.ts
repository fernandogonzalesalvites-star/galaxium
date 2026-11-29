import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { describeLight, illumination, lightFactor, lightRange } from '../../src/sim/starlight';
import { escapeDistance } from '../../src/game/editing';
import { habitableZone } from '../../src/life/habitability';
import { installStarFalloff } from '../../src/render/starFalloff';
import { createStarSystem, SINGLE_STARS } from '../../src/sim/stars';
import { placePlanet } from '../../src/game/placement';
import { PLANET_PRESETS } from '../../src/sim/planetTypes';
import { describeBody } from '../../src/ui/bodyInfo';

describe('la luz se apaga con la distancia', () => {
  it('con el Sol: plena cerca, tenue en Saturno, apenas en Urano y Neptuno, oscuro a 45 UA', () => {
    expect(lightFactor(1, 1)).toBe(1);
    expect(lightFactor(3, 1)).toBe(1);
    expect(lightFactor(5.2, 1)).toBeGreaterThan(0.85);
    expect(describeLight(lightFactor(9.5, 1))).toMatch(/Tenue/);
    expect(describeLight(lightFactor(19, 1))).toMatch(/apenas se ve/);
    expect(describeLight(lightFactor(30, 1))).toMatch(/apenas se ve/);
    expect(lightFactor(45, 1)).toBe(0);
    expect(lightFactor(500, 1)).toBe(0);
  });

  it('con cualquier estrella, la oscuridad llega antes de que el planeta salga despedido', () => {
    for (const [type, spec] of Object.entries(SINGLE_STARS)) {
      if (spec.luminosity <= 0) continue;
      const { full, dark } = lightRange(spec.luminosity);
      expect(dark).toBeGreaterThan(full * 2.9);
      expect(dark).toBeLessThan(escapeDistance(createStarSystem(type as keyof typeof SINGLE_STARS)));
      // La zona habitable está bien iluminada
      expect(lightFactor(habitableZone(spec.luminosity).outer, spec.luminosity)).toBe(1);
    }
  });

  it('pasa con todas las estrellas: las más brillantes alumbran más lejos', () => {
    const dark = (l: number) => {
      let d = 0.001;
      while (lightFactor(d, l) > 0) d *= 1.05;
      return d;
    };
    const order = ['brownDwarf', 'redDwarf', 'pulsar', 'sunLike', 'redGiant', 'blueGiant'] as const;
    const distances = order.map((t) => dark(SINGLE_STARS[t].luminosity));
    for (let i = 1; i < distances.length; i++) expect(distances[i]).toBeGreaterThan(distances[i - 1]);
    // La enana marrón se queda a oscuras enseguida (a ~2 UA)
    expect(distances[0]).toBeLessThan(3);
    // Un agujero negro no da luz
    expect(lightFactor(1, 0)).toBe(0);
  });

  it('la ficha dice cuánta luz le llega', () => {
    const w = createStarSystem('sunLike');
    const near = placePlanet(w, PLANET_PRESETS.earthLike, 1, 0);
    const far = placePlanet(w, PLANET_PRESETS.iceGiant, 30, 1);
    const lost = placePlanet(w, PLANET_PRESETS.iceGiant, 200, 2);
    expect(illumination(w, near)).toBe(1);
    expect(describeBody(w, near).rows).toContainEqual(['Luz', 'Plena']);
    expect(describeLight(illumination(w, far))).toMatch(/apenas se ve/);
    expect(describeBody(w, lost).rows).toContainEqual(['Luz', describeLight(0)]);
    expect(describeLight(0)).toMatch(/Oscuridad/);
  });

  it('el dibujo usa la misma cuenta (se cambia la función de three.js)', () => {
    expect(installStarFalloff()).toBe(true);
    expect(THREE.ShaderChunk.lights_pars_begin).toContain('Galaxium');
    expect(THREE.ShaderChunk.lights_pars_begin.match(/float getDistanceAttenuation/g)).toHaveLength(1);
    // Se puede llamar varias veces sin romperla
    expect(installStarFalloff()).toBe(true);
  });
});
