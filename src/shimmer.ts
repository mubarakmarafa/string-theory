/// <reference types="@webgpu/types" />
import { knots } from "./budget.mjs";
import type { Point } from "./model";

// Small overlapping pools of light, with two pinpricks that travel the rim.
// Max blending keeps a tight curl as quiet as a straight stretch of thread.
const shader = `
struct Frame {
  size: f32,
  time: f32,
  energy: f32,
  pad: f32,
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
  var p: vec2f;
  var radius: f32;
  var tint: vec4f;
  if (i < n) {
    let u = f32(i) / f32(n-1);
    let ripple = 0.5 + 0.5 * cos(u * 9.0 - frame.time * 3.2);
    let edge = smoothstep(0.0, 0.15, min(u, 1.0-u));
    p = frame.path[i].xy;
    radius = 13.0 + ripple * 4.0 + 9.0 * e;
    let color = mix(vec3f(0.62, 0.32, 1.0), vec3f(0.31, 0.65, 1.0), ripple);
    tint = vec4f(color, edge * (0.072 + 0.032 * ripple + 0.108 * e));
  } else {
    let side = f32(i-n);
    let u = fract(frame.time * 0.46 + side * 0.5);
    let f = u * f32(n-1);
    let k = min(u32(f), n-2);
    let a = frame.path[k].xy;
    let b = frame.path[k+1].xy;
    let normal = vec2f(a.y-b.y, b.x-a.x) / max(0.01, distance(a,b));
    p = mix(a, b, fract(f)) + normal * (1.0-2.0*side) * (5.0+5.0*e);
    radius = 1.9 + e * 1.3;
    tint = vec4f(0.52, 0.38, 1.0, sin(u * 3.14159) * (0.25 + 0.35*e));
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
type Draw = (points: Point[], t: number, energy: number) => void;

export function createShimmer(canvas: HTMLCanvasElement) {
  let disposed = false;
  let render: Draw | undefined;
  let release: (() => void) | undefined;
  canvas.hidden = true;
  function dispose() {
    if (disposed) return;
    disposed = true;
    render = undefined;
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
    release = () => {
      ctx.unconfigure();
      gpu.dispose();
    };
    const data = new Float32Array(4 + knots * 4);
    const buffer = device.createBuffer({
      size: data.byteLength,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    const group = device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer } }],
    });
    canvas.dataset.engine = "vgpu";
    render = (points, t, energy) => {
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
      data[0] = size;
      data[1] = t * 0.001;
      data[2] = energy;
      for (let i = 0; i < knots; i++) {
        data[4 + i * 4] = points[i].x - x;
        data[5 + i * 4] = points[i].y - y;
      }
      device.queue.writeBuffer(buffer, 0, data);
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginRenderPass({
        colorAttachments: [
          {
            view: ctx.getCurrentTexture().createView(),
            loadOp: "clear",
            storeOp: "store",
            clearValue: [0, 0, 0, 0],
          },
        ],
      });
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, group);
      pass.draw(6, knots + 2);
      pass.end();
      device.queue.submit([encoder.finish()]);
      if (canvas.hidden) canvas.hidden = false;
    };
  }
  if (navigator.gpu && !matchMedia("(prefers-reduced-motion: reduce)").matches)
    void mount().catch(dispose);

  const draw: Draw = (points, t, energy) => {
    if (!render) return;
    if (points.length !== knots) {
      if (!canvas.hidden) canvas.hidden = true;
      return;
    }
    try {
      render(points, t, energy);
    } catch {
      // Losing this optional layer must never interrupt the drawing loop.
      dispose();
    }
  };
  return { draw, dispose };
}
