import type { Board, PerformanceTake } from "./model";
import { activePerformance, recordedTake } from "./sources.mjs";
import samples from "./peaks.json" with { type: "json" };

type Line = Pick<Board["lines"][number], "text" | "voice" | "performance">;
type Recording = {
  source: Blob;
  duration: number;
  peaks: number[];
  saved: boolean;
};
const recordings = new Map<string, Recording>();
const prepared: Record<string, number[]> = samples;

export function takePeaks(key: string) {
  return recordings.get(key)?.peaks ?? prepared[key];
}

export function linePeaks(line: Line) {
  const key =
    activePerformance(line)?.id ?? recordedTake(line.text, line.voice);
  return key ? takePeaks(key) : undefined;
}

// Match the other voice cards' 62 columns. Keep the decoded clock and the
// shape of this particular reading together, even for identical scripts.
function waveform(data: Float32Array) {
  const bars = new Array<number>(62).fill(0);
  for (let i = 0; i < data.length; i++) {
    const bin = Math.floor((i * bars.length) / data.length);
    bars[bin] = Math.max(bars[bin], Math.abs(data[i]));
  }
  const peak = Math.max(...bars);
  if (!peak || !Number.isFinite(peak))
    throw Error("That take was silent. Try another reading.");
  return bars.map((bar) => Math.round(3 + 16 * Math.sqrt(bar / peak)));
}

// The recording is the converted voice. A comparison stays in memory until
// Keep, and a cancelled comparison never writes to browser storage.
export async function stagePerformance(
  source: Blob,
  { text, voice }: Line,
): Promise<PerformanceTake> {
  const data = await source.arrayBuffer();
  const audio = await new OfflineAudioContext(1, 1, 44100)
    .decodeAudioData(data)
    .catch(() => {
      throw Error("Couldn’t read that take. Try again.");
    });
  if (!(audio.duration > 0 && audio.duration <= 31))
    throw Error("Use a take of 30 seconds or less.");
  const id = crypto.randomUUID();
  const peaks = waveform(audio.getChannelData(0));
  recordings.set(id, { source, duration: audio.duration, peaks, saved: false });
  return { id, seconds: audio.duration, text, voice };
}

export function discardPerformance({ id }: PerformanceTake) {
  if (!recordings.get(id)?.saved) recordings.delete(id);
}

const store = "takes";

function database() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open("studio.performances.1", 1);
    open.onupgradeneeded = () => open.result.createObjectStore(store);
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
}

function settled(tx: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
}

export async function savePerformance({ id }: PerformanceTake) {
  const recording = recordings.get(id);
  if (!recording)
    throw Error("This take is no longer available. Record again.");
  if (recording.saved) return;
  const { source, duration, peaks } = recording;
  try {
    // Store bytes so a browser that disallows Blob writes can still resume.
    const bytes = await source.arrayBuffer();
    const db = await database();
    try {
      const tx = db.transaction(store, "readwrite");
      tx.objectStore(store).add(
        { bytes, type: source.type, duration, peaks },
        id,
      );
      await settled(tx);
      recording.saved = true;
    } finally {
      db.close();
    }
  } catch {
    throw Error(
      "Couldn’t save this take. Check the available space in this browser.",
    );
  }
}

async function restore(ids: string[]) {
  if (!ids.length) return true;
  const db = await database();
  try {
    const tx = db.transaction(store);
    for (const id of ids) {
      const get = tx.objectStore(store).get(id);
      get.onsuccess = () => {
        const item = get.result;
        if (recordings.has(id) || !(item?.bytes instanceof ArrayBuffer)) return;
        recordings.set(id, {
          source: new Blob([item.bytes], { type: item.type }),
          duration: item.duration,
          peaks: item.peaks,
          saved: true,
        });
      };
    }
    await settled(tx);
    return ids.every((id) => recordings.has(id));
  } finally {
    db.close();
  }
}

export function loadPerformances(pages: Record<string, { board: Board }>) {
  const missing = new Set<string>();
  for (const { board } of Object.values(pages))
    for (const { performance } of board.lines)
      if (performance && !recordings.has(performance.id))
        missing.add(performance.id);
  return restore([...missing]);
}

export async function performanceAudio({ id }: PerformanceTake) {
  if (!recordings.has(id)) await restore([id]).catch(() => false);
  const recording = recordings.get(id);
  if (!recording)
    throw Error(
      "This performance is unavailable in this browser. Choose the original or record again.",
    );
  return recording;
}
