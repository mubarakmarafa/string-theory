/// <reference types="@webgpu/types" />
import { knots } from "./budget.mjs";
import { arrivalDuration } from "./turnProgress";
import type { Point } from "./model";

// Small overlapping pools of light, with two pinpricks that travel the rim.
// Max blending keeps a tight curl as quiet as a straight stretch of thread.
const shader = `
struct Frame {
  size: vec2f,
  time: f32,
  energy: f32,
  accent: vec4f,
  path: array<vec4f, ${knots}>,
}
@group(0) @binding(0) var<uniform> frame: Frame;
struct Light {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
  @location(1) tint: vec4f,
}
@vertex fn vertex(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Light {
  let quad = array<vec2f, 6>(vec2f(-1,-1), vec2f(1,-1), vec2f(-1,1),
                              vec2f(-1,1), vec2f(1,-1), vec2f(1,1));
  let uv = quad[v];
  let e = frame.energy;
  let n = ${knots}u;
  let strength = frame.accent.a;
  let hue = mix(vec3f(1.0), frame.accent.rgb, min(1.0, strength * 2.5));
  var p: vec2f;
  var radius: f32;
  var tint: vec4f;
  if (i < n) {
    let u = f32(i) / f32(n-1);
    let ripple = 0.5 + 0.5 * cos(u * 9.0 - frame.time * 3.2);
    let edge = smoothstep(0.0, 0.15, min(u, 1.0-u));
    p = frame.path[i].xy;
    radius = 13.0 + ripple * 4.0 + 9.0 * e + 6.0 * strength;
    tint = vec4f(hue, edge * (0.032 + 0.014 * ripple + 0.064 * e + 0.14 * strength));
  } else if (i < n+2u) {
    let side = f32(i-n);
    let u = fract(frame.time * 0.46 + side * 0.5);
    let f = u * f32(n-1);
    let k = min(u32(f), n-2);
    let a = frame.path[k].xy;
    let b = frame.path[k+1].xy;
    let normal = vec2f(a.y-b.y, b.x-a.x) / max(0.01, distance(a,b));
    p = mix(a, b, fract(f)) + normal * (1.0-2.0*side) * (5.0+5.0*e);
    radius = 1.9 + e * 1.3;
    tint = vec4f(hue, sin(u * 3.14159) * (0.16 + 0.22*e + 0.18*strength));
  } else {
    // Two loose strands leave the spine and come back to it. Fade along
    // the path so they never draw a second outline around a selection.
    let k = (i - n - 2u) % n;
    let side = select(1.0, -1.0, i >= 2u*n+2u);
    let a = frame.path[max(1u,k)-1u].xy;
    let b = frame.path[min(n-1u,k+1u)].xy;
    let normal = vec2f(a.y-b.y, b.x-a.x) / max(0.01, distance(a,b));
    let u = f32(k)/f32(n-1u);
    let edge = sin(u * 3.14159);
    let sweep = sin(7.0*u - 5.3*frame.time + 0.6*side);
    let curl = 3.0 + 4.0 * sweep;
    p = frame.path[k].xy + edge * side * normal * curl;
    radius = clamp(distance(a,b)*0.65,1.7,4.5);
    tint = vec4f(frame.accent.rgb, strength * edge * (0.42 + 0.25*sweep));
  }
  let clip = ((p + uv * radius) / frame.size - 0.5) * vec2f(2,-2);
  return Light(vec4f(clip,0,1), uv, tint);
}
@fragment fn fragment(light: Light) -> @location(0) vec4f {
  let alpha = light.tint.a * max(0.0, exp(-5.0 * dot(light.uv, light.uv)) - 0.007);
  return vec4f(light.tint.rgb * alpha, alpha);
}
`;

// A fixed tile follows the thread in viewport pixels. The longest orbit
// segment is 320px. Leave space for audio displacement and light on both sides.
const tile = 400;
type Draw = (points: Point[], t: number, energy: number, cue?: number) => void;
type Transfer = (target: HTMLCanvasElement | null, t: number) => void;

export function createShimmer(canvas: HTMLCanvasElement) {
  let disposed = false;
  let render: Draw | undefined;
  let transfer: Transfer | undefined;
  let release: (() => void) | undefined;
  canvas.hidden = true;
  function dispose() {
    if (disposed) return;
    disposed = true;
    render = undefined;
    transfer = undefined;
    canvas.hidden = true;
    delete canvas.dataset.engine;
    release?.();
  }
  async function mount() {
    const { init } = await import("vgpu");
    if (disposed) return;
    const gpu = await init({ powerPreference: "low-power" });
    if (disposed) return gpu.dispose();
    release = () => gpu.dispose();
    gpu.onError(dispose);
    void gpu.lost.then(dispose);
    const device = gpu.gpu;
    const format = navigator.gpu.getPreferredCanvasFormat();
    const module = device.createShaderModule({ code: shader });
    const max: GPUBlendComponent = {
      srcFactor: "one",
      dstFactor: "one",
      operation: "max",
    };
    const pipeline = await device.createRenderPipelineAsync({
      layout: "auto",
      vertex: { module, entryPoint: "vertex" },
      fragment: {
        module,
        entryPoint: "fragment",
        targets: [{ format, blend: { color: max, alpha: max } }],
      },
    });
    if (disposed) return;
    const ctx = canvas.getContext("webgpu");
    if (!ctx) return dispose();
    canvas.width = canvas.height = tile;
    canvas.style.transformOrigin = "top left";
    ctx.configure({ device, format, alphaMode: "premultiplied" });
    let badge: GPUCanvasContext | null = null;
    let start = 0;
    function unbind() {
      if (!badge) return;
      delete (badge.canvas as HTMLCanvasElement).dataset.engine;
      badge.unconfigure();
      badge = null;
    }
    release = () => {
      unbind();
      ctx.unconfigure();
      gpu.dispose();
    };
    const data = new Float32Array(8 + knots * 4);
    const buffer = device.createBuffer({
      size: data.byteLength,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    const group = device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer } }],
    });
    canvas.dataset.engine = "vgpu";
    function submit(target: GPUCanvasContext) {
      device.queue.writeBuffer(buffer, 0, data);
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginRenderPass({
        colorAttachments: [
          {
            view: target.getCurrentTexture().createView(),
            loadOp: "clear",
            storeOp: "store",
            clearValue: [0, 0, 0, 0],
          },
        ],
      });
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, group);
      pass.draw(6, 2 + (data[7] ? knots * 3 : knots));
      pass.end();
      device.queue.submit([encoder.finish()]);
    }
    // The two marks in the toolbar share the strand's device, pipeline
    // and small uniform buffer. No second renderer or animation loop.
    transfer = (surface, t) => {
      if (surface !== (badge?.canvas ?? null)) {
        unbind();
        if (!surface) return;
        badge = surface.getContext("webgpu");
        if (!badge) return;
        badge.configure({ device, format, alphaMode: "premultiplied" });
        surface.dataset.engine = "vgpu";
        start = t;
      }
      if (!surface || !badge || surface.hidden) return;
      const saved = surface.dataset.step === "applied";
      const elapsed = (t - start) / arrivalDuration;
      if (saved && elapsed >= 1) {
        surface.hidden = true;
        return;
      }
      data[0] = 108;
      data[1] = 40;
      data[2] = (t - start) * 0.001;
      data[3] = 0;
      data.set(saved ? [0.36, 1, 0.72] : [0.47, 0.77, 1], 4);
      data[7] = saved ? Math.sin(Math.pow(elapsed, 0.65) * Math.PI) : 0.48;
      for (let i = 0; i < knots; i++) {
        data[8 + i * 4] = 32 + (37 * i) / (knots - 1);
        data[9 + i * 4] = 20;
      }
      submit(badge);
    };
    render = (points, t, energy, cue = 0) => {
      let left = Infinity,
        top = Infinity,
        right = -Infinity,
        bottom = -Infinity;
      for (const { x, y } of points) {
        left = Math.min(left, x);
        top = Math.min(top, y);
        right = Math.max(right, x);
        bottom = Math.max(bottom, y);
      }
      // A fast pickup or return can briefly span more than the tile.
      const size = Math.max(tile, right - left + 56, bottom - top + 56);
      const x = Math.floor((left + right - size) / 2);
      const y = Math.floor((top + bottom - size) / 2);
      canvas.style.transform = `translate3d(${x}px,${y}px,0) scale(${size / tile})`;
      data[0] = data[1] = size;
      data[2] = t * 0.001;
      data[3] = energy;
      // The board tile blends by difference. Complement these two hues
      // so the glow reads blue and mint against the light canvas.
      if (cue) data.set(cue > 0 ? [1, 0.13, 0.55] : [0.95, 0.55, 0.05], 4);
      data[7] = Math.abs(cue);
      for (let i = 0; i < knots; i++) {
        data[8 + i * 4] = points[i].x - x;
        data[9 + i * 4] = points[i].y - y;
      }
      submit(ctx);
      if (canvas.hidden) canvas.hidden = false;
    };
  }
  if (navigator.gpu && !matchMedia("(prefers-reduced-motion: reduce)").matches)
    void mount().catch(dispose);

  const draw: Draw = (points, t, energy, cue) => {
    if (!render) return;
    if (points.length !== knots) {
      if (!canvas.hidden) canvas.hidden = true;
      return;
    }
    try {
      render(points, t, energy, cue);
    } catch {
      // Losing this optional layer must never interrupt the drawing loop.
      dispose();
    }
  };
  const signal: Transfer = (surface, t) => {
    try {
      transfer?.(surface, t);
    } catch {
      dispose();
    }
  };
  return { draw, signal, dispose };
}
