import { spansFor } from "./graphics.mjs";
import type { Board, MusicCard, Graphic, Framing, Crop } from "./model";
import {
  cutTiming,
  musicLength,
  program,
  soundtrack,
  voiceWindows,
} from "./timing.mjs";

type Shot = Board["shots"][number];
type Line = Board["lines"][number];
export type Resolve = (ref: string) => Board | undefined;
type Span = { start: number; end: number };
type Picture = Span & { key: string; shot: Shot; trim: number; crop?: Crop };
export type Layer = Span & { key: string; graphic: Graphic; scope?: string };
export type Bed = Span & {
  music?: MusicCard;
  scope?: string;
  file: string;
  offset: number;
  volume: number;
  cross?: { from: number; to: number; incoming: boolean };
  envelope?: Span & { attack: number; release: number };
};

// The prepared recordings each include a second and a half of extra material
// on either side. A J- or L-cut can use this without moving the picture cut.
export const handle = 1.5;
const file = (shot: Shot) => `/clip-${shot.image}.webm`;

export function soloMusic(song: MusicCard) {
  return composition({
    shots: [],
    cuts: [],
    lines: [],
    music: [song],
    sections: [
      {
        id: "music",
        kind: "music",
        name: "Music",
        x: 0,
        y: 0,
        items: [song.id],
      },
    ],
  });
}

function envelope(start: number, end: number, fadeIn = 0, fadeOut = 0) {
  const attack = Math.min(fadeIn, end - start);
  const release = Math.min(fadeOut, end - start - attack);
  // Even a hard edit can end between zero crossings. Soften only the
  // unshaped edges, using time left over after any authored fades.
  const edge = Math.min(0.015, (end - start - attack - release) / 2);
  return { start, end, attack: attack || edge, release: release || edge };
}

// Keep IDs local to the board on which they were picked. Flatten only for
// playback, so two linked compositions can both have a "shot1" or "line1".
export function composition(board: Board, resolve?: Resolve, frame?: Framing) {
  const pictures: Picture[] = [];
  const voices: (Span & { line: Line; scope?: string })[] = [];
  const beds: Bed[] = [];
  const layers: Layer[] = [];
  const path = new Set<string>();
  function visit(
    scene: Board,
    origin: number,
    prefix: string,
    output?: Framing,
  ) {
    const firstFrame = pictures.length,
      firstLayer = layers.length;
    const { duration, cues } = program(scene, resolve);
    const scope = path.size ? [...path].join("/") : undefined;
    const narration = new Map(
      voiceWindows(scene, cues).map((read) => [read.id, read]),
    );
    const tracks = soundtrack(scene);
    // Give every placed track time in a short spot. Longer edits repeat the
    // playlist in section order, clipping just the final recording.
    const slots = Math.max(tracks.length, Math.ceil(duration / musicLength));
    const span = Math.min(musicLength, duration / (tracks.length || 1));
    for (let i = 0; tracks.length && i < slots; i++) {
      const music = tracks[i % tracks.length];
      const start = origin + i * span;
      const end = origin + Math.min(duration, (i + 1) * span);
      beds.push({
        file: `/music-${music.track}.mp3`,
        start,
        end,
        offset: 0,
        volume: music.volume,
        music,
        scope,
        // A mid-song cut needs a brief ramp to avoid an audible click.
        envelope: envelope(start, end, 0, 0.08),
      });
    }
    for (const cue of cues) {
      const start = origin + cue.start;
      const end = origin + cue.end;
      const asset = scene.assets?.find((a) => a.id === cue.id);
      if (asset) {
        const child = resolve?.(asset.ref);
        if (child && !path.has(asset.ref)) {
          path.add(asset.ref);
          visit(child, start, prefix + asset.id + ".", asset.frame);
          path.delete(asset.ref);
        }
        continue;
      }
      const read = narration.get(cue.id);
      if (read) {
        const line = scene.lines.find((l) => l.id === read.line);
        if (line)
          voices.push({
            start,
            end: origin + read.end,
            line,
            scope,
          });
      }
      const shot = scene.shots.find((s) => s.id === cue.id);
      if (shot) {
        pictures.push({ key: prefix + cue.id, start, end, shot, trim: 0 });
        // Preserve the original speech-only mix on narrated pictures.
        if (!cue.line && !shot.sourceMuted)
          beds.push({
            file: file(shot),
            start,
            end,
            offset: handle,
            volume: 1,
            envelope: envelope(start, end),
          });
        continue;
      }
      const cut = scene.cuts.find((c) => c.id === cue.id);
      if (!cut) continue;
      const first = scene.shots.find((s) => s.id === cut.first)!;
      const second = scene.shots.find((s) => s.id === cut.second)!;
      const timing = cutTiming(scene, cut);
      const split = start + timing.split;
      pictures.push(
        {
          key: prefix + cue.id + ".a",
          start,
          end: split,
          shot: first,
          trim: timing.start,
        },
        {
          key: prefix + cue.id + ".b",
          start: split,
          end,
          shot: second,
          trim: 0,
        },
      );
      const half = (cut.fade ?? 0) / 2;
      const from = split + Math.max(-handle, cut.offset - half);
      const to = split + Math.min(handle, cut.offset + half);
      const shape = envelope(start, end, cut.fadeIn, cut.fadeOut);
      const volume = cut.volume ?? 1;
      if (!first.sourceMuted && to > start)
        beds.push({
          file: file(first),
          start,
          end: Math.min(end, to),
          offset: handle + timing.start,
          volume,
          cross: { from, to, incoming: false },
          envelope: shape,
        });
      if (!second.sourceMuted && from < end)
        beds.push({
          file: file(second),
          start: Math.max(start, from),
          end,
          offset: Math.max(0, handle + Math.max(start, from) - split),
          volume,
          cross: { from, to, incoming: true },
          envelope: shape,
        });
    }
    const ordered =
      scene.sections?.find((s) => s.kind === "graphics")?.items ?? [];
    // Titles in a parent sit above those inside a nested composition.
    for (const id of ordered) {
      const graphic = scene.graphics?.find((g) => g.id === id);
      if (!graphic) continue;
      for (const { start, end } of spansFor(graphic, cues))
        layers.push({
          key: prefix + graphic.id,
          graphic,
          start: origin + start,
          end: origin + end,
          scope,
        });
    }
    // A version owns only framing. Its clock, pictures, wording, audio
    // and unspecialised positions continue to come from the shared edit.
    if (output) {
      for (let i = firstFrame; i < pictures.length; i++) {
        const picture = pictures[i],
          crop = output.crops[picture.key.slice(prefix.length)];
        if (crop) picture.crop = crop;
      }
      for (let i = firstLayer; i < layers.length; i++) {
        const layer = layers[i],
          placement = output.placements[layer.key.slice(prefix.length)];
        if (placement) layer.graphic = { ...layer.graphic, ...placement };
      }
    }
    return duration;
  }
  const duration = visit(board, 0, "", frame);
  return { duration, voices, pictures, beds, layers };
}
