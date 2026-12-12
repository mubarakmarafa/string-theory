import { useEffect, useRef } from "react";
import { type Phase } from "./model";

// A loose winding around a sphere. Rotate in depth, then sort back to front
// so each strand passes in and out of the knot.
export function Orb({
  phase,
  listening,
}: {
  phase: Phase;
  listening: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null),
    halo = useRef<HTMLCanvasElement>(null);
  const mode = useRef(phase);
  mode.current = phase;
  useEffect(() => {
    const c = ref.current!,
      g = c.getContext("2d")!;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0,
      last = 0,
      t = 0,
      alive = true;
    let glow: ((t: number) => void) | undefined,
      dispose: (() => void) | undefined;
    if (navigator.gpu && !still)
      import("./glow")
        .then(async (m) => {
          const shader = await m.mount(halo.current!);
          if (!alive) return shader.dispose();
          glow = shader.draw;
          dispose = shader.dispose;
        })
        .catch(() => {
          /* The winding is visible without the light pass. */
        });
    g.setTransform(3, 0, 0, 3, 144, 144);
    function draw(now: number) {
      if (!still) raf = requestAnimationFrame(draw);
      if (now - last < 32 && last) return;
      t +=
        Math.min(now - last, 60) *
        0.00025 *
        (mode.current === "working" ? 6 : 1);
      last = now;
      g.clearRect(-48, -48, 96, 96);
      const paths = [];
      for (let i = 0; i < 34; i++) {
        const a = i * 2.39996 + t,
          b = i * 0.69 + 0.25 * Math.sin(t * 2 + i),
          r = 25 + Math.sin(i * 2 + t * 3) * 2.8;
        const spin = t * 0.45 + i * 0.13;
        const points = Array.from({ length: 65 }, (_, k) => {
          const theta = (k * Math.PI) / 32;
          const x = Math.cos(theta) * r,
            y = Math.sin(theta) * r * Math.sin(b),
            z = Math.sin(theta) * r * Math.cos(b);
          const u = x * Math.cos(a) - y * Math.sin(a),
            v = y * Math.cos(a) + x * Math.sin(a);
          return [
            u,
            v * Math.cos(spin) - z * Math.sin(spin),
            v * Math.sin(spin) + z * Math.cos(spin),
          ];
        });
        for (let j = 0; j < 64; j += 4)
          paths.push({ i, z: points[j + 2][2], pts: points.slice(j, j + 5) });
      }
      g.lineCap = "round";
      for (const { i, z, pts } of paths.sort((a, b) => a.z - b.z)) {
        g.beginPath();
        pts.forEach(([x, y], j) => (j ? g.lineTo(x, y) : g.moveTo(x, y)));
        g.strokeStyle = `hsl(${246 + 18 * Math.sin(i * 3.8 + t) + z * 0.38} 96% ${45 + z * 0.86 + 11 * Math.sin(i * 2 + t * 3)}%)`;
        g.lineWidth = 1.35 + 0.25 * Math.sin(i);
        g.stroke();
      }
      glow?.(t);
    }
    draw(performance.now());
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      dispose?.();
    };
  }, []);
  return (
    <span className={"ball " + phase + (listening ? " listening" : "")}>
      <canvas ref={halo} width={192} height={192} />
      <canvas ref={ref} width={288} height={288} />
    </span>
  );
}
