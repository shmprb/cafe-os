import {
  BackSide, BoxGeometry, CircleGeometry, Color, DoubleSide, Float32BufferAttribute, Group, LatheGeometry, Mesh, MeshBasicMaterial,
  MeshPhysicalMaterial, MeshStandardMaterial, PMREMGenerator, Scene, SphereGeometry, TubeGeometry, CatmullRomCurve3, Vector2, Vector3,
  type Material, type Object3D, type WebGLRenderer,
} from "three";

export const silver = () => new MeshPhysicalMaterial({ color: "#eceef0", metalness: 1, roughness: 0.13, side: DoubleSide });
export const porcelain = () => new MeshPhysicalMaterial({ color: "#fbfbfa", roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08, side: DoubleSide });
const matt = (color: string, roughness = 0.6) => new MeshStandardMaterial({ color, roughness });

/** Turns an outline of [radius, height] points into a round object. */
function turned(points: [number, number][], material: Material, smooth = true) {
  const outline = points.map(([x, y]) => new Vector2(x, y));
  const curve = smooth ? new CatmullRomCurve3(outline.map(({ x, y }) => new Vector3(x, y, 0)), false, "centripetal").getPoints(90).map(({ x, y }) => new Vector2(Math.max(0, x), y)) : outline;
  return new Mesh(new LatheGeometry(curve, 128), material);
}
function at<T extends Object3D>(object: T, x: number, y: number, z = 0) {
  object.position.set(x, y, z);
  return object;
}

/** A dark photo studio with softboxes: what the silver reflects. */
export function studio(renderer: WebGLRenderer) {
  const room = new Scene();
  // Walls fade from pale above to dark below, which is what makes polished metal read as silver.
  const walls = new SphereGeometry(20, 48, 48);
  const shade: number[] = [];
  for (let i = 0; i < walls.attributes.position.count; i++) {
    const y = walls.attributes.position.getY(i) / 20, x = walls.attributes.position.getX(i) / 20;
    const tone = 0.03 + 0.4 * Math.max(0, y + 0.12) ** 1.1 + 0.16 * Math.max(0, -x) * Math.max(0, 1 - Math.abs(y));
    shade.push(tone, tone, tone * 1.03);
  }
  walls.setAttribute("color", new Float32BufferAttribute(shade, 3));
  room.add(new Mesh(walls, new MeshBasicMaterial({ vertexColors: true, side: BackSide })));
  const light = (w: number, h: number, x: number, y: number, z: number, power: number, tint = "#ffffff") => {
    const box = at(new Mesh(new BoxGeometry(w, h, 0.1), new MeshBasicMaterial({ color: new Color(tint).multiplyScalar(power) })), x, y, z);
    box.lookAt(0, 0, 0);
    room.add(box);
  };
  light(6, 12, -11, 5, 4, 5);
  light(1.4, 13, 10, 5, 7, 7);
  light(14, 5, 0, 13, 1, 3);
  light(3, 6, 12, 3, -7, 3);
  light(22, 1, 0, -2.6, -14, 1.2);
  const generator = new PMREMGenerator(renderer);
  const { texture } = generator.fromScene(room, 0.03);
  generator.dispose();
  return texture;
}

export function cloche() {
  const group = new Group();
  const metal = silver();
  const shell: [number, number][] = [];
  for (let i = 0; i <= 40; i++) {
    const t = (i / 40) * (Math.PI / 2);
    shell.push([Math.sin(t) ** 0.94 * 1.72, 0.12 + Math.cos(t) ** 0.9 * 1.62]);
  }
  group.add(turned(shell, metal, false));
  group.add(turned([[1.71, 0.16], [1.77, 0.15], [1.83, 0.1], [1.85, 0.04], [1.8, 0], [1.72, 0.03], [1.7, 0.12]], metal));
  group.add(turned([[0, 1.72], [0.26, 1.735], [0.27, 1.775], [0.13, 1.8], [0.075, 1.86], [0.075, 1.93], [0.15, 1.97], [0.215, 2.06], [0.2, 2.17], [0.11, 2.245], [0, 2.262]], metal));
  return group;
}

export function tray() {
  return turned([[0, 0.02], [1.5, 0.02], [1.95, 0.03], [2.1, 0.09], [2.32, 0.13], [2.36, 0.11], [2.34, 0.08], [2.1, 0.03], [1.9, -0.04], [0, -0.05]], silver());
}

export function coffee() {
  const group = new Group();
  const white = porcelain();
  group.add(turned([[0, 0.05], [0.42, 0.05], [0.5, 0.07], [0.92, 0.17], [0.96, 0.17], [0.93, 0.14], [0.5, 0.02], [0, 0.01]], white));
  group.add(turned([[0, 0.09], [0.28, 0.09], [0.31, 0.13], [0.48, 0.3], [0.58, 0.56], [0.61, 0.79], [0.635, 0.8], [0.605, 0.8], [0.555, 0.56], [0.45, 0.32], [0.2, 0.18], [0, 0.17]], white));
  const drink = at(new Mesh(new CircleGeometry(0.592, 64), new MeshPhysicalMaterial({ color: "#8a5a34", roughness: 0.5, envMapIntensity: 0.35 })), 0, 0.715);
  drink.rotation.x = -Math.PI / 2;
  const core = at(new Mesh(new CircleGeometry(0.47, 64), new MeshPhysicalMaterial({ color: "#30170b", roughness: 0.2, envMapIntensity: 0.3 })), 0, 0.717);
  core.rotation.x = -Math.PI / 2;
  const handle = new CatmullRomCurve3([[0.57, 0.66], [0.76, 0.7], [0.9, 0.58], [0.84, 0.4], [0.66, 0.31], [0.47, 0.33]].map(([x, y]) => new Vector3(x, y, 0)));
  group.add(drink, core, new Mesh(new TubeGeometry(handle, 48, 0.047, 16), white));
  return group;
}

const glass = () => new MeshPhysicalMaterial({ color: "#ffffff", roughness: 0.02, transparent: true, opacity: 0.22, clearcoat: 1, side: DoubleSide, envMapIntensity: 1.6 });

export function dessert() {
  const group = new Group();
  group.add(turned([[0, 0.02], [0.48, 0.03], [0.5, 0.06], [0.2, 0.1], [0.07, 0.2], [0.065, 0.55], [0.14, 0.66], [0.5, 0.8], [0.76, 1.06], [0.83, 1.3]], glass()));
  const scoop = (color: string, x: number, y: number, z: number, r = 0.34) => {
    const ball = at(new Mesh(new SphereGeometry(r, 48, 32), matt(color, 0.75)), x, y, z);
    const { position } = ball.geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      const [a, b, c] = [position.getX(i), position.getY(i), position.getZ(i)];
      const bump = 1 + 0.02 * Math.sin(a * 33 + c * 9) * Math.sin(b * 29 - a * 11) + 0.016 * Math.sin(c * 57 + b * 23) * Math.sin(a * 61 - c * 19) + 0.012 * Math.sin(b * 97 + a * 71 + c * 83);
      position.setXYZ(i, a * bump, b * bump, c * bump);
    }
    ball.geometry.computeVertexNormals();
    return ball;
  };
  group.add(scoop("#f4e8d2", -0.3, 1.18, 0.12), scoop("#5c3524", 0.31, 1.18, 0.08), scoop("#e9d9c0", 0, 1.2, -0.28), scoop("#fbf5ea", 0.02, 1.6, 0.05));
  const cherry = at(new Mesh(new SphereGeometry(0.115, 32, 24), new MeshPhysicalMaterial({ color: "#6d0f1c", roughness: 0.15, clearcoat: 1 })), 0.02, 2.0, 0.06);
  const stem = new Mesh(new TubeGeometry(new CatmullRomCurve3([new Vector3(0.02, 2.08, 0.06), new Vector3(0.06, 2.26, 0.05), new Vector3(0.18, 2.4, 0.04)]), 16, 0.012, 8), matt("#3e4a24"));
  group.add(cherry, stem);
  return group;
}

export function mainCourse() {
  const group = new Group();
  group.add(turned([[0, 0.06], [1.05, 0.06], [1.2, 0.09], [1.72, 0.22], [1.77, 0.22], [1.74, 0.18], [1.2, 0.03], [1, 0], [0, 0]], porcelain()));
  const pasta = [matt("#e6b85c", 0.45), matt("#dca94a", 0.45), matt("#efc878", 0.45)];
  for (let i = 0; i < 46; i++) {
    const level = i / 46, wide = 0.78 * (1 - level * 0.72) + 0.05 * Math.sin(i * 2.3);
    const strand = Array.from({ length: 26 }, (_, k) => {
      const angle = (k / 25) * Math.PI * 2.6 + i * 1.9;
      const reach = wide * (1 + 0.09 * Math.sin(k * 1.7 + i * 3.1)) - k * 0.004;
      return new Vector3(Math.cos(angle) * reach, 0.13 + level * 0.62 + 0.045 * Math.sin(k * 1.3 + i * 1.7), Math.sin(angle) * reach);
    });
    group.add(new Mesh(new TubeGeometry(new CatmullRomCurve3(strand), 90, 0.032, 8), pasta[i % 3]));
  }
  for (const [x, y, z, r] of [[0.34, 0.66, 0.42, 0.14], [-0.42, 0.5, 0.5, 0.13], [0.62, 0.34, 0.5, 0.12]]) group.add(at(new Mesh(new SphereGeometry(r, 32, 24), new MeshPhysicalMaterial({ color: "#a1261a", roughness: 0.22, clearcoat: 0.8 })), x, y, z));
  for (const [x, turn, tip] of [[-0.1, 0.5, 0.5], [0.1, -0.7, -0.45], [0, 2.4, 0.3]]) {
    const leaf = at(new Mesh(new SphereGeometry(0.2, 32, 16), matt("#3f6b32", 0.45)), x, 0.87, 0.02);
    leaf.scale.set(1.15, 0.14, 0.58);
    leaf.rotation.set(0.35, turn, tip);
    group.add(leaf);
  }
  return group;
}

export function dinnerForTwo() {
  const group = new Group();
  for (const [x, z] of [[-1.5, -0.5], [1.5, 0.5]]) {
    const set = new Group();
    const dome = cloche();
    dome.position.y = 0.1;
    set.add(tray(), dome);
    set.position.set(x, 0, z);
    group.add(set);
  }
  return group;
}
