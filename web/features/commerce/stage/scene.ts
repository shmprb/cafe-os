import { AdditiveBlending, ACESFilmicToneMapping, CanvasTexture, CircleGeometry, Euler, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, PointLight, Scene, Sprite, SpriteMaterial, WebGLRenderer, type BufferGeometry, type Material } from "three";
import { cloche, coffee, studio, tray } from "./objects";

function soft(inner: string, outer: string) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const paint = canvas.getContext("2d")!;
  const fade = paint.createRadialGradient(64, 64, 0, 64, 64, 64);
  fade.addColorStop(0, inner);
  fade.addColorStop(1, outer);
  paint.fillStyle = fade;
  paint.fillRect(0, 0, 128, 128);
  return new CanvasTexture(canvas);
}

// The cup shows once the dome is this far up. It steams for a few seconds, the last ones fading, and then nothing moves.
const open = 0.55, steaming = 7000, fading = 3000;

/** The dome on its tray. `lift` runs from 0 (closed) to 1 (open); `light` moves the reflections, 0 to 1. */
export function stage(canvas: HTMLCanvasElement) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const scene = new Scene();
  scene.environment = studio(renderer);
  const camera = new PerspectiveCamera(26, 1, 0.1, 60);

  // The set stands on dark polished stone: the same objects again, upside down and dimmed.
  const real = new Group();
  const domes = [cloche(), cloche()];
  const cup = coffee();
  cup.scale.setScalar(1.12);
  cup.rotation.y = -0.5;
  cup.position.y = 0.03;
  real.add(tray(), cup, domes[0]);
  const mirror = new Group();
  mirror.add(tray(), domes[1]);
  mirror.scale.y = -1;
  mirror.position.y = -0.1;
  const stone = new Mesh(new CircleGeometry(6, 64), new MeshBasicMaterial({ color: "#000000", transparent: true, opacity: 0.8, depthWrite: false }));
  stone.rotation.x = -Math.PI / 2;
  stone.position.y = -0.06;
  stone.material.alphaMap = soft("#fff", "#000");
  scene.add(real, mirror, stone);

  const warm = new PointLight("#ffd9a0", 0, 9, 1.6);
  warm.position.set(0, 1.9, 0.9);
  scene.add(warm);
  const haze = soft("rgba(255,255,255,.55)", "rgba(255,255,255,0)");
  const steam = Array.from({ length: 7 }, () => new Sprite(new SpriteMaterial({ map: haze, transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending })));
  scene.add(...steam);

  let goal = 0, lift = 0, speed = 0, light = 0.5, glow = 0.5, frame = 0, last = 0, dry = 0, seen = true;

  function draw(now: number) {
    frame = 0;
    const dt = Math.min(0.033, (now - last) / 1000 || 0.016);
    last = now;
    speed += ((goal - lift) * 26 - speed * 7.2) * dt;
    lift += speed * dt;
    glow += (light - glow) * Math.min(1, dt * 5);
    for (const dome of domes) {
      dome.position.set(lift * 0.42, 0.1 + lift * 1.62, 0);
      dome.rotation.z = -lift * 0.3;
    }
    warm.intensity = Math.max(0, lift) * 16;
    scene.environmentRotation = new Euler(0, (glow - 0.5) * 1.5, 0);
    const vapour = Math.min(1, Math.max(0, (lift - open) / (1 - open))) * Math.min(1, Math.max(0, (dry - now) / fading));
    steam.forEach((puff, i) => {
      const t = (now / 3400 + i / steam.length) % 1;
      puff.position.set(-0.05 + Math.sin(t * 6 + i * 2) * 0.13 * (0.4 + t), 0.9 + t * 1.35, 0.1);
      puff.scale.setScalar(0.28 + t * 0.6);
      puff.material.opacity = vapour * Math.sin(t * Math.PI) * 0.16;
    });
    renderer.render(scene, camera);
    const moving = Math.abs(goal - lift) > 0.0005 || Math.abs(speed) > 0.0005 || Math.abs(light - glow) > 0.001 || vapour > 0;
    if (moving && seen) frame = requestAnimationFrame(draw);
  }
  const wake = () => { if (!frame && seen) { last = performance.now(); frame = requestAnimationFrame(draw); } };

  const size = new ResizeObserver(([entry]) => {
    const { width, height } = entry.contentRect;
    if (!width || !height) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // Keep the whole tray in frame whatever the shape of the box.
    const back = Math.max(12.2, 12.6 / camera.aspect);
    camera.position.set(0, 1.95 + back * 0.12, back);
    camera.lookAt(0, 1.85, 0);
    camera.updateProjectionMatrix();
    wake();
  });
  size.observe(canvas);
  const watch = new IntersectionObserver(([entry]) => { seen = entry.isIntersecting; if (seen) wake(); });
  watch.observe(canvas);

  return {
    lift(value: number) {
      if (value > open && goal <= open) dry = performance.now() + steaming;
      goal = value;
      wake();
    },
    light(value: number) { light = value; wake(); },
    end() {
      cancelAnimationFrame(frame);
      size.disconnect();
      watch.disconnect();
      scene.traverse((object) => {
        const { geometry, material } = object as { geometry?: BufferGeometry; material?: Material };
        geometry?.dispose();
        material?.dispose();
      });
      stone.material.alphaMap?.dispose();
      haze.dispose();
      scene.environment?.dispose();
      renderer.dispose();
    },
  };
}
