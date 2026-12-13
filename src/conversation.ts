export type VoicePolicy = {
  conversation: boolean;
  voice: number;
  pace: number;
};

export const quiet: VoicePolicy = { conversation: false, voice: 0, pace: 1 };
export const speechPace = (pace: number) =>
  Number.isFinite(pace) ? Math.min(1.25, Math.max(0.75, pace)) : 1;

type Output = {
  play(data: string): void;
  interrupt(): void;
  complete?(): void;
};

// A call can begin and end inside one dictation. A separate controller
// lets captions carry on when the caller hangs up or changes speakers.
export function callChannel(
  connect: (
    voice: number,
    signal: AbortSignal,
  ) => Promise<{ url: string; secret?: string }>,
  context: () => string,
  audio: Output & { pace(rate: number): void; flush(): Promise<void> },
  onReply: (text: string) => void,
  offline: (lost: boolean) => void,
) {
  let voice: number | undefined;
  let request: AbortController | undefined;
  let peer: ReturnType<typeof conversation> | undefined;
  let accepting = false;
  const queue: string[] = [];

  function disconnect() {
    request?.abort();
    request = undefined;
    accepting = false;
    queue.length = 0;
    peer?.close();
    peer = undefined;
  }

  function configure(policy: VoicePolicy) {
    const next = policy.conversation ? policy.voice : undefined;
    audio.pace(speechPace(policy.pace));
    if (next === voice) return;
    disconnect();
    voice = next;
    onReply("");
    offline(false);
    if (voice === undefined) return;
    request = new AbortController();
    const { signal } = request;
    const fail = () => {
      if (signal.aborted) return;
      disconnect();
      offline(true);
    };
    // Any partial frame from before pickup belongs to captions alone.
    void audio.flush().then(() => {
      if (!signal.aborted) accepting = true;
    }, fail);
    void connect(voice, signal)
      .then(({ url, secret }) => {
        if (signal.aborted) return;
        if (!url || !secret) return fail();
        peer = conversation(url, secret, context, audio, onReply, fail);
        queue.splice(0).forEach(peer.push);
      })
      .catch(fail);
  }

  return {
    configure,
    close: disconnect,
    push(data: string) {
      if (!accepting) return;
      if (peer) peer.push(data);
      else if (queue.length < 100) queue.push(data);
    },
  };
}

// The session owns turn detection and reply generation. This channel only
// streams speech and board context. It has no command or editing callbacks.
export function conversation(
  url: string,
  secret: string,
  context: () => string,
  audio: Output,
  onReply: (text: string) => void,
  onFailure: () => void,
) {
  let socket: WebSocket;
  let ready = false,
    closed = false;
  const pending: string[] = [];
  const deadline = setTimeout(fail, 12_000);
  let lastContext = "";
  let awaitingReply = false;
  let responseId: string | undefined;
  let reply = "";

  function close() {
    if (closed) return;
    closed = true;
    clearTimeout(deadline);
    pending.length = 0;
    socket?.close();
    audio.interrupt();
  }

  function fail() {
    if (closed) return;
    close();
    onFailure();
  }

  function send(event: object) {
    socket.send(JSON.stringify(event));
  }

  function updateContext() {
    const text = context();
    if (!text || text === lastContext) return;
    lastContext = text;
    send({
      type: "session.update",
      session: { type: "realtime", instructions: text },
    });
  }

  function push(data: string) {
    if (closed || !data) return;
    if (!ready) {
      pending.push(data);
      return;
    }
    try {
      updateContext();
      send({ type: "input_audio_buffer.append", audio: data });
    } catch {
      fail();
    }
  }

  function receive({ data }: MessageEvent) {
    if (closed) return;
    try {
      const event = JSON.parse(data);
      switch (event.type) {
        case "error":
          return fail();
        case "session.created":
          if (ready) return;
          clearTimeout(deadline);
          ready = true;
          updateContext();
          pending.splice(0).forEach(push);
          return;
        case "input_audio_buffer.speech_started":
          awaitingReply = false;
          responseId = undefined;
          audio.interrupt();
          onReply("");
          updateContext();
          return;
        case "input_audio_buffer.speech_stopped":
        case "input_audio_buffer.committed":
          awaitingReply = true;
          updateContext();
          return;
        case "response.created":
          if (!awaitingReply) return;
          awaitingReply = false;
          responseId = event.response.id;
          reply = "";
          return;
      }

      // Audio already in flight can arrive after the listener interrupts.
      if (
        !responseId ||
        (event.response_id ?? event.response?.id) !== responseId
      )
        return;
      switch (event.type) {
        case "response.output_audio.delta":
        case "response.audio.delta":
          if (event.delta) audio.play(event.delta);
          break;
        case "response.output_audio.done":
        case "response.audio.done":
          audio.complete?.();
          break;
        case "response.output_audio_transcript.delta":
        case "response.audio_transcript.delta":
          if (event.delta) onReply((reply += event.delta));
          break;
        case "response.output_audio_transcript.done":
        case "response.audio_transcript.done":
          if (event.transcript && event.transcript !== reply)
            onReply(event.transcript);
          break;
        case "response.done":
          responseId = undefined;
          if (event.response.status === "failed") return fail();
          if (event.response.status === "cancelled") {
            audio.interrupt();
            onReply("");
          } else audio.complete?.();
          break;
      }
    } catch {
      fail();
    }
  }

  try {
    socket = new WebSocket(url, [
      "realtime",
      "openai-insecure-api-key." + secret,
    ]);
    socket.onmessage = receive;
    socket.onerror = socket.onclose = fail;
  } catch {
    queueMicrotask(fail);
  }
  return { push, close };
}
