// The session owns turn detection and reply generation. This channel only
// streams speech and board context. It has no command or editing callbacks.
export function conversation(
  url: string,
  secret: string,
  context: () => string,
  audio: { play(data: string): void; interrupt(): void },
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
          }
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
