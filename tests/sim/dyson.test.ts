import { describe, it, expect } from 'vitest';
import {
  DYSON_BUILD_SECONDS, DYSON_START, dysonTransmission, growDyson, removeDyson, shinedLuminosity, startDyson,
} from '../../src/sim/dyson';
import { createStarSystem } from '../../src/sim/stars';
import { placePlanet } from '../../src/game/placement';
import { PLANET_PRESETS } from '../../src/sim/planetTypes';
import { evaluateHabitability } from '../../src/life/habitability';
import { illumination } from '../../src/sim/starlight';
import { restoreWorld, snapshot } from '../../src/game/save';
import { applyStarType } from '../../src/game/editing';
import { describeBody } from '../../src/ui/bodyInfo';
import { DysonView } from '../../src/render/DysonView';

describe('esfera de Dyson', () => {
  it('el enjambre tapa un 10 % desde el principio y el armazón terminado deja salir solo el 10 %', () => {
    expect(dysonTransmission(null)).toBe(1);
    expect(dysonTransmission(0)).toBeCloseTo(0.9, 9);
    expect(dysonTransmission(1)).toBeCloseTo(0.1, 9);
  });

  it('se construye con el tiempo y avisa una sola vez al terminarse', () => {
    const w = createStarSystem('sunLike');
    const sun = w.stars()[0];
    expect(startDyson(sun)).toBe(true);
    expect(sun.dyson).toBe(DYSON_START);
    // Si ya la tiene, no se empieza otra
    expect(startDyson(sun)).toBe(false);
    // En pausa no avanza
    expect(growDyson(w, 0)).toEqual([]);
    expect(sun.dyson).toBe(DYSON_START);
    expect(growDyson(w, DYSON_BUILD_SECONDS / 2)).toEqual([]);
    expect(growDyson(w, DYSON_BUILD_SECONDS)).toEqual([sun]);
    expect(sun.dyson).toBe(1);
    expect(growDyson(w, 10)).toEqual([]);
    removeDyson(sun);
    expect(sun.dyson).toBeNull();
  });

  it('un planeta habitable se congela cuando la esfera se cierra', () => {
    const w = createStarSystem('sunLike');
    const sun = w.stars()[0];
    const earth = placePlanet(w, PLANET_PRESETS.earthLike, 1, 0);
    const before = evaluateHabitability(w, earth);
    expect(before.habitable).toBe(true);
    const light = illumination(w, earth);
    startDyson(sun);
    sun.dyson = 1;
    const after = evaluateHabitability(w, earth);
    expect(after.temperature).toBeLessThan(before.temperature - 50);
    expect(after.reason).toBe('Demasiado frío');
    expect(illumination(w, earth)).toBeLessThanOrEqual(light);
    expect(shinedLuminosity(sun)).toBeCloseTo(0.1, 9);
  });

  it('no se puede en púlsares ni agujeros negros, y se quita al convertir la estrella en uno', () => {
    const w = createStarSystem('pulsar');
    expect(startDyson(w.stars()[0])).toBe(false);
    expect(describeBody(w, w.stars()[0]).dyson).toBe('unavailable');
    const w2 = createStarSystem('sunLike');
    const sun = w2.stars()[0];
    startDyson(sun);
    applyStarType(w2, sun, 'blackHole', sun.name);
    expect(sun.dyson).toBeNull();
  });

  it('la ficha dice cómo va y cuánta luz sale', () => {
    const w = createStarSystem('sunLike');
    const sun = w.stars()[0];
    expect(describeBody(w, sun).dyson).toBe('none');
    startDyson(sun);
    sun.dyson = 0.456;
    const info = describeBody(w, sun);
    expect(info.dyson).toBe('building');
    expect(info.rows).toContainEqual(['Esfera de Dyson', 'Construyendo 45 %']);
    expect(info.rows).toContainEqual(['Luz que sale', '54 %']);
    sun.dyson = 1;
    expect(describeBody(w, sun).dyson).toBe('done');
  });

  it('se guarda en las partidas, y las partidas viejas cargan sin esfera', () => {
    const w = createStarSystem('sunLike');
    const sun = w.stars()[0];
    startDyson(sun);
    sun.dyson = 0.3;
    const data = JSON.parse(JSON.stringify(snapshot(w, { name: 'a', systemName: 'Tipo Sol', speedIndex: 1 })));
    expect(restoreWorld(data).get(sun.id)!.dyson).toBeCloseTo(0.3, 9);
    for (const b of data.bodies) delete b.dyson;
    expect(restoreWorld(data).get(sun.id)!.dyson).toBeNull();
  });

  it('el armazón tiene hexágonos y 12 pentágonos y se llena de paneles', () => {
    const v = new DysonView(1);
    expect(v.cellCount).toBe(252);
    v.setBuilt(0);
    expect(v.builtCells).toBe(0);
    v.setBuilt(0.5);
    expect(v.builtCells).toBe(126);
    v.setBuilt(1);
    expect(v.builtCells).toBe(252);
    v.dispose();
  });
});
