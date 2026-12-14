/** Centralised game audio playback. */

export type SoundName =
  | 'move'
  | 'capture'
  | 'check'
  | 'castle'
  | 'gameover'
  | 'major-conflict'
  | 'the-abyss'
  | 'summon'
  | 'the-charmer'
  | 'the-spirit'
  | 'the-tower'
  | 'clock-normal'
  | 'clock-fast'
  | 'heart-beat'
  | 'breath';

type LoopName = 'clock-normal' | 'clock-fast' | 'heart-beat';

const AUDIO_ROOT = '/assets/audio/';
const fileNames: Partial<Record<SoundName, string>> = {
  move: 'move.mp3',
  capture: 'capture.mp3',
  check: 'check.mp3',
  castle: 'castle.mp3',
  gameover: 'gameover.mp3',
  'major-conflict': 'major-conflict.mp3',
  'the-abyss': 'the-abyss.mp3',
  summon: 'summon.mp3',
  'the-charmer': 'the-charmer.mp3',
  'the-spirit': 'the-spirit.mp3',
  'the-tower': 'the-tower.mp3',
  'clock-normal': 'clock-normal.mp3',
  'clock-fast': 'clock-fast.mp3',
  'heart-beat': 'heart-beat.mp3',
  breath: 'breath.mp3',
};

let enabled = true;
let audioContext: AudioContext | null = null;
const sounds = new Map<SoundName, HTMLAudioElement>();

function getContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioContext) {
    const Ctor = window.AudioContext ?? (window as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    audioContext = new Ctor();
  }
  if (audioContext.state === 'suspended') void audioContext.resume();
  return audioContext;
}

function tone(context: AudioContext, frequency: number, duration: number, type: OscillatorType, gain: number, delay = 0): void {
  const start = context.currentTime + delay;
  const oscillator = context.createOscillator();
  const amplifier = context.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, start);
  amplifier.gain.setValueAtTime(0, start);
  amplifier.gain.linearRampToValueAtTime(gain, start + 0.008);
  amplifier.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  oscillator.connect(amplifier);
  amplifier.connect(context.destination);
  oscillator.start(start);
  oscillator.stop(start + duration + 0.02);
}

function playSynth(name: SoundName): boolean {
  const context = getContext();
  if (!context) return false;
  switch (name) {
    case 'move': tone(context, 320, 0.08, 'triangle', 0.16); return true;
    case 'capture': tone(context, 180, 0.14, 'square', 0.16); tone(context, 120, 0.18, 'triangle', 0.12, 0.03); return true;
    case 'check': tone(context, 660, 0.1, 'triangle', 0.16); tone(context, 880, 0.14, 'triangle', 0.14, 0.09); return true;
    case 'castle': tone(context, 260, 0.09, 'sine', 0.14); tone(context, 390, 0.12, 'sine', 0.14, 0.07); return true;
    case 'gameover': tone(context, 392, 0.18, 'triangle', 0.16); tone(context, 311, 0.18, 'triangle', 0.16, 0.16); tone(context, 261, 0.34, 'triangle', 0.16, 0.32); return true;
    default: return false;
  }
}
const loops = new Map<LoopName, HTMLAudioElement>();

function getAudio(name: SoundName): HTMLAudioElement | null {
  if (typeof window === 'undefined') return null;
  const fileName = fileNames[name];
  if (!fileName) return null;
  const existing = sounds.get(name);
  if (existing) return existing;
  const audio = new Audio(`${AUDIO_ROOT}${fileName}`);
  audio.preload = 'auto';
  sounds.set(name, audio);
  return audio;
}

export function setSoundEnabled(value: boolean): void {
  enabled = value;
  if (!value) stopAllLoops();
}

export function isSoundEnabled(): boolean {
  return enabled;
}

/** Play a confirmed one-shot event. Autoplay failures are intentionally ignored. */
export function playSound(name: SoundName): void {
  if (!enabled) return;
  const audio = getAudio(name);
  if (!audio) {
    playSynth(name);
    return;
  }
  audio.loop = false;
  audio.currentTime = 0;
  void audio.play().catch(() => undefined);
}

function startLoop(name: LoopName): void {
  if (!enabled) return;
  const current = loops.get(name) ?? getAudio(name);
  if (!current) return;
  if (!loops.has(name)) loops.set(name, current);
  current.loop = true;
  if (current.paused) void current.play().catch(() => undefined);
}

function stopLoop(name: LoopName): void {
  const audio = loops.get(name);
  if (!audio) return;
  audio.pause();
  audio.currentTime = 0;
  loops.delete(name);
}

export function stopAllLoops(): void {
  stopLoop('clock-normal');
  stopLoop('clock-fast');
  stopLoop('heart-beat');
}

/** Keep the local player's clock loops in sync with the current turn. */
export function syncClockAudio(isLocalTurn: boolean, remainingMs: number, isGameOver: boolean): void {
  if (!enabled || !isLocalTurn || isGameOver || remainingMs <= 0) {
    stopAllLoops();
    return;
  }
  const fast = remainingMs < 5 * 60_000;
  if (fast) {
    stopLoop('clock-normal');
    startLoop('clock-fast');
  } else {
    stopLoop('clock-fast');
    stopLoop('heart-beat');
    startLoop('clock-normal');
  }
  if (remainingMs < 2 * 60_000) startLoop('heart-beat');
  else stopLoop('heart-beat');
}

export function disposeAudio(): void {
  stopAllLoops();
  sounds.clear();
}
