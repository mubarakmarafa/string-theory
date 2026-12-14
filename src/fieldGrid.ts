import { arrivalDuration } from "./turnProgress.ts";
export type View = { x: number; y: number; zoom: number };
export type StrandTip = {
  current: { x: number; y: number; energy: number } | null;
};

// Every second row and column survives the next zoom step. The origin
// repeats after two cells, so a pan only has to translate one texture.
export function grid({ x, y, zoom }: View) {
  const spacing = 16 * zoom;
  const pitch = spacing * 2 ** Math.ceil(Math.log2(12 / spacing));
  const t = Math.min(1, Math.max(0, (pitch - 12) / 1.5));
  const offset = (v: number) =>
    v - (Math.floor(v / (2 * pitch)) + 1) * 2 * pitch;
  return { pitch, minor: t * t * (3 - 2 * t), x: offset(x), y: offset(y) };
}

// The nearest dots darken the most. Displacement peaks 24px from the pointer.
export function nudge(dx: number, dy: number, energy: number) {
  const weight = Math.max(0, 1 - Math.hypot(dx, dy) / 72) ** 2 * energy;
  return { dx: dx * weight * 0.375, dy: dy * weight * 0.375, weight };
}

// A soft band expands out from the changed edges. Measure in screen
// pixels so distance and timing stay the same at any board zoom.
export function crest(distance: number, t: number) {
  if (t <= 0 || t >= 1 || distance >= 96) return 0;
  const radius = 84 * t * (2 - t);
  const q = Math.max(0, 1 - ((distance - radius) / 26) ** 2);
  return q * q * Math.min(1, t * 5) * (1 - t ** 3);
}

type Dot = ReturnType<typeof nudge> & {
  x: number;
  y: number;
  alpha: number;
  lift: number;
  target: number;
  crest: number;
};

export function drawGrid(
  canvas: HTMLCanvasElement,
  pitch: number,
  minor: number,
  reduced: boolean,
  strand?: StrandTip,
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const root = canvas.parentElement!;
  const pane = root.parentElement!;
  const touched = new Map<number, Dot>();
  let frame = 0,
    last = 0,
    energy = 0;
  let previous: { x: number; y: number; tip: boolean } | undefined;
  const opacity = (odd: boolean) => 0.168 * (odd ? minor : 1);
  function cell(i: number, j: number) {
    const key = i * 65536 + j;
    let dot = touched.get(key);
    if (!dot) {
      dot = {
        x: i * pitch,
        y: j * pitch,
        alpha: opacity(Boolean(i % 2 || j % 2)),
        dx: 0,
        dy: 0,
        weight: 0,
        lift: 0,
        target: 0,
        crest: 0,
      };
      touched.set(key, dot);
    }
    return dot;
  }
  function around(
    faces: Iterable<Element>,
    reach: number,
    visit: (d: Dot, distance: number) => void,
  ) {
    const bounds = canvas.getBoundingClientRect();
    for (const face of faces) {
      const box = face.getBoundingClientRect();
      const left = box.left - bounds.x,
        top = box.top - bounds.y;
      const right = left + box.width,
        bottom = top + box.height;
      const endX = Math.min(bounds.width, right + reach);
      const endY = Math.min(bounds.height, bottom + reach);
      for (
        let i = Math.max(0, Math.ceil((left - reach) / pitch));
        i * pitch <= endX;
        i++
      ) {
        for (
          let j = Math.max(0, Math.ceil((top - reach) / pitch));
          j * pitch <= endY;
          j++
        ) {
          const dx = Math.max(left - i * pitch, i * pitch - right, 0);
          const dy = Math.max(top - j * pitch, j * pitch - bottom, 0);
          const distance = Math.hypot(dx, dy);
          if (distance && distance < reach) visit(cell(i, j), distance);
        }
      }
    }
  }
  // Strengthen the actual lattice in a few rows around each face.
  // Neighbouring cards share the strongest value, so it never stacks.
  function select() {
    for (const d of touched.values()) d.target = 0;
    const faces = pane.querySelectorAll(".picked:not(.dragged) > [data-id]");
    if (faces.length)
      around(faces, 56, (d, distance) => {
        d.target = Math.max(d.target, (1 - distance / 56) ** 2);
      });
    if (touched.size) wake();
  }

  let wave: { faces: Set<Element>; at: number } | undefined;
  function ripple(faces: Set<Element>, at: number) {
    wave = faces.size && !reduced ? { faces, at } : undefined;
    if (wave) wake();
  }
  const resize = () => {
    // Two extra cells on every edge keep the overscan hidden through a pan.
    const width = root.clientWidth + 96,
      height = root.clientHeight + 96;
    const ratio = Math.min(devicePixelRatio, 2);
    if (canvas.width !== Math.ceil(width * ratio))
      canvas.width = Math.ceil(width * ratio);
    if (canvas.height !== Math.ceil(height * ratio))
      canvas.height = Math.ceil(height * ratio);
    canvas.style.width = width + "px";
    canvas.style.height = height + "px";
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = getComputedStyle(root).color;
    touched.clear();
    // Moving the edge of the canvas isn't a swipe across the dots.
    previous = undefined;
    energy = 0;
    for (let i = 0; i * pitch < width; i++)
      for (let j = 0; j * pitch < height; j++) {
        ctx.globalAlpha = opacity(Boolean(i % 2 || j % 2));
        ctx.beginPath();
        ctx.arc(i * pitch, j * pitch, 0.8, 0, 2 * Math.PI);
        ctx.fill();
      }
    select();
  };

  function disturb(clientX: number, clientY: number, voice?: number) {
    const b = canvas.getBoundingClientRect();
    const point = {
      x: clientX - b.x,
      y: clientY - b.y,
      tip: voice !== undefined,
    };
    const start = previous?.tip === point.tip ? previous : point;
    previous = point;
    const dx = point.x - start.x,
      dy = point.y - start.y;
    const length = Math.hypot(dx, dy);
    energy = Math.min(1, energy + length / 40);
    const pressure =
      voice === undefined
        ? energy
        : 0.25 + 0.6 * energy + 0.25 * Math.max(0, Math.min(1, voice));
    const steps = Math.max(1, Math.ceil(length / 12));
    for (let step = 1; step <= steps; step++) {
      const x = start.x + (dx * step) / steps,
        y = start.y + (dy * step) / steps;
      for (let i = Math.ceil((x - 72) / pitch); i * pitch <= x + 72; i++)
        for (let j = Math.ceil((y - 72) / pitch); j * pitch <= y + 72; j++) {
          const pull = nudge(i * pitch - x, j * pitch - y, pressure);
          const key = i * 65536 + j;
          if (
            pull.weight < 0.002 ||
            pull.weight <= (touched.get(key)?.weight ?? 0)
          )
            continue;
          Object.assign(cell(i, j), pull);
        }
    }
  }

  const thread = strand && pane.closest("main")?.querySelector(".strand");
  const wake = () => {
    if (!frame) {
      last = performance.now();
      frame = requestAnimationFrame(settle);
    }
  };
  const settle = (now: number) => {
    const dt = Math.min(150, now - last);
    if (dt < 30) {
      frame = requestAnimationFrame(settle);
      return;
    }
    frame = 0;
    energy *= Math.exp(-dt / 160);
    const tip = !reduced && strand?.current;
    if (tip) disturb(tip.x, tip.y, tip.energy);
    if (wave) {
      const t = Math.max(0, (now - wave.at) / arrivalDuration);
      if (t >= 1) wave = undefined;
      else
        around(wave.faces, 96, (dot, distance) => {
          dot.crest = Math.max(dot.crest, crest(distance, t));
        });
    }
    const decay = Math.exp(-dt / 280);
    // Only repaint disturbed cells. A still canvas schedules no frames.
    for (const d of touched.values()) ctx.clearRect(d.x - 6, d.y - 6, 12, 12);
    let moving = false;
    for (const [key, d] of touched) {
      d.dx *= decay;
      d.dy *= decay;
      d.weight *= decay;
      d.lift += (d.target - d.lift) * (reduced ? 1 : 1 - Math.exp(-dt / 64));
      if (Math.abs(d.dx) + Math.abs(d.dy) + d.weight < 0.035)
        d.dx = d.dy = d.weight = 0;
      if (Math.abs(d.lift - d.target) < 0.01) d.lift = d.target;
      if (d.weight || d.crest || d.lift !== d.target) moving = true;
      else if (!d.lift) touched.delete(key);
      ctx.globalAlpha = Math.min(
        1,
        d.alpha * (1 + 1.8 * d.weight + 1.2 * d.lift + 3.8 * d.crest),
      );
      ctx.beginPath();
      ctx.arc(
        d.x + d.dx,
        d.y + d.dy,
        0.8 + 0.4 * d.weight + 0.32 * d.lift + 1.04 * d.crest,
        0,
        2 * Math.PI,
      );
      if (d.crest) {
        ctx.save();
        ctx.fillStyle = "#28896b";
        ctx.fill();
        ctx.restore();
        d.crest = 0;
      } else ctx.fill();
    }
    if (
      wave ||
      moving ||
      tip ||
      (!reduced && thread?.matches(":not(.idle),[data-returning]"))
    )
      wake();
  };
  const leave = () => {
    previous = undefined;
    energy = 0;
  };
  function move(e: PointerEvent) {
    if (strand?.current) return;
    if (
      e.buttons ||
      e.pointerType === "touch" ||
      (e.target instanceof Element &&
        e.target.closest(".tile, .popover, button, [data-id]"))
    )
      return leave();
    disturb(e.clientX, e.clientY);
    wake();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(root);
  const phase = new MutationObserver(wake);
  if (!reduced) {
    if (thread) {
      phase.observe(thread, {
        attributeFilter: ["class", "data-returning", "data-orbit"],
      });
      wake();
    }
    pane.addEventListener("pointermove", move, { passive: true });
    pane.addEventListener("pointerleave", leave);
    pane.addEventListener("wheel", leave, { passive: true });
  }
  return {
    select,
    ripple,
    dispose() {
      cancelAnimationFrame(frame);
      phase.disconnect();
      observer.disconnect();
      pane.removeEventListener("pointermove", move);
      pane.removeEventListener("pointerleave", leave);
      pane.removeEventListener("wheel", leave);
    },
  };
}
