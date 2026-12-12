import { liveAudio } from "./liveAudio";
import { captions } from "./captions";
import { conversation } from "./conversation";
import type { Speech } from "./model";

export function liveTake(
  stream: MediaStream,
  session: (
    action: string,
    signal: AbortSignal,
  ) => Promise<{ url: string; secret?: string }>,
  context: () => string,
  onText: (text: string) => void,
  onReply: (text: string) => void,
  onUnavailable: () => void,
  onCaptionLoss: () => void,
) {
  let closed = false,
    stopping = false,
    transcript = "",
    answering = false;
  const replies: NonNullable<Speech["replies"]> = [];
  const controller = new AbortController();
  const signal = controller.signal;
  let reader: ReturnType<typeof captions> | undefined,
    chat: ReturnType<typeof conversation> | undefined;
  const earlyText: string[] = [],
    earlyVoice: string[] = [];
  const audio = liveAudio(stream, (data) => {
    if (reader) reader.push(data);
    else if (earlyText.length < 100) earlyText.push(data);
    if (!stopping) {
      if (chat) chat.push(data);
      else if (earlyVoice.length < 100) earlyVoice.push(data);
    }
  });

  function close() {
    closed = true;
    controller.abort();
    chat?.close();
    reader?.close();
    audio.close();
    earlyText.length = earlyVoice.length = 0;
  }
  function unavailable() {
    if (!closed && !stopping) onUnavailable();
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
  void Promise.all([audio.ready, session("voiceSession", signal)])
    .then(([, { url, secret }]) => {
      if (closed || stopping) return;
      if (!url || !secret) return unavailable();
      chat = conversation(url, secret, context, audio, answer, unavailable);
      earlyVoice.splice(0).forEach(chat.push);
    })
    .catch(unavailable);
  async function finish() {
    stopping = true;
    chat?.close();
    try {
      await audio.flush();
      audio.close();
      const source = await listening;
      return await source?.finish().catch(() => undefined);
    } finally {
      close();
    }
  }
  return { audio, close, finish, replies };
}
