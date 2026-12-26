// Tiếng làm sẵn cho mọi từ trong từ điển của web, giọng Lily: public/voice/police.mp3.

// Từ không có tiếng làm sẵn, lần sau đọc luôn bằng giọng của máy
const missing = new Set<string>();
let player: HTMLAudioElement | undefined;

export async function speak(text: string) {
  const word = text.normalize("NFC").replace(/’/g, "'").trim().toLowerCase();
  player?.pause();
  if ("speechSynthesis" in window) speechSynthesis.cancel();
  if (missing.has(word)) return speakWithDevice(text);

  player ??= new Audio();
  const src = `/voice/${encodeURIComponent(word)}.mp3`;
  player.src = src;
  try {
    await player.play();
  } catch (error) {
    // Bấm từ khác trong lúc đang tải thì thôi từ này
    if (error instanceof DOMException && error.name === "AbortError") return;
    if (!player.src.endsWith(src)) return;
    if (player.error && navigator.onLine) missing.add(word);
    speakWithDevice(text);
  }
}

// Ưu tiên giọng nằm sẵn trong máy. Giọng tải qua mạng của Chrome phải chờ mới phát.
function pickVoice() {
  const voices = speechSynthesis
    .getVoices()
    .filter(({ lang }) => /^en\b/.test(lang));
  const british = (voice: SpeechSynthesisVoice) =>
    voice.lang.replace("_", "-") === "en-GB";
  return (
    voices.find((voice) => voice.localService && british(voice)) ??
    voices.find((voice) => voice.localService) ??
    voices.find(british) ??
    voices[0]
  );
}

// Giọng đọc có sẵn trong máy của người dùng
function speakWithDevice(text: string) {
  if (!("speechSynthesis" in window)) return;
  if (speechSynthesis.speaking || speechSynthesis.pending) {
    speechSynthesis.cancel();
  }
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "en-GB";
  const voice = pickVoice();
  if (voice) utterance.voice = voice;
  utterance.rate = 0.9;
  speechSynthesis.speak(utterance);
}
