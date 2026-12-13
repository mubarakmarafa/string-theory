import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { Artwork } from "./Artwork";
import { cachedRead } from "./audio";
import { handle, type Resolve } from "./composition";
import { graphicAlpha } from "./graphics.mjs";
import type { Board, Framing } from "./model";
import { lookStyle } from "./Photo";
import { poster } from "./photos";
import { pictureBox, prepareReviewMix, reviewPlan } from "./reviewMedia.ts";
import { isStill } from "./sources.mjs";

type Plan = ReturnType<typeof reviewPlan>;
type Picture = Plan["pictures"][number];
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
  const { width, height, layers } = plan;
  if (!layers.length) return () => {};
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
    const draw = elements.map((el, i) => {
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
      return (ctx: CanvasRenderingContext2D, t: number) => {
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
      };
    });
    return (ctx: CanvasRenderingContext2D, t: number) =>
      draw.forEach((paint) => paint(ctx, t));
  } catch {
    signal.throwIfAborted();
    throw Error("Couldn’t prepare the graphics for this video.");
  } finally {
    signal.removeEventListener("abort", dispose);
    if (!signal.aborted) dispose();
  }
}

const clip = (p: Picture) => "/clip-" + p.shot.image + ".webm";

async function picture(
  p: Picture,
  clips: Map<string, string>,
  videos: HTMLVideoElement[],
) {
  const { shot, trim } = p;
  const error = Error("Couldn’t load “" + shot.name + "” for the video.");
  if (isStill(shot.image)) {
    const path = poster(shot.image);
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
      if (video.duration < handle + trim + p.end - p.start - 0.05)
        return reject(error);
      video.currentTime = handle + trim;
    };
    video.onseeked = () => resolve(video);
    video.src = clips.get(clip(p))!;
  });
}

function pictureTrack(
  ctx: CanvasRenderingContext2D,
  { pictures, width, height }: Plan,
  sources: (HTMLVideoElement | HTMLImageElement)[],
  paintArt: (ctx: CanvasRenderingContext2D, t: number) => void,
  fail: (message: string) => void,
) {
  let current: HTMLVideoElement | undefined;
  return (t: number) => {
    const index = pictures.findIndex((p) => t >= p.start && t < p.end);
    const p = pictures[index],
      source = sources[index];
    if (!source) return fail("Part of this composition has no picture.");
    const video = source instanceof HTMLVideoElement ? source : undefined;
    if (current !== video) {
      current?.pause();
      current = video;
      if (video)
        void video.play().catch(() => {
          if (current === video) fail("Couldn’t play “" + p.shot.name + "”.");
        });
    }
    if (video) {
      const local = handle + p.trim + t - p.start;
      if (video.error || video.ended)
        return fail("Couldn’t play “" + p.shot.name + "”.");
      if (!video.seeking && Math.abs(video.currentTime - local) > 0.1)
        video.currentTime = local;
    }
    const ratio =
      source instanceof HTMLVideoElement
        ? source.videoWidth / source.videoHeight
        : source.naturalWidth / source.naturalHeight;
    const look = p.shot.look;
    ctx.save();
    ctx.filter = lookStyle(look).filter ?? "none";
    ctx.drawImage(source, ...pictureBox(width, height, ratio, p.crop));
    if (look?.warmth) {
      ctx.filter = "none";
      ctx.globalCompositeOperation = "soft-light";
      ctx.globalAlpha = Math.abs(look.warmth) / 100;
      ctx.fillStyle = look.warmth > 0 ? "#ff9a33" : "#408dff";
      ctx.fillRect(0, 0, width, height);
    }
    ctx.restore();
    paintArt(ctx, t);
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
  const { width, height, pictures, duration } = plan;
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
  if (!("filter" in ctx) && pictures.some((p) => p.shot.look))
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
      pictures.filter((p) => !isStill(p.shot.image)).map(clip),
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
    const sources = await Promise.race([
      Promise.all(pictures.map((p) => picture(p, clips, videos))),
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
    const draw = pictureTrack(ctx, plan, sources, paintArt, fail);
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
