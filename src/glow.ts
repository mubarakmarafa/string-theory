/// <reference types="@webgpu/types" />
import { init } from "vgpu";
export async function mount(canvas: HTMLCanvasElement) {
  const gpu = await init();
  const device = gpu.gpu,
    ctx = canvas.getContext("webgpu")!;
  const format = navigator.gpu.getPreferredCanvasFormat();
  ctx.configure({ device, format, alphaMode: "premultiplied" });
  const module = device.createShaderModule({
    code: `
 @group(0) @binding(0) var<uniform> time:f32;
 @vertex fn vertex(@builtin(vertex_index) index:u32) -> @builtin(position) vec4f {
 let p=array<vec2f,3>(vec2f(-1,-1),vec2f(3,-1),vec2f(-1,3));
 return vec4f(p[index],0,1);
 }
 @fragment fn fragment(@builtin(position) pos:vec4f) -> @location(0) vec4f{
 let uv=pos.xy/96.-1.;
 let d=length(uv);
 let phase=sin(atan2(uv.y,uv.x)*3.+time*5.);
 let a=exp(-pow(abs(d-0.46-0.04*phase)*5.,2.0))*(0.34+phase*0.09);
 return vec4f(vec3f(0.40+0.15*phase,0.24,1.)*a,a);
 }`,
  });
  const pipeline = await device.createRenderPipelineAsync({
    layout: "auto",
    vertex: { module, entryPoint: "vertex" },
    fragment: { module, entryPoint: "fragment", targets: [{ format }] },
  });
  const buffer = device.createBuffer({
    size: 4,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  const bind = device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [{ binding: 0, resource: { buffer } }],
  });
  return {
    dispose: () => gpu.dispose(),
    draw(t: number) {
      device.queue.writeBuffer(buffer, 0, new Float32Array([t]));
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
      pass.setBindGroup(0, bind);
      pass.draw(3);
      pass.end();
      device.queue.submit([encoder.finish()]);
    },
  };
}
