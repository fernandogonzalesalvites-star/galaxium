import * as THREE from 'three';

/*
 * Actividad de la superficie de una estrella: una corona que brilla y tiembla,
 * destellos de luz y llamaradas (arcos de plasma y erupciones de chispas).
 * Todo se mide en radios de la estrella: el grupo se escala con su radio.
 * Solo avanza con el tiempo que se le pasa, así que en pausa se queda quieto.
 */

/** Ancho de la corona en radios de la estrella */
const CORONA_SIZE = 3.4;
const CORONA_OPACITY = 0.55;
/** Por debajo de este radio aparente (px) no se dibujan llamaradas: no se verían */
const FLARES_MIN_PX = 3;
/** Como mucho estas llamaradas a la vez por estrella */
const MAX_LOOPS = 5;
const MAX_ERUPTIONS = 2;
/** Segundos medios entre llamaradas: las estrellas pequeñas y frías son más activas */
const CALM_INTERVAL = 1.4;
const ACTIVE_INTERVAL = 0.8;
/** Por debajo de este brillo (L☉) la estrella es de las activas (enanas rojas y marrones) */
const ACTIVE_LUMINOSITY = 0.05;
const DESTELLO_SECONDS = 1.2;
const ERUPTION_SECONDS = 3.2;
const ERUPTION_SPARKS = 40;
/**
 * Color del plasma de las llamaradas: fuego naranja y rojo, mezclado con el de la
 * estrella. Así se distinguen bien de la estrella (crema, blanca o azul).
 */
const PLASMA_HOT = new THREE.Color(0xffb347);
const PLASMA_GLOW = new THREE.Color(0xff4a1c);
const PLASMA_MIX = 0.6;
/** Segmentos a lo largo de cada arco y alrededor de su tubo */
const ARC_SEGMENTS = 40;
const ARC_SIDES = 6;

/** Textura cuadrada hecha a mano (sin canvas, también funciona en las pruebas). */
function squareTexture(n: number, alpha: (x: number, y: number) => number): THREE.DataTexture {
  const data = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) / n) * 2 - 1;
      const y = ((j + 0.5) / n) * 2 - 1;
      const a = Math.round(255 * Math.min(1, Math.max(0, alpha(x, y))));
      data.set([255, 255, 255, a], (j * n + i) * 4);
    }
  }
  const tex = new THREE.DataTexture(data, n, n);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

let textures: { corona: THREE.DataTexture; destello: THREE.DataTexture; spark: THREE.DataTexture } | null = null;
/** Texturas compartidas por todas las estrellas. */
function flareTextures() {
  textures ??= {
    // Brillo pegado al borde de la estrella que se apaga hacia fuera
    corona: squareTexture(128, (x, y) => {
      const d = Math.hypot(x, y);
      const limb = 1 / (CORONA_SIZE / 2);
      if (d <= limb) return 1;
      return ((1 - d) / (1 - limb)) ** 2.4;
    }),
    // Destello: un punto muy brillante con cuatro rayos finos
    destello: squareTexture(128, (x, y) => {
      const r = Math.hypot(x, y);
      const rays = Math.max(Math.exp(-Math.abs(y) * 38) * (1 - Math.abs(x)), Math.exp(-Math.abs(x) * 38) * (1 - Math.abs(y)));
      const core = Math.exp(-r * r * 28);
      return rays * 0.9 + core;
    }),
    spark: squareTexture(32, (x, y) => Math.max(0, 1 - Math.hypot(x, y)) ** 1.6),
  };
  return textures;
}

/** Un punto al azar sobre la esfera de radio 1. */
function randomDirection(random: () => number): THREE.Vector3 {
  const z = random() * 2 - 1;
  const a = random() * Math.PI * 2;
  const s = Math.sqrt(1 - z * z);
  return new THREE.Vector3(s * Math.cos(a), s * Math.sin(a), z);
}

/** Una dirección perpendicular a `n`, al azar. */
function randomTangent(n: THREE.Vector3, random: () => number): THREE.Vector3 {
  const helper = Math.abs(n.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const t = new THREE.Vector3().crossVectors(n, helper).normalize();
  return t.applyAxisAngle(n, random() * Math.PI * 2);
}

/**
 * Arco de plasma (protuberancia): sale de la superficie, se curva hacia fuera
 * y vuelve a entrar. Crece de una punta a la otra, brilla y se apaga.
 */
class FlareLoop {
  readonly group = new THREE.Group();
  private readonly core: THREE.Mesh<THREE.TubeGeometry, THREE.MeshBasicMaterial>;
  private readonly glow: THREE.Mesh<THREE.TubeGeometry, THREE.MeshBasicMaterial>;
  private age = 0;
  private readonly life: number;

  constructor(color: THREE.Color, random: () => number) {
    const n = randomDirection(random);
    const axis = new THREE.Vector3().crossVectors(n, randomTangent(n, random)).normalize();
    // Separación entre las dos patas del arco y altura (en radios de la estrella)
    const spread = 0.22 + random() * 0.4;
    const height = 0.35 + random() * 0.8;
    const a = n.clone().applyAxisAngle(axis, -spread / 2);
    const b = n.clone().applyAxisAngle(axis, spread / 2);
    const lift = 1 + height * 1.35;
    // Las patas empiezan un poco por debajo de la superficie para que no se vea el corte
    const curve = new THREE.CubicBezierCurve3(
      a.clone().multiplyScalar(0.98), a.clone().multiplyScalar(lift),
      b.clone().multiplyScalar(lift), b.clone().multiplyScalar(0.98),
    );
    const thickness = 0.03 + random() * 0.035;
    const hot = color.clone().lerp(PLASMA_HOT, PLASMA_MIX);
    const material = (c: THREE.Color) =>
      new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    this.core = new THREE.Mesh(new THREE.TubeGeometry(curve, ARC_SEGMENTS, thickness, ARC_SIDES), material(hot));
    this.glow = new THREE.Mesh(new THREE.TubeGeometry(curve, ARC_SEGMENTS, thickness * 3, ARC_SIDES), material(color.clone().lerp(PLASMA_GLOW, PLASMA_MIX)));
    this.group.add(this.glow, this.core);
    this.life = 3 + random() * 3.5;
    this.grow(0);
  }

  /** Avanza `dt` segundos; devuelve false cuando ya se apagó. */
  update(dt: number): boolean {
    this.age += dt;
    const t = this.age / this.life;
    // Crece durante el primer tercio de su vida
    this.grow(Math.min(1, t / 0.33));
    // Aparece enseguida y se apaga durante el último 40 %
    const fade = t < 0.08 ? t / 0.08 : t > 0.6 ? Math.max(0, (1 - t) / 0.4) : 1;
    this.core.material.opacity = 0.95 * fade;
    this.glow.material.opacity = 0.45 * fade;
    return this.age < this.life;
  }

  /** Dibuja solo la parte del tubo que ya creció (0 = nada, 1 = entero). */
  private grow(f: number): void {
    const count = Math.max(1, Math.round(f * ARC_SEGMENTS)) * ARC_SIDES * 6;
    this.core.geometry.setDrawRange(0, count);
    this.glow.geometry.setDrawRange(0, count);
  }

  dispose(): void {
    for (const m of [this.core, this.glow]) {
      m.geometry.dispose();
      m.material.dispose();
    }
  }
}

/**
 * Erupción: un destello en la superficie y chispas que salen disparadas hacia
 * fuera, se frenan y se apagan.
 */
class Eruption {
  readonly group = new THREE.Group();
  private readonly flash: THREE.Sprite;
  private readonly sparks: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private readonly velocities: Float32Array;
  private age = 0;
  /** Lo fuerte que es (0..1): más fuerte, más destello y más brillo de la corona */
  readonly strength: number;

  constructor(color: THREE.Color, random: () => number) {
    const tex = flareTextures();
    const n = randomDirection(random);
    this.strength = 0.5 + random() * 0.5;
    const hot = color.clone().lerp(new THREE.Color(0xffffff), 0.6);
    const plasma = color.clone().lerp(PLASMA_HOT, PLASMA_MIX);
    this.flash = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: tex.destello, color: hot, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    this.flash.material.rotation = random() * Math.PI;
    this.flash.position.copy(n).multiplyScalar(1.03);
    const positions = new Float32Array(ERUPTION_SPARKS * 3);
    this.velocities = new Float32Array(ERUPTION_SPARKS * 3);
    for (let i = 0; i < ERUPTION_SPARKS; i++) {
      // Salen casi todas hacia fuera, en un cono abierto
      const dir = n.clone().add(randomDirection(random).multiplyScalar(0.55)).normalize();
      const speed = (0.5 + random() * 1.3) * this.strength;
      positions.set([n.x, n.y, n.z], i * 3);
      this.velocities.set([dir.x * speed, dir.y * speed, dir.z * speed], i * 3);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.sparks = new THREE.Points(
      geometry,
      new THREE.PointsMaterial({ map: tex.spark, color: plasma, size: 1, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    this.sparks.frustumCulled = false;
    this.group.add(this.sparks, this.flash);
  }

  /** Brillo del destello ahora mismo (0..1), para que la corona se encienda con él. */
  get glow(): number {
    const t = this.age / DESTELLO_SECONDS;
    if (t >= 1) return 0;
    return this.strength * (t < 0.15 ? t / 0.15 : (1 - t) / 0.85);
  }

  /** `radius`: radio de la estrella en el mundo (para el tamaño de las chispas). */
  update(dt: number, radius: number): boolean {
    this.age += dt;
    const g = this.glow;
    this.flash.material.opacity = g;
    this.flash.scale.setScalar(0.6 + 1.9 * g);
    const pos = this.sparks.geometry.getAttribute('position') as THREE.BufferAttribute;
    // La gravedad de la estrella las va frenando
    const drag = Math.exp(-1.1 * dt);
    for (let i = 0; i < ERUPTION_SPARKS * 3; i++) {
      this.velocities[i] *= drag;
      pos.array[i] += this.velocities[i] * dt;
    }
    pos.needsUpdate = true;
    const t = this.age / ERUPTION_SECONDS;
    this.sparks.material.opacity = Math.max(0, 1 - t) ** 1.5;
    this.sparks.material.size = radius * 0.11;
    return this.age < ERUPTION_SECONDS;
  }

  dispose(): void {
    this.flash.material.dispose();
    this.sparks.geometry.dispose();
    this.sparks.material.dispose();
  }
}

export class StarFlares {
  readonly group = new THREE.Group();
  private readonly corona: THREE.Sprite;
  private readonly color: THREE.Color;
  private readonly loops: FlareLoop[] = [];
  private readonly eruptions: Eruption[] = [];
  private time = 0;
  private nextFlare: number;

  constructor(color: THREE.Color, private readonly random: () => number = Math.random) {
    this.color = color.clone();
    this.corona = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: flareTextures().corona, color: this.color, transparent: true, opacity: CORONA_OPACITY,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }),
    );
    this.corona.scale.setScalar(CORONA_SIZE);
    this.group.add(this.corona);
    this.nextFlare = 0.3 + random() * 1.5;
  }

  /** Llamaradas activas ahora mismo (arcos y erupciones). */
  get activeFlares(): number {
    return this.loops.length + this.eruptions.length;
  }

  /**
   * Avanza `dt` segundos reales (0 en pausa). `radius`: radio dibujado de la
   * estrella; `screenPx`: su radio en pantalla. Devuelve cuánto se aviva su luz
   * por los destellos (0 = nada), para que alumbre un poco más a sus planetas.
   */
  update(dt: number, radius: number, screenPx: number, luminosity: number): number {
    this.group.scale.setScalar(radius);
    this.time += dt;
    const show = screenPx >= FLARES_MIN_PX;
    if (dt > 0) {
      this.nextFlare -= dt;
      if (this.nextFlare <= 0) {
        if (show) this.spawn();
        const mean = luminosity < ACTIVE_LUMINOSITY ? ACTIVE_INTERVAL : CALM_INTERVAL;
        this.nextFlare = mean * (0.4 + this.random() * 1.2);
      }
      for (const l of [...this.loops]) if (!l.update(dt)) this.remove(this.loops, l);
    }
    let boost = 0;
    for (const e of [...this.eruptions]) {
      if (dt > 0 && !e.update(dt, radius)) this.remove(this.eruptions, e);
      else boost = Math.max(boost, e.glow);
    }
    for (const l of this.loops) l.group.visible = show;
    for (const e of this.eruptions) e.group.visible = show;
    // La corona tiembla despacio y se enciende con cada destello
    const t = this.time;
    const shimmer = 0.07 * Math.sin(t * 1.7) + 0.05 * Math.sin(t * 3.1 + 1.3) + 0.03 * Math.sin(t * 7.3 + 0.4);
    this.corona.material.opacity = CORONA_OPACITY + shimmer + 0.6 * boost;
    this.corona.scale.setScalar(CORONA_SIZE * (1 + 0.025 * Math.sin(t * 0.9) + 0.3 * boost));
    return boost;
  }

  private spawn(): void {
    // Una de cada tres es una erupción con destello; el resto, arcos de plasma
    if (this.random() < 0.35) {
      if (this.eruptions.length >= MAX_ERUPTIONS) return;
      const e = new Eruption(this.color, this.random);
      this.eruptions.push(e);
      this.group.add(e.group);
    } else {
      if (this.loops.length >= MAX_LOOPS) return;
      const l = new FlareLoop(this.color, this.random);
      this.loops.push(l);
      this.group.add(l.group);
    }
  }

  private remove<T extends FlareLoop | Eruption>(list: T[], item: T): void {
    this.group.remove(item.group);
    item.dispose();
    list.splice(list.indexOf(item), 1);
  }

  /** Las llamaradas que ya salieron conservan su color; las nuevas toman el nuevo. */
  setColor(color: THREE.Color): void {
    this.color.copy(color);
    this.corona.material.color.copy(color);
  }

  dispose(): void {
    for (const l of this.loops) l.dispose();
    for (const e of this.eruptions) e.dispose();
    this.loops.length = 0;
    this.eruptions.length = 0;
    // Las texturas son compartidas entre estrellas: no se liberan
    this.corona.material.dispose();
  }
}
