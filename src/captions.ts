type Word = { start: number; text: string };
type Transcript = { text: string; words: Word[] };

// One socket per microphone take. The recorder can still provide the full
// take if the live connection fails before the user stops speaking.
export function captions(
  url: string,
  onText: (text: string) => void,
  onDisconnect?: () => void,
) {
  let socket: WebSocket;
  let ready = false,
    closed = false,
    finishing = false;
  const queue: string[] = [];
  const words: Word[] = [];
  let committed = "",
    visible = "";
  let pendingTimings = 0,
    finalReceived = false;
  let settle: () => void;
  const done = new Promise<void>((resolve) => {
    settle = resolve;
  });
  let timer = setTimeout(close, 8000);

  function close() {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    queue.length = 0;
    socket?.close();
    settle();
    if (!finishing) onDisconnect?.();
  }

  function send(audio: string, commit = false) {
    if (closed) return;
    try {
      socket.send(
        JSON.stringify({
          message_type: "input_audio_chunk",
          audio_base_64: audio,
          sample_rate: 24000,
          commit,
        }),
      );
    } catch {
      close();
    }
  }

  function display(text: string) {
    if (text === visible) return;
    visible = text;
    onText(text);
  }

  function receive(event: MessageEvent) {
    if (closed) return;
    try {
      const message = JSON.parse(event.data);
      if (message.error || message.message_type === "error") return close();
      switch (message.message_type) {
        case "session_started":
          if (ready) return;
          ready = true;
          if (!finishing) clearTimeout(timer);
          for (const audio of queue) send(audio);
          queue.length = 0;
          if (finishing) send("", true);
          break;
        case "partial_transcript":
          display((committed + " " + message.text.trim()).trim());
          break;
        case "committed_transcript":
          pendingTimings++;
          if (finishing) finalReceived = true;
          committed = (committed + " " + message.text.trim()).trim();
          display(committed);
          break;
        case "committed_transcript_with_timestamps": {
          // Long takes can commit automatically. Their delayed word timings
          // can arrive after stop, before the final segment has been heard.
          const before = words.length;
          for (const { start, text } of message.words) {
            if (!Number.isFinite(start) || typeof text !== "string") continue;
            const last = words.at(-1);
            if (last && start < last.start) return close();
            // Focus alignment joins the original word and spacing tokens.
            if (
              last &&
              before === words.length &&
              /\S$/.test(last.text) &&
              /^\S/.test(text)
            )
              words.push({ start, text: " " });
            words.push({ start, text });
          }
          pendingTimings--;
          if (finalReceived && !pendingTimings) close();
          break;
        }
      }
    } catch {
      close();
    }
  }

  try {
    socket = new WebSocket(url);
    socket.onmessage = receive;
    socket.onclose = socket.onerror = close;
  } catch {
    close();
  }

  return {
    push(data: string) {
      if (closed || finishing) return;
      if (ready) send(data);
      else queue.push(data);
    },
    async finish(): Promise<Transcript> {
      if (!closed && !finishing) {
        finishing = true;
        clearTimeout(timer);
        timer = setTimeout(close, 4000);
        if (ready) send("", true);
      }
      await done;
      if (!finalReceived || pendingTimings)
        throw Error("Live transcription unavailable.");
      return { text: committed, words };
    },
    close,
  };
}
