import { alignSpeech, type Speech } from "./model.ts";

type Transcript = { text: string; words: { text: string; start: number }[] };
type Session = {
  finish(): Promise<Transcript | undefined>;
  close(): void;
  replies: NonNullable<Speech["replies"]>;
};
type Handlers = {
  listen(stream: MediaStream, part: Speech): Session;
  pause?: () => boolean;
  stopped(): void;
  transcribe(blob: Blob, signal: AbortSignal): Promise<Transcript>;
  segment(part: Speech): void;
  discard(start: number): void;
  notice(message: string): void;
};

export const microphoneUnavailable =
  "Microphone unavailable. Check browser permissions or type instead.";
export type SpeechResult = "speech" | "empty" | "error";

// One permission request owns its tracks, even if the browser grants it
// after the user has already typed, cancelled or released the shortcut.
export function microphone(handlers: Handlers) {
  const controller = new AbortController();
  const { signal } = controller;
  let stream: MediaStream | undefined;
  let current: ReturnType<typeof record> | undefined;
  const open = new Map<Session, Speech>();
  let timer: ReturnType<typeof setTimeout>;
  let stopping = false,
    released = false;
  let result: SpeechResult = "empty";
  let delivered = Promise.resolve();
  let settle: (value: SpeechResult) => void;
  const done = new Promise<SpeechResult>((resolve) => (settle = resolve));

  function release() {
    if (released) return;
    released = true;
    clearTimeout(timer);
    stream?.getTracks().forEach((t) => t.stop());
    stream = undefined;
    handlers.stopped();
  }

  function cancel(error?: string) {
    if (signal.aborted) return;
    controller.abort();
    stopping = true;
    if (current?.recorder.state === "recording") current.recorder.stop();
    current = undefined;
    for (const [session, part] of open) {
      session.close();
      handlers.discard(part.start);
    }
    open.clear();
    release();
    if (error) handlers.notice(error);
    settle(error ? "error" : "empty");
  }

  function record(input: MediaStream) {
    const recorder = new MediaRecorder(input);
    const chunks: Blob[] = [];
    const part: Speech = { start: Date.now(), end: 0, text: "", focus: [] };
    const session = handlers.listen(input, part);
    open.set(session, part);
    recorder.ondataavailable = (e) => chunks.push(e.data);
    const recorded = new Promise<void>((resolve) => {
      recorder.onstop = () => {
        resolve();
        // A device can disappear while it owns the active take.
        if (current?.recorder === recorder) finish();
      };
    });
    recorder.start();
    // Renew bounded caption and call sessions without releasing the mic.
    // Prefer a quiet gap so a speaker isn't cut off mid-sentence.
    function renew() {
      if (!handlers.pause || !stream) return void finish();
      if (Date.now() - part.start < 52_000 && !handlers.pause()) {
        timer = setTimeout(renew, 250);
        return;
      }
      try {
        endPart();
        current = record(stream);
      } catch {
        cancel("Microphone interrupted. You can still type.");
      }
    }
    timer = setTimeout(renew, 45_000);
    return {
      part,
      recorder,
      session,
      async read() {
        const live = await session.finish().catch(() => undefined);
        if (live || signal.aborted) return live;
        // A disconnected device can lose its final recorder callback.
        // An empty or incomplete recording must not block the next plan.
        let timer: ReturnType<typeof setTimeout>;
        const lost = new Promise<never>((_, reject) => {
          timer = setTimeout(reject, 1500);
        });
        await Promise.race([recorded, lost]).finally(() => clearTimeout(timer));
        if (signal.aborted) return;
        const blob = new Blob(chunks, { type: recorder.mimeType });
        if (!blob.size) return { text: "", words: [] };
        return handlers.transcribe(blob, signal);
      },
    };
  }

  function endPart() {
    const take = current;
    if (!take) return;
    current = undefined;
    const { recorder, part, session } = take;
    part.end = Date.now();
    if (recorder.state === "recording") recorder.stop();
    // Drain audio now, but deliver the words in the order they were heard.
    const read = take.read().catch(() => undefined);
    delivered = delivered.then(async () => {
      const transcript = await read;
      if (signal.aborted) return;
      open.delete(session);
      const text = transcript?.text.trim();
      if (!text || /^\s*(?:\[[^\]]*\]\s*)+$/.test(text)) {
        handlers.discard(part.start);
        if (!transcript) {
          result = "error";
          handlers.notice(
            "Couldn't transcribe that part. Try again or type it.",
          );
        }
        return;
      }
      part.text = text;
      if (session.replies.length) part.replies = session.replies.slice(-6);
      alignSpeech(part, transcript?.words ?? []);
      if (result !== "error") result = "speech";
      handlers.segment(part);
    });
  }

  function finish() {
    if (!stopping) {
      if (!current) cancel();
      else {
        stopping = true;
        endPart();
        release();
        void delivered.then(() => settle(result));
      }
    }
    return done;
  }

  async function start() {
    try {
      const input = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      if (signal.aborted) {
        input.getTracks().forEach((t) => t.stop());
        return;
      }
      stream = input;
      current = record(stream);
    } catch {
      cancel(microphoneUnavailable);
    }
  }
  return { start, finish, cancel: () => cancel(), done };
}
