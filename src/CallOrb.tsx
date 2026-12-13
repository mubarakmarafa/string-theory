import { useEffect, useRef } from "react";
import "./call-orb.css";

const vertex = `#version 300 es
out vec2 p;
void main() {
  p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  gl_Position = vec4(p, 0.0, 1.0);
}
`;

// A fixed light catches the rim. Inside the sphere, the folds in a reflected
// strip of light travel with the voice, brightening and widening on vowels.
const fragment = `#version 300 es
precision highp float;
in vec2 p;
uniform vec2 voice;
out vec4 color;
float haze(float v) { return exp(-v * v); }
void main() {
  float t = voice.x, energy = voice.y;
  vec2 q = p / (0.84 + 0.115 * energy);
  float r = length(q);
  float edge = fwidth(r);
  float a = 1.0 - smoothstep(1.0 - edge, 1.0 + edge, r);
  if (a == 0.0) { color = vec4(0.0); return; }
  float z = sqrt(max(0.0, 1.0 - r * r));
  vec3 n = vec3(q, z);
  vec2 uv = mat2(0.85, -0.53, 0.53, 0.85) * q;
  float bend = sin(3.7 * uv.x - 1.75 * z + 0.94 * t) +
               0.45 * sin(6.0 * uv.y + 2.5 * uv.x - 1.33 * t);
  float fold = uv.y + (0.25 + 0.16 * energy) * bend + 0.31 * z;
  float light = 0.20 + 0.23 * q.y + 0.21 * z;
  light += (0.42 + 0.19 * energy) * haze((fold - 0.22) * (3.8 - energy));
  light -= 0.25 * haze((fold + 0.14) * 6.0);
  light += 0.38 * haze((fold + 0.58) * 4.4);
  light += 0.27 * haze((fold - 0.08) * 18.0);
  light += 0.43 * pow(max(0.0, dot(n, vec3(-0.47, 0.59, 0.65))), 14.0);
  light = mix(light, 0.83 - 0.16 * q.x, pow(1.0 - z, 1.9));
  vec3 grain = fract(gl_FragCoord.xyx * vec3(0.1031, 0.1027, 0.0973));
  grain += dot(grain, grain.yzx + 33.33);
  float frost = fract((grain.x + grain.y) * grain.z);
  light += 0.10 * (frost - 0.5);
  color = vec4(vec3(clamp(light, 0.075, 1.0)) * a, a);
}
`;

function silver(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    antialias: false,
    depth: false,
    powerPreference: "low-power",
  });
  const program = gl?.createProgram();
  if (!gl || !program) return null;
  for (const stage of [gl.VERTEX_SHADER, gl.FRAGMENT_SHADER]) {
    const shader = gl.createShader(stage);
    if (!shader) {
      gl.deleteProgram(program);
      return null;
    }
    gl.shaderSource(shader, stage === gl.VERTEX_SHADER ? vertex : fragment);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }
  gl.useProgram(program);
  const voice = gl.getUniformLocation(program, "voice");
  return {
    draw(time: number, energy: number) {
      gl.uniform2f(voice, time, energy);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      gl.useProgram(null);
      gl.deleteProgram(program);
      if (!canvas.isConnected)
        gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}

type Props = {
  level: { readonly current: number };
  speaking: { readonly current: boolean };
};

export function CallOrb({ level, speaking }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const orb = canvas.parentElement!;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let surface: ReturnType<typeof silver> | undefined;
    let visible = typeof IntersectionObserver === "undefined";
    let energy = 0;
    let phase = 0;
    let previous = 0;
    let frame = 0;
    let timer = 0;
    let repaint = true;
    let disposed = false;

    function tick(now: number) {
      if (disposed || document.hidden || !visible) return;
      const talking = speaking.current;
      const still = reduced.matches;
      const dt = Math.min(0.08, (now - previous) / 1000);
      previous = now;

      const changed = still
        ? energy !== Number(talking)
        : talking || energy > 0;
      if (repaint || changed) {
        if (still) {
          energy = talking ? 1 : 0;
        } else {
          // Some playback devices can't expose a meter. Keep a little motion
          // for the duration of the reply, even between measured syllables.
          const sample = talking
            ? Math.min(1, Math.max(0, level.current || 0))
            : 0;
          const target = talking ? 0.23 + 0.77 * sample : 0;
          energy +=
            (target - energy) *
            (1 - Math.exp(-dt * (target > energy ? 30 : 12)));
          if (!talking && energy < 0.008) energy = 0;
          phase += dt * energy * 3.8;
          if (surface === undefined) {
            try {
              surface = silver(canvas);
            } catch {
              surface = null;
            }
          }
        }

        if (!still && surface) {
          surface.draw(phase, energy);
          if (repaint) orb.dataset.gpu = "";
        } else {
          if (repaint) delete orb.dataset.gpu;
          orb.style.setProperty("--call-energy", energy.toFixed(2));
        }
        repaint = false;
      }

      // The audio refs don't cause React renders. Sleep between checks when
      // listening, drawing nothing until the next answer starts.
      if (!still && (talking || energy > 0)) {
        frame = requestAnimationFrame(tick);
      } else {
        timer = window.setTimeout(() => tick(performance.now()), 80);
      }
    }

    function pause() {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    }
    function wake() {
      pause();
      repaint = true;
      tick(performance.now());
    }
    function lost(event: Event) {
      event.preventDefault();
      surface = null;
      wake();
    }
    function restored() {
      surface = undefined;
      wake();
    }
    const observer = visible
      ? undefined
      : new IntersectionObserver(([entry]) => {
          visible = entry.isIntersecting;
          wake();
        });
    observer?.observe(orb);
    document.addEventListener("visibilitychange", wake);
    reduced.addEventListener("change", wake);
    canvas.addEventListener("webglcontextlost", lost);
    canvas.addEventListener("webglcontextrestored", restored);
    wake();
    return () => {
      disposed = true;
      pause();
      observer?.disconnect();
      document.removeEventListener("visibilitychange", wake);
      reduced.removeEventListener("change", wake);
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", restored);
      surface?.dispose();
    };
  }, [level, speaking]);

  return (
    <span className="call-orb" aria-hidden="true">
      <canvas ref={ref} width={108} height={108} />
    </span>
  );
}
