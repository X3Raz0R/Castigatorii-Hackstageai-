/** One shared <audio> for voice notes, so starting one stops the other. */
import { create } from 'zustand';
import { getStrings } from '@/lib/i18n';
import { usePlayer } from '@/state/player';
import { useUi } from '@/state/ui';
import { strings } from './strings';

interface VoiceState {
  /** Message id of the note that is loaded (playing or paused). */
  id: string | null;
  playing: boolean;
  /** 0..1 through the note. */
  progress: number;
}

export const useVoice = create<VoiceState>()(() => ({ id: null, playing: false, progress: 0 }));

let audio: HTMLAudioElement | null = null;
let durationMs = 0;
let raf = 0;

function tick(): void {
  if (!audio || !useVoice.getState().playing) return;
  // MediaRecorder files carry no duration, so progress uses the one sent with the message.
  const total = durationMs > 0 ? durationMs / 1000 : audio.duration;
  const progress = Number.isFinite(total) && total > 0 ? Math.min(1, audio.currentTime / total) : 0;
  useVoice.setState({ progress });
  raf = requestAnimationFrame(tick);
}

function element(): HTMLAudioElement {
  if (audio) return audio;
  audio = new Audio();
  audio.preload = 'auto';
  audio.addEventListener('ended', () => {
    cancelAnimationFrame(raf);
    useVoice.setState({ id: null, playing: false, progress: 0 });
  });
  audio.addEventListener('pause', () => {
    cancelAnimationFrame(raf);
    if (useVoice.getState().playing) useVoice.setState({ playing: false });
  });
  audio.addEventListener('playing', () => {
    useVoice.setState({ playing: true });
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(tick);
  });
  return audio;
}

function failed(id: string): void {
  if (useVoice.getState().id !== id) return;
  stopVoice();
  useUi.getState().toast(getStrings(strings).voiceFailed, 'error');
}

/** Play, pause or resume the voice note of message `id`. */
export function toggleVoice(id: string, url: string, noteDurationMs: number): void {
  const el = element();
  const state = useVoice.getState();

  if (state.id === id) {
    if (state.playing) el.pause();
    else el.play().catch(() => failed(id));
    return;
  }

  // A stage snippet and a voice note at once is just noise.
  usePlayer.getState().stop();
  cancelAnimationFrame(raf);
  durationMs = noteDurationMs;
  useVoice.setState({ id, playing: false, progress: 0 });
  el.src = url;
  el.play().catch(() => failed(id));
}

export function stopVoice(): void {
  cancelAnimationFrame(raf);
  if (audio) {
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
  }
  if (useVoice.getState().id !== null) useVoice.setState({ id: null, playing: false, progress: 0 });
}

// The other direction: a stage snippet starting silences a voice note.
usePlayer.subscribe((state) => {
  if (state.stageId !== null && useVoice.getState().id !== null) stopVoice();
});
