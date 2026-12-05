import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { StarFlares } from '../../src/render/StarFlares';

/** Números al azar repetibles */
function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

describe('destellos y llamaradas de una estrella', () => {
  it('salen llamaradas con el tiempo, nunca demasiadas, y se apagan solas', () => {
    const f = new StarFlares(new THREE.Color(0xfff1c4), seeded(7));
    let most = 0;
    let boosted = false;
    for (let i = 0; i < 60 * 30; i++) {
      if (f.update(1 / 60, 0.02, 200, 1) > 0) boosted = true;
      most = Math.max(most, f.activeFlares);
    }
    expect(most).toBeGreaterThan(0);
    expect(most).toBeLessThanOrEqual(6);
    expect(boosted).toBe(true);
    f.dispose();
  });

  it('en pausa no sale ninguna nueva ni cambia nada', () => {
    const f = new StarFlares(new THREE.Color(0xff7a45), seeded(3));
    for (let i = 0; i < 120; i++) f.update(1 / 60, 0.01, 200, 0.012);
    const before = f.activeFlares;
    for (let i = 0; i < 600; i++) f.update(0, 0.01, 200, 0.012);
    expect(f.activeFlares).toBe(before);
    f.dispose();
  });

  it('si la estrella se ve como un punto no lanza llamaradas', () => {
    const f = new StarFlares(new THREE.Color(0xfff1c4), seeded(11));
    for (let i = 0; i < 60 * 20; i++) f.update(1 / 60, 0.02, 1, 1);
    expect(f.activeFlares).toBe(0);
    f.dispose();
  });

  it('se escala con el radio de la estrella', () => {
    const f = new StarFlares(new THREE.Color(0xa9c8ff), seeded(5));
    f.update(1 / 60, 0.3, 200, 5000);
    expect(f.group.scale.x).toBeCloseTo(0.3, 9);
    f.dispose();
  });
});
