import assert from "node:assert/strict";
import test from "node:test";
import { compileControl } from "../server/control.mjs";

test("a single dial can drive multiple image settings with a nonlinear curve", async () => {
  const rows = await compileControl(
    `
    const progress = amount / 100;
    return {warmth: 2 * amount - 100, brightness: progress ** 2 * 40,
      saturation: Math.sin(progress * Math.PI) * 25, contrast: -amount/3};
  `,
    "image",
  );
  assert.equal(rows.length, 101);
  assert.deepEqual(rows[50], {
    warmth: 0,
    brightness: 10,
    saturation: 25,
    contrast: -16.6667,
  });
  assert.equal(rows[0].warmth, -100);
  assert.equal(rows[100].warmth, 100);
  assert.ok(Buffer.byteLength(JSON.stringify(rows)) <= 28000);
});

test("a sound control may span rate, level and trim from the start", async () => {
  const rows = await compileControl(
    `
    const rate = 0.65 + 0.85 * (amount / 100);
    return { rate, volume: amount / 100, start: 2 - amount / 50 };
  `,
    "sound",
  );
  assert.equal(rows.length, 101);
  assert.deepEqual(rows[0], { rate: 0.65, volume: 0, start: 2 });
  assert.deepEqual(rows[100], { rate: 1.5, volume: 1, start: 0 });
});

test("every step must have the same nonempty set of finite, in-range settings", async () => {
  for (const code of [
    "return {};",
    "return 1;",
    "return [{contrast: 2}];",
    "return amount === 61 ? {warmth:1} : {saturation:2};",
    "return {warmth: amount === 11 ? 101 : 0};",
    "return {warmth:-100.000001};",
    "return {brightness:Infinity};",
    "return {contrast:0/0};",
    "return {saturation:'30'};",
    "return {warmth:true};",
    "return {volume:0.2};",
    "return {warmth:10, extra:undefined};",
    "return {warmth:10, toJSON(){return {warmth:1}}};",
    "return {warmth:10, [Symbol('extra')]:0};",
    "return {warmth:10, constructor:1};",
  ])
    await assert.rejects(compileControl(code, "image"));
  for (const code of [
    "return {start:2.00001};",
    "return {start:-1};",
    "return {volume:1.01};",
    "return {volume:-0.01};",
    "return {rate:0.64};",
    "return {rate:1.51};",
    "return {warmth:0};",
  ])
    await assert.rejects(compileControl(code, "sound"));
  await assert.rejects(compileControl("return {warmth:0};", "other"));
});

test("the guest has no host APIs, module loading or state from another program", async () => {
  for (const code of [
    "return {warmth:process.pid};",
    "fetch('https://example.invalid'); return {warmth:0};",
    "require('node:fs'); return {warmth:0};",
    "import('node:fs'); return {warmth:0};",
    "import fs from 'node:fs'; return {warmth:0};",
    "setTimeout(() => {},0); return {warmth:0};",
    "return {warmth:eval('2')};",
    "return {warmth:Date.now() % 10};",
  ])
    await assert.rejects(compileControl(code, "image"));
  await compileControl("globalThis.cache = 44; return {warmth:0};", "image");
  await assert.rejects(
    compileControl("return {warmth: globalThis.cache};", "image"),
  );
});

test("overlong source, memory pressure, deep recursion and a late loop fail in isolation", async () => {
  for (const code of [
    "return {contrast:50};" + " ".repeat(2400),
    "const data = 'x'.repeat(5_000_000); return {contrast:50};",
    "function recurse(){ return recurse(); } return recurse();",
    "if (amount === 100) { while (true) {} } return {warmth:amount};",
    "return { get contrast(){while (true) {}} };",
  ])
    await assert.rejects(compileControl(code, "image"));
  const rows = await compileControl("return {contrast: 50};", "image");
  assert.deepEqual(rows[100], { contrast: 50 });
});

test("a cut control can move the audio transition and mix the sound", async () => {
  const samples = await compileControl(
    "return {offset: amount * 0.03 - 1.5, fade: amount / 100, volume: 1 - amount / 100};",
    "cut",
  );
  assert.deepEqual(samples[0], { offset: -1.5, fade: 0, volume: 1 });
  assert.deepEqual(samples[50], { offset: 0, fade: 0.5, volume: 0.5 });
  assert.deepEqual(samples[100], { offset: 1.5, fade: 1, volume: 0 });
  for (const value of [
    "offset:1.51",
    "offset:-1.51",
    "fade:1.01",
    "volume:-0.1",
    "rate:1",
  ])
    await assert.rejects(compileControl(`return {${value}};`, "cut"));
});

test("a full-range custom grade retains image detail and a useful last step", async () => {
  const { runPlan } = await import("../server/runtime.mjs");
  const { initial } = await import("../src/model.ts");
  const board = structuredClone(initial);
  board.shots[3].look = {
    name: "Afternoon",
    warmth: 9,
    contrast: -10,
    brightness: 0,
    saturation: 0,
    controls: ["warmth", "contrast"],
  };
  const scene = {
    board,
    marks: [{ kind: "group", through: ["shot4"] }],
    speech: [{ text: "Give me a sunset dial." }],
  };
  const result = await runPlan(scene, [
    {
      name: "control",
      args: {
        target: "shot4",
        name: "Sunset",
        amount: null,
        preset: "custom",
        code: "return {warmth:amount*.9,contrast:-amount};",
      },
    },
  ]);
  const shot = result.board.shots[3];
  assert.deepEqual(shot.look, board.shots[3].look);
  const [dial] = shot.dials;
  assert.deepEqual(dial.samples[10], { warmth: 9, contrast: -10 });
  assert.deepEqual(dial.samples[100], { warmth: 90, contrast: -60 });
  assert.ok(dial.samples[99].contrast > dial.samples[100].contrast);
});
