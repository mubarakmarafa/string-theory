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
export type SealedSpeech = { result: SpeechResult; segments: Speech[] };

// A long direction can span several caption sessions. Enter hands off
// every pending part together, including an older, slower transcription.
function direction() {
  return {
    controller: new AbortController(),
    open: new Map<Session, Speech>(),
    delivered: Promise.resolve(),
    result: "empty" as SpeechResult,
    sealed: undefined as Speech[] | undefined,
  };
}

// One permission request owns its tracks, even if the browser grants it
// after the user has already typed, cancelled or released the shortcut.
export function microphone(handlers: Handlers) {
  let draft = direction();
  let stream: MediaStream | undefined;
  let current: ReturnType<typeof record> | undefined;
  let timer: ReturnType<typeof setTimeout>;
  let stopping = false,
    released = false;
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
    const { controller, open, sealed } = draft;
    if (controller.signal.aborted || sealed) return;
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

  function record(input: MediaStream, start = Date.now()) {
    const { signal } = draft.controller;
    const recorder = new MediaRecorder(input);
    const chunks: Blob[] = [];
    const part: Speech = { start, end: 0, text: "", focus: [] };
    recorder.ondataavailable = (e) => chunks.push(e.data);
    const recorded = new Promise<void>((resolve) => {
      recorder.onstop = () => {
        resolve();
        // A device can disappear while it owns the active take.
        if (current?.recorder === recorder) finish();
      };
    });
    // Capture immediately, even while the next caption connection opens.
    recorder.start();
    let session: Session;
    try {
      session = handlers.listen(input, part);
      draft.open.set(session, part);
    } catch (error) {
      recorder.stop();
      throw error;
    }
    // Renew bounded caption and call sessions without releasing the mic.
    // Prefer a quiet gap so a speaker isn't cut off mid-sentence.
    function renew() {
      if (current?.recorder !== recorder) return;
      if (!handlers.pause || !stream) return void finish();
      if (Date.now() - part.start < 52_000 && !handlers.pause()) {
        timer = setTimeout(renew, 250);
        return;
      }
      const at = Date.now();
      endPart(at);
      resume(stream, at);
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

  function resume(input: MediaStream, at: number) {
    try {
      current = record(input, at);
    } catch {
      cancel("Microphone interrupted. You can still type.");
    }
  }

  function endPart(at = Date.now()) {
    const take = current;
    if (!take) return;
    clearTimeout(timer);
    current = undefined;
    const turn = draft;
    const { recorder, part, session } = take;
    part.end = at;
    if (recorder.state === "recording") recorder.stop();
    // Drain audio now, but deliver the words in the order they were heard.
    const read = take.read().catch(() => undefined);
    turn.delivered = turn.delivered.then(async () => {
      const transcript = await read;
      if (turn.controller.signal.aborted) return;
      turn.open.delete(session);
      const text = transcript?.text.trim();
      if (!text || /^\s*(?:\[[^\]]*\]\s*)+$/.test(text)) {
        if (!turn.sealed) handlers.discard(part.start);
        if (!transcript) {
          turn.result = "error";
          if (!turn.sealed)
            handlers.notice(
              "Couldn't transcribe that part. Try again or type it.",
            );
        }
        return;
      }
      part.text = text;
      if (session.replies.length) part.replies = session.replies.slice(-6);
      alignSpeech(part, transcript?.words ?? []);
      if (turn.result !== "error") turn.result = "speech";
      if (turn.sealed) turn.sealed.push(part);
      else handlers.segment(part);
    });
  }

  function seal(keepListening: boolean): Promise<SealedSpeech> | undefined {
    if (stopping || !stream || current?.recorder.state !== "recording") return;
    const turn = draft;
    const segments: Speech[] = [];
    turn.sealed = segments;
    const at = Date.now();
    endPart(at);
    if (keepListening) {
      draft = direction();
      resume(stream, at);
    } else {
      stopping = true;
      release();
    }
    return turn.delivered.then(() => {
      if (!keepListening) settle(turn.result);
      return { result: turn.result, segments };
    });
  }

  function finish() {
    if (!stopping) {
      if (!current) cancel();
      else {
        stopping = true;
        endPart();
        release();
        void draft.delivered.then(() => settle(draft.result));
      }
    }
    return done;
  }

  async function start() {
    try {
      const input = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      if (draft.controller.signal.aborted) {
        input.getTracks().forEach((t) => t.stop());
        return;
      }
      stream = input;
      current = record(stream);
    } catch {
      cancel(microphoneUnavailable);
    }
  }
  return { start, finish, seal, cancel: () => cancel(), done };
}
