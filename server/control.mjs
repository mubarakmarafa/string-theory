import { getQuickJS } from "quickjs-emscripten";

const limits = {
  image: {
    brightness: [-100, 100],
    warmth: [-100, 100],
    saturation: [-100, 100],
    contrast: [-100, 100],
  },
  sound: { rate: [0.65, 1.5], volume: [0, 1], start: [0, 2] },
  cut: { offset: [-1.5, 1.5], fade: [0, 1], volume: [0, 1] },
};

const invalid = () =>
  Error("The control must return the same supported settings at every step.");

// This entire script, including function construction, runs inside WebAssembly.
// Copy only own numeric properties so JSON cannot silently drop invalid values.
function sampleProgram(code) {
  return `(() => {
    "use strict";
    const sample = Function("amount", ${JSON.stringify('"use strict";\n' + code)});
    delete Function.prototype.constructor;
    delete globalThis.Function;
    delete globalThis.eval;
    const keys = Reflect.ownKeys, finite = Number.isFinite;
    const array = Array.isArray, create = Object.create, stringify = JSON.stringify;
    const rows = Object.setPrototypeOf([], null);
    for (let amount = 0; amount <= 100; amount++) {
      const result = sample(amount);
      if (!result || typeof result !== "object" || array(result)) throw 0;
      const names = keys(result);
      if (!names.length || names.length > 4) throw 0;
      const row = create(null);
      for (let i = 0; i < names.length; i++) {
        const key = names[i], value = result[key];
        if (typeof key !== "string" || key.length > 12 || !finite(value)) throw 0;
        row[key] = value;
      }
      rows[amount] = row;
    }
    return stringify(rows);
  })()`;
}

export async function compileControl(code, kind) {
  if (
    typeof kind !== "string" ||
    !Object.hasOwn(limits, kind) ||
    typeof code !== "string" ||
    Buffer.byteLength(code) > 2400
  )
    throw invalid();

  const engine = await getQuickJS();
  const vm = engine.newContext({
    intrinsics: { BaseObjects: true, JSON: true, Eval: true, Promise: true },
  });
  let json;
  try {
    const deadline = performance.now() + 75;
    vm.runtime.removeModuleLoader();
    vm.runtime.setMemoryLimit(2 * 1024 * 1024);
    vm.runtime.setMaxStackSize(128 * 1024);
    vm.runtime.setInterruptHandler(() => performance.now() >= deadline);
    const result = vm.evalCode(sampleProgram(code), "control.js", {
      type: "global",
    });
    try {
      if (
        result.error ||
        vm.runtime.hasPendingJob() ||
        vm.typeof(result.value) !== "string"
      )
        throw invalid();
      json = vm.getString(result.value);
    } finally {
      result.dispose();
    }
  } finally {
    vm.dispose();
  }

  if (Buffer.byteLength(json) > 28_000) throw invalid();
  const rows = JSON.parse(json);
  const fields = Object.keys(rows[0]);
  const allowed = limits[kind];
  if (!fields.length || !fields.every((key) => Object.hasOwn(allowed, key)))
    throw invalid();
  for (const row of rows) {
    if (Object.keys(row).length !== fields.length) throw invalid();
    for (const key of fields) {
      const [min, max] = allowed[key],
        value = row[key];
      if (!Number.isFinite(value) || value < min || value > max)
        throw invalid();
      row[key] = Math.round(value * 10000) / 10000;
    }
  }
  return rows;
}
