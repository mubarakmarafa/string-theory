import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { Artwork } from "./Artwork";
import { cachedRead } from "./audio";
import { handle, type Layer, type Resolve } from "./composition";
import { graphicAlpha, mediaAt } from "./graphics.mjs";
import { mediaBox } from "./mediaBox";
import type { Board, Crop, Framing, Graphic } from "./model";
import { lookStyle } from "./Photo";
import { poster } from "./photos";
import {
  pictureBox,
  prepareReviewMix,
  reviewPlan,
  reviewSources,
  type ReviewSource,
} from "./reviewMedia.ts";
import { isStill } from "./sources.mjs";

type Plan = ReturnType<typeof reviewPlan>;
type Source = HTMLImageElement | HTMLVideoElement;
type Paint = (ctx: CanvasRenderingContext2D, seconds: number) => void;
type Options = {
  signal: AbortSignal;
  resolve?: Resolve;
  frame?: Framing;
  title?: string;
  onProgress?: (fraction: number) => void;
};

// Let the preview lay out the actual artwork once at output size. This keeps
// its safe margins, type, line breaks, vector assets and version overrides.
async function artwork(plan: Plan, signal: AbortSignal) {
  const { width, height } = plan;
  const layers = plan.layers.filter((l) => l.graphic.style !== "media");
  const draw = new Map<Layer, Paint>();
  if (!layers.length) return draw;
  const host = document.createElement("div");
  host.className = "artwork-stack";
  host.style.cssText = `position:fixed;left:-10000px;width:${width}px;height:${height}px;visibility:hidden`;
  document.body.append(host);
  const root = createRoot(host);
  const dispose = () => {
    root.unmount();
    host.remove();
  };
  signal.addEventListener("abort", dispose, { once: true });
  try {
    flushSync(() =>
      root.render(
        layers.map(({ graphic }, key) =>
          createElement(Artwork, { graphic, key }),
        ),
      ),
    );
    const elements = [...host.querySelectorAll<HTMLElement>(".artwork")];
    const box = host.getBoundingClientRect();
    await Promise.all([
      document.fonts.ready,
      ...Array.from(host.querySelectorAll("img"), (img) => img.decode()),
    ]);
    signal.throwIfAborted();
    elements.forEach((el, i) => {
      const { x, y, width: w, height: h } = el.getBoundingClientRect();
      const left = x - box.x,
        top = y - box.y;
      const {
        filter,
        backgroundColor,
        borderRadius,
        fontWeight,
        fontSize,
        fontFamily,
        color,
        letterSpacing,
      } = getComputedStyle(el);
      const image =
        el instanceof HTMLImageElement ? el : el.querySelector("img");
      const text = el.firstChild;
      const lines: { x: number; y: number; text: string }[] = [];
      if (text instanceof Text) {
        const range = document.createRange();
        for (let j = 0; j < text.length; j++) {
          range.setStart(text, j);
          range.setEnd(text, j + 1);
          const r = range.getBoundingClientRect();
          const y = r.y - box.y + r.height / 2;
          if (lines.at(-1)?.y !== y)
            lines.push({ x: r.x - box.x, y, text: "" });
          lines.at(-1)!.text += text.data[j];
        }
      }
      draw.set(layers[i], (ctx, t) => {
        const alpha = graphicAlpha(layers[i], t);
        if (!alpha) return;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.filter = filter;
        if (image) ctx.drawImage(image, left, top, w, h);
        else {
          ctx.fillStyle = backgroundColor;
          ctx.beginPath();
          ctx.roundRect(left, top, w, h, parseFloat(borderRadius));
          ctx.fill();
          ctx.font = fontWeight + " " + fontSize + " " + fontFamily;
          ctx.letterSpacing = letterSpacing;
          ctx.fillStyle = color;
          ctx.textBaseline = "middle";
          for (const line of lines)
            ctx.fillText(line.text.trim().replace(/\s+/g, " "), line.x, line.y);
        }
        ctx.restore();
      });
    });
    return draw;
  } catch {
    signal.throwIfAborted();
    throw Error("Couldn’t prepare the graphics for this video.");
  } finally {
    signal.removeEventListener("abort", dispose);
    if (!signal.aborted) dispose();
  }
}

const clip = (p: ReviewSource) => "/clip-" + p.image + ".webm";

async function picture(
  p: ReviewSource,
  clips: Map<string, string>,
  videos: HTMLVideoElement[],
) {
  const { trim } = p;
  const error = Error("Couldn’t load “" + p.name + "” for the video.");
  if (isStill(p.image)) {
    const path = poster(p.image);
    if (!path) throw error;
    const image = new Image();
    image.src = path;
    await image.decode().catch(() => {
      throw error;
    });
    return image;
  }
  // Separate decoders let adjacent uses of the same clip start at different trims.
  const video = document.createElement("video");
  videos.push(video);
  video.muted = video.playsInline = true;
  video.preload = "auto";
  return new Promise<HTMLVideoElement>((resolve, reject) => {
    video.onerror = () => reject(error);
    video.onloadedmetadata = () => {
      if (video.duration < handle + trim + p.duration - 0.05)
        return reject(error);
      video.currentTime = handle + trim;
    };
    video.onseeked = () => resolve(video);
    video.src = clips.get(clip(p))!;
  });
}

// Warmth belongs to the source. Apply it before opacity, tinting only the
// silhouette of a transparent still. Reuse these buffers across the edit.
function warmthPass(width: number, height: number) {
  function buffer() {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    return canvas.getContext("2d")!;
  }
  let image: CanvasRenderingContext2D | undefined;
  let mask: CanvasRenderingContext2D | undefined;
  return (
    source: Source,
    box: ReturnType<typeof pictureBox>,
    amount: number,
  ) => {
    const paint = (image ??= buffer());
    const colour = amount > 0 ? "#ff9a33" : "#408dff";
    paint.clearRect(0, 0, width, height);
    paint.drawImage(source, ...box);
    paint.save();
    paint.globalCompositeOperation = "soft-light";
    paint.globalAlpha = Math.abs(amount) / 100;
    if (source instanceof HTMLImageElement) {
      const tint = (mask ??= buffer());
      tint.globalCompositeOperation = "copy";
      tint.drawImage(paint.canvas, 0, 0);
      tint.globalCompositeOperation = "source-in";
      tint.fillStyle = colour;
      tint.fillRect(0, 0, width, height);
      paint.drawImage(tint.canvas, 0, 0);
    } else {
      paint.fillStyle = colour;
      paint.fillRect(...box);
    }
    paint.restore();
    return paint.canvas;
  };
}

function pictureTrack(
  ctx: CanvasRenderingContext2D,
  { pictures, layers, width, height }: Plan,
  tracks: ReturnType<typeof reviewSources>,
  sources: Map<ReviewSource, Source>,
  artwork: Map<Layer, Paint>,
  fail: (message: string) => void,
) {
  const playing = new Map<HTMLVideoElement, { at: number; restart?: number }>();
  const warm = warmthPass(width, height);
  function draw(
    take: ReviewSource,
    t: number,
    local: number,
    crop?: Crop,
    overlay?: Graphic,
    alpha = 1,
  ) {
    const source = sources.get(take)!;
    if (source instanceof HTMLVideoElement) {
      const error = () => fail("Couldn’t play “" + take.name + "”.");
      if (source.error || source.ended) return error();
      if (!playing.has(source)) {
        playing.set(source, {
          at: t,
          restart: overlay && handle + take.trim,
        });
        void source.play().catch(() => {
          if (playing.has(source)) error();
        });
      }
      playing.get(source)!.at = t;
      const desired = handle + local;
      if (!source.seeking && Math.abs(source.currentTime - desired) > 0.1)
        source.currentTime = desired;
    }
    const ratio =
      source instanceof HTMLVideoElement
        ? source.videoWidth / source.videoHeight
        : source.naturalWidth / source.naturalHeight;
    const inset =
      overlay &&
      overlay.fit !== "fill" &&
      mediaBox(overlay, width, height, ratio);
    const box = inset
      ? ([inset.x, inset.y, inset.width, inset.height] as const)
      : pictureBox(width, height, ratio, crop);
    const { look } = take;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.filter = lookStyle(look).filter ?? "none";
    if (look?.warmth) ctx.drawImage(warm(source, box, look.warmth), 0, 0);
    else ctx.drawImage(source, ...box);
    ctx.restore();
  }
  return (t: number) => {
    const index = pictures.findIndex((p) => t >= p.start && t < p.end);
    const p = pictures[index];
    if (!p) return fail("Part of this composition has no picture.");
    draw(tracks.pictures[index], t, p.trim + t - p.start, p.crop);
    // Paint in actual track order so titles can sit behind or over footage.
    for (const layer of layers) {
      if (layer.graphic.style !== "media") {
        artwork.get(layer)!(ctx, t);
        continue;
      }
      const alpha = graphicAlpha(layer, t);
      if (!alpha) continue;
      const sample = mediaAt(layer.graphic, t - layer.start);
      const source = sample && tracks.layers.get(layer.key)?.[sample.index];
      if (!source) return fail("A media layer has no picture.");
      draw(source, t, sample.time, undefined, layer.graphic, alpha);
    }
    for (const [video, state] of playing) {
      if (state.at === t) continue;
      video.pause();
      if (state.restart !== undefined) video.currentTime = state.restart;
      playing.delete(video);
    }
  };
}

function recordingFormat(audio: boolean) {
  const formats = [
    "video/mp4;codecs=avc1.42E01F" + (audio ? ",mp4a.40.2" : ""),
    "video/webm;codecs=vp8" + (audio ? ",opus" : ""),
    "video/webm",
    "video/mp4",
  ];
  return formats.find((type) => MediaRecorder.isTypeSupported(type));
}

export async function downloadReviewVideo(
  board: Board,
  options: Options,
): Promise<void> {
  options.signal.throwIfAborted();
  const plan = reviewPlan(board, options.resolve, options.frame);
  const { width, height, duration } = plan;
  const tracks = reviewSources(plan);
  const audio = !!(plan.voices.length || plan.beds.length);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { alpha: false });
  const mimeType =
    typeof MediaRecorder !== "undefined" &&
    typeof MediaRecorder.isTypeSupported === "function" &&
    recordingFormat(audio);
  if (!ctx || !canvas.captureStream || !mimeType)
    throw Error(
      "This browser can’t save video. Try a recent version of Chrome or Safari.",
    );
  if (
    audio &&
    (typeof AudioContext === "undefined" ||
      !AudioContext.prototype.createMediaStreamDestination)
  )
    throw Error("This browser can’t include the audio in a video.");
  if (
    !("filter" in ctx) &&
    tracks.all.some(
      ({ look }) => look?.brightness || look?.contrast || look?.saturation,
    )
  )
    throw Error("This browser can’t include the picture adjustments.");

  const controller = new AbortController();
  const signal = AbortSignal.any([options.signal, controller.signal]);
  const fail = (message: string) => controller.abort(Error(message));
  const hidden = () => {
    if (document.hidden) fail("Keep this tab visible while saving the video.");
  };
  const clips = new Map<string, string>();
  const videos: HTMLVideoElement[] = [];
  let clock: AudioContext | undefined;
  let stream: MediaStream | undefined;
  let audioTrack: MediaStreamTrack | undefined;
  let recorder: MediaRecorder | undefined;
  let frame = 0;
  const timer = setTimeout(
    () => fail("The video took too long to save. Try again."),
    (duration + 40) * 1000,
  );
  document.addEventListener("visibilitychange", hidden);
  try {
    hidden();
    signal.throwIfAborted();
    options.onProgress?.(0);
    signal.throwIfAborted();
    if (audio) clock = new AudioContext();
    const meter = clock?.createAnalyser();
    const output = clock && meter && { clock, destination: meter };
    const files = new Set(
      tracks.all.filter((p) => !isStill(p.image)).map(clip),
    );
    // prepareScore already fetches the clips with camera sound.
    for (const bed of plan.beds) files.delete(bed.file);
    const cancelled = new Promise<never>((_, reject) =>
      signal.addEventListener("abort", () => reject(signal.reason), {
        once: true,
      }),
    );
    const [startMix, paintArt] = await Promise.race([
      Promise.all([
        prepareReviewMix(plan, signal, clips, cachedRead, output),
        artwork(plan, signal),
        ...Array.from(files, async (file) => {
          const response = await fetch(file, { signal });
          if (!response.ok)
            throw Error("Couldn’t load a video clip. Try again.");
          const blob = await response.blob();
          signal.throwIfAborted();
          clips.set(file, URL.createObjectURL(blob));
        }),
      ]),
      cancelled,
    ]);
    signal.throwIfAborted();
    const sources = new Map<ReviewSource, Source>();
    await Promise.race([
      Promise.all(
        tracks.all.map(async (p) => {
          sources.set(p, await picture(p, clips, videos));
        }),
      ),
      cancelled,
    ]);
    signal.throwIfAborted();
    stream = canvas.captureStream(24);
    if (clock && meter) {
      const sink = clock.createMediaStreamDestination();
      meter.connect(sink);
      audioTrack = sink.stream.getAudioTracks()[0];
      if (!audioTrack || audioTrack.readyState !== "live")
        throw Error("The audio track is unavailable.");
      stream.addTrack(audioTrack);
    }
    const capture = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: 2400000,
      audioBitsPerSecond: 128000,
    });
    recorder = capture;
    const chunks: Blob[] = [];
    const samples = new Float32Array(meter?.fftSize ?? 0);
    let heard = !audio;
    const draw = pictureTrack(ctx, plan, tracks, sources, paintArt, fail);
    let complete = false;
    const finished = new Promise<void>((resolve, reject) => {
      capture.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      capture.onerror = () =>
        reject(Error("This browser couldn’t record the video."));
      capture.onstop = () =>
        complete && chunks.length
          ? resolve()
          : reject(Error("The video ended early. Try again."));
    });
    capture.start();
    const time = startMix();
    let progress = 0;
    function tick() {
      if (signal.aborted) return;
      try {
        if (
          clock &&
          (clock.state !== "running" || audioTrack?.readyState !== "live")
        )
          return fail("Audio was interrupted. Try saving the video again.");
        if (!heard && meter) {
          meter.getFloatTimeDomainData(samples);
          heard = samples.some((value) => Math.abs(value) > 0.00001);
        }
        const t = time();
        if (t >= duration) {
          complete = true;
          capture.stop();
          return;
        }
        draw(t);
        const percent = Math.floor((100 * t) / duration);
        if (percent > progress)
          options.onProgress?.((progress = percent) / 100);
        frame = requestAnimationFrame(tick);
      } catch {
        fail("Couldn’t draw this video. Try again.");
      }
    }
    tick();
    await Promise.race([finished, cancelled]);
    signal.throwIfAborted();
    if (!heard)
      throw Error("No sound was recorded. Check the audio and try again.");
    const link = document.createElement("a");
    const title = (options.title ?? board.title ?? "")
      .replace(/[\\/:*?"<>|]+/g, "-")
      .trim();
    const type = mimeType.split(";")[0];
    link.download =
      (title || "Review") + (type === "video/mp4" ? ".mp4" : ".webm");
    link.href = URL.createObjectURL(new Blob(chunks, { type }));
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    link.click();
    options.onProgress?.(1);
  } finally {
    controller.abort();
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", hidden);
    cancelAnimationFrame(frame);
    if (recorder) {
      recorder.onstop = recorder.ondataavailable = recorder.onerror = null;
      if (recorder.state === "recording") recorder.stop();
    }
    stream?.getVideoTracks().forEach((track) => track.stop());
    audioTrack?.stop();
    void clock?.close();
    for (const video of videos) {
      video.onerror = video.onseeked = video.onloadedmetadata = null;
      video.pause();
      video.removeAttribute("src");
      video.load();
    }
    for (const url of clips.values()) URL.revokeObjectURL(url);
  }
}
