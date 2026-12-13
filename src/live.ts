import { liveAudio } from "./liveAudio";
import { captions } from "./captions";
import { callChannel, quiet, type VoicePolicy } from "./conversation";
import type { Speech } from "./model";

export function liveTake(
  stream: MediaStream,
  session: (
    action: string,
    signal: AbortSignal,
    voice?: number,
  ) => Promise<{ url: string; secret?: string }>,
  context: () => string,
  onText: (text: string) => void,
  onReply: (text: string) => void,
  onUnavailable: (lost: boolean) => void,
  onCaptionLoss: () => void,
  policy: VoicePolicy = quiet,
) {
  let closed = false,
    stopping = false,
    transcript = "",
    answering = false;
  const replies: NonNullable<Speech["replies"]> = [];
  const controller = new AbortController();
  const signal = controller.signal;
  let reader: ReturnType<typeof captions> | undefined,
    chat: ReturnType<typeof callChannel>;
  const earlyText: string[] = [];
  const audio = liveAudio(stream, (data) => {
    if (reader) reader.push(data);
    else if (earlyText.length < 100) earlyText.push(data);
    if (!stopping) chat.push(data);
  });
  chat = callChannel(
    async (voice, signal) => {
      const [, sessionInfo] = await Promise.all([
        audio.ready,
        session("voiceSession", signal, voice),
      ]);
      return sessionInfo;
    },
    context,
    audio,
    answer,
    onUnavailable,
  );
  function configure(options: VoicePolicy) {
    if (!closed && !stopping) chat.configure(options);
  }
  configure(policy);

  function close() {
    if (closed) return;
    closed = true;
    controller.abort();
    chat.close();
    reader?.close();
    audio.close();
    earlyText.length = 0;
  }
  function answer(text: string) {
    if (closed || stopping) return;
    // Keep the other voice out of the user's words and their gesture timing.
    const clean = text.replace(/\[[^\]]*\]/g, "").trim();
    if (!text) answering = false;
    else if (clean) {
      if (!answering)
        replies.push({ after: transcript.slice(-160), text: clean });
      else replies[replies.length - 1].text = clean;
      answering = true;
    }
    onReply(clean);
  }
  function captionLoss() {
    if (!closed && !stopping) onCaptionLoss();
  }
  const listening = Promise.all([
    audio.ready,
    session("captionSession", signal),
  ])
    .then(([, { url }]) => {
      if (closed) return;
      if (!url) {
        captionLoss();
        return;
      }
      reader = captions(
        url,
        (text) => {
          transcript = text;
          onText(text);
        },
        captionLoss,
      );
      earlyText.splice(0).forEach(reader.push);
      return reader;
    })
    .catch(() => {
      captionLoss();
      return undefined;
    });
  async function finish() {
    stopping = true;
    chat.close();
    try {
      await audio.flush();
      audio.close();
      if (audio.silent && !transcript.trim()) return { text: "", words: [] };
      // A release during worklet startup can leave a short local recording
      // but no wire audio. The caption server has nothing to acknowledge.
      if (!audio.captured && !transcript.trim()) return;
      const source = await listening;
      return await source?.finish().catch(() => undefined);
    } finally {
      close();
    }
  }
  return { audio, configure, close, finish, replies };
}
