import * as THREE from 'three';

/*
 * Esfera de Dyson: un armazón de hexágonos (y 12 pentágonos) alrededor de la
 * estrella que se va llenando de paneles por zonas, y un enjambre de paneles
 * que gira por fuera en tres órbitas inclinadas.
 * Todo se mide en radios de la estrella: el grupo se escala con su radio.
 */

/** Radio del armazón y de las órbitas del enjambre, en radios de la estrella */
const SHELL_RADIUS = 2;
const SWARM_ORBITS = [
  { radius: 2.7, tiltX: -0.26, tiltZ: 0.1, count: 40 },
  { radius: 3.1, tiltX: 0.52, tiltZ: -0.35, count: 36 },
  { radius: 3.5, tiltX: 1.3, tiltZ: 0.2, count: 32 },
];
/** Vueltas por segundo de la órbita más cercana (las de fuera van más despacio) */
const SWARM_TURNS_PER_SECOND = 0.035;
/** Los paneles del armazón dejan una rendija entre ellos (0,9 = 10 %) */
const PANEL_INSET = 0.9;
/** Subdivisión de la esfera base: 252 celdas */
const SHELL_DETAIL = 4;

interface Cell {
  /** Dirección del centro de la celda (unitaria) */
  center: THREE.Vector3;
  /** Esquinas, en orden alrededor del centro (unitarias) */
  corners: THREE.Vector3[];
}

let shellCells: { cells: Cell[]; edges: Float32Array } | null = null;

/**
 * Celdas del armazón: cada vértice de una esfera de triángulos se vuelve una
 * celda cuyas esquinas son los centros de los triángulos que lo rodean.
 * Así salen hexágonos (y 12 pentágonos), como en un balón de fútbol.
 */
function cellsOfShell(): { cells: Cell[]; edges: Float32Array } {
  if (shellCells) return shellCells;
  const geo = new THREE.IcosahedronGeometry(1, SHELL_DETAIL);
  const pos = geo.getAttribute('position');
  const vertices: THREE.Vector3[] = [];
  const index = new Map<string, number>();
  const idOf = (i: number): number => {
    const v = new THREE.Vector3().fromBufferAttribute(pos, i).normalize();
    const key = `${v.x.toFixed(4)},${v.y.toFixed(4)},${v.z.toFixed(4)}`;
    let id = index.get(key);
    if (id === undefined) {
      id = vertices.length;
      vertices.push(v);
      index.set(key, id);
    }
    return id;
  };
  const faceCenters: THREE.Vector3[] = [];
  const facesOf: number[][] = [];
  for (let f = 0; f < pos.count / 3; f++) {
    const ids = [idOf(f * 3), idOf(f * 3 + 1), idOf(f * 3 + 2)];
    faceCenters.push(ids.reduce((c, id) => c.add(vertices[id]), new THREE.Vector3()).normalize());
    for (const id of ids) (facesOf[id] ??= []).push(f);
  }
  geo.dispose();
  const cells: Cell[] = [];
  const edgeKeys = new Set<string>();
  const edges: number[] = [];
  vertices.forEach((v, id) => {
    // Ordena los triángulos vecinos por su ángulo alrededor del vértice
    const a = new THREE.Vector3(0, 1, 0).cross(v);
    if (a.lengthSq() < 1e-6) a.set(1, 0, 0).cross(v);
    a.normalize();
    const b = new THREE.Vector3().crossVectors(v, a);
    const faces = [...facesOf[id]].sort((f1, f2) => {
      const d1 = faceCenters[f1].clone().sub(v), d2 = faceCenters[f2].clone().sub(v);
      return Math.atan2(d1.dot(b), d1.dot(a)) - Math.atan2(d2.dot(b), d2.dot(a));
    });
    cells.push({ center: v, corners: faces.map((f) => faceCenters[f]) });
    for (let i = 0; i < faces.length; i++) {
      const f1 = faces[i], f2 = faces[(i + 1) % faces.length];
      const key = f1 < f2 ? `${f1}-${f2}` : `${f2}-${f1}`;
      if (edgeKeys.has(key)) continue;
      edgeKeys.add(key);
      edges.push(...faceCenters[f1].toArray(), ...faceCenters[f2].toArray());
    }
  });
  shellCells = { cells, edges: new Float32Array(edges) };
  return shellCells;
}

/** Números al azar repetibles a partir de una semilla. */
function seeded(seed: number): () => number {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

export class DysonView {
  readonly group = new THREE.Group();
  private readonly panels: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  /** El panel que se está colocando ahora: aparece brillando en naranja */
  private readonly frontier: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly lattice: THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>;
  private readonly swarm: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  /** Vértices acumulados hasta cada celda (en el orden en que se construyen) */
  private readonly cellStart: number[] = [];
  private readonly swarmPhase: number[] = [];
  private readonly orbitTilt = SWARM_ORBITS.map((o) => new THREE.Quaternion().setFromEuler(new THREE.Euler(o.tiltX, 0, o.tiltZ)));
  private readonly dummy = new THREE.Object3D();
  private time = 0;

  constructor(seed: number) {
    const random = seeded(seed);
    const { cells, edges } = cellsOfShell();

    // Orden de construcción: crece por zonas desde unos cuantos puntos de partida
    const starts = Array.from({ length: 4 }, () => new THREE.Vector3(random() * 2 - 1, random() * 2 - 1, random() * 2 - 1).normalize());
    const order = cells
      .map((c) => ({ c, key: Math.min(...starts.map((s) => c.center.angleTo(s))) + random() * 0.35 }))
      .sort((p, q) => p.key - q.key)
      .map((p) => p.c);
    const positions: number[] = [];
    const normals: number[] = [];
    for (const cell of order) {
      this.cellStart.push(positions.length / 3);
      const corner = (v: THREE.Vector3) =>
        cell.center.clone().lerp(v, PANEL_INSET).normalize().multiplyScalar(SHELL_RADIUS);
      const center = cell.center.clone().multiplyScalar(SHELL_RADIUS);
      for (let i = 0; i < cell.corners.length; i++) {
        const p = corner(cell.corners[i]), q = corner(cell.corners[(i + 1) % cell.corners.length]);
        positions.push(...center.toArray(), ...p.toArray(), ...q.toArray());
        for (let k = 0; k < 3; k++) normals.push(...cell.center.toArray());
      }
    }
    this.cellStart.push(positions.length / 3);
    const position = new THREE.BufferAttribute(new Float32Array(positions), 3);
    const normal = new THREE.BufferAttribute(new Float32Array(normals), 3);
    const panelGeometry = new THREE.BufferGeometry();
    panelGeometry.setAttribute('position', position);
    panelGeometry.setAttribute('normal', normal);
    // Por dentro los alumbra la estrella; por fuera son oscuros y brillan un poco
    // en rojo, por el calor que sueltan
    this.panels = new THREE.Mesh(
      panelGeometry,
      new THREE.MeshStandardMaterial({
        color: 0x3a3f4c, roughness: 0.55, metalness: 0.35, emissive: 0x5a1d0c, emissiveIntensity: 0.45, side: THREE.DoubleSide,
      }),
    );
    const frontierGeometry = new THREE.BufferGeometry();
    frontierGeometry.setAttribute('position', position);
    frontierGeometry.setAttribute('normal', normal);
    this.frontier = new THREE.Mesh(
      frontierGeometry,
      new THREE.MeshBasicMaterial({ color: 0xffa45c, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
    );

    const latticeGeometry = new THREE.BufferGeometry();
    const scaled = edges.map((v) => v * SHELL_RADIUS);
    latticeGeometry.setAttribute('position', new THREE.BufferAttribute(scaled, 3));
    this.lattice = new THREE.LineSegments(
      latticeGeometry,
      new THREE.LineBasicMaterial({ color: 0xb6bfd2, transparent: true, opacity: 0.55, depthWrite: false }),
    );

    const total = SWARM_ORBITS.reduce((n, o) => n + o.count, 0);
    this.swarm = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(0.24, 0.13),
      new THREE.MeshStandardMaterial({
        color: 0xcfd8ee, roughness: 0.35, metalness: 0.5, emissive: 0x6f7c99, emissiveIntensity: 0.55, side: THREE.DoubleSide,
      }),
      total,
    );
    for (let i = 0; i < total; i++) this.swarmPhase.push(random() * 0.12);
    this.swarm.frustumCulled = false;
    this.group.add(this.panels, this.frontier, this.lattice, this.swarm);
    this.setBuilt(0);
    this.placeSwarm();
  }

  /** Cuántas celdas tiene el armazón. */
  get cellCount(): number {
    return this.cellStart.length - 1;
  }

  /** Paneles ya colocados en el armazón. */
  builtCells = 0;

  /** Muestra la construcción: 0 = solo el armazón, 1 = cerrado del todo. */
  setBuilt(fraction: number): void {
    const exact = Math.min(1, Math.max(0, fraction)) * this.cellCount;
    const done = Math.floor(exact);
    this.builtCells = done;
    this.panels.geometry.setDrawRange(0, this.cellStart[done]);
    if (done < this.cellCount) {
      const start = this.cellStart[done];
      this.frontier.geometry.setDrawRange(start, this.cellStart[done + 1] - start);
      this.frontier.material.opacity = 0.35 + 0.6 * (exact - done);
      this.frontier.visible = true;
    } else {
      this.frontier.visible = false;
    }
  }

  /** Avanza `dt` segundos reales (0 en pausa): el enjambre gira. */
  update(dt: number, built: number): void {
    this.setBuilt(built);
    if (dt <= 0) return;
    this.time += dt;
    this.placeSwarm();
  }

  private placeSwarm(): void {
    let k = 0;
    SWARM_ORBITS.forEach((orbit, o) => {
      // Más lejos, más despacio (como los planetas)
      const speed = SWARM_TURNS_PER_SECOND * Math.PI * 2 * (SWARM_ORBITS[0].radius / orbit.radius) ** 1.5;
      for (let j = 0; j < orbit.count; j++, k++) {
        const a = ((j / orbit.count) + this.swarmPhase[k]) * Math.PI * 2 + speed * this.time;
        this.dummy.position.set(orbit.radius * Math.cos(a), 0, orbit.radius * Math.sin(a)).applyQuaternion(this.orbitTilt[o]);
        // Cada panel mira a la estrella
        this.dummy.lookAt(0, 0, 0);
        this.dummy.updateMatrix();
        this.swarm.setMatrixAt(k, this.dummy.matrix);
      }
    });
    this.swarm.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.panels.geometry.dispose();
    this.panels.material.dispose();
    this.frontier.geometry.dispose();
    this.frontier.material.dispose();
    this.lattice.geometry.dispose();
    this.lattice.material.dispose();
    this.swarm.geometry.dispose();
    this.swarm.material.dispose();
    this.swarm.dispose();
  }
}
