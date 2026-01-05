// Sound effects using Web Audio API - no external files needed

let audioContext = null;

// Lazy initialize audio context (avoids errors during initial module load)
function getAudioContext() {
  if (!audioContext && typeof window !== 'undefined') {
    try {
      audioContext = new (window.AudioContext || window.webkitAudioContext)();
    } catch (e) {
      console.warn('Failed to create AudioContext:', e);
      return null;
    }
  }
  return audioContext;
}

// Helper to create oscillator-based sounds
function playTone(frequency, duration, type = 'sine', volume = 0.3) {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const oscillator = ctx.createOscillator();
    const gainNode = ctx.createGain();

    oscillator.connect(gainNode);
    gainNode.connect(ctx.destination);

    oscillator.frequency.value = frequency;
    oscillator.type = type;

    gainNode.gain.setValueAtTime(volume, ctx.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + duration);

    oscillator.start(ctx.currentTime);
    oscillator.stop(ctx.currentTime + duration);
  } catch (e) {
    // Silently fail if audio doesn't work
  }
}

// New token sound - quick blip
export function playNewToken() {
  playTone(800, 0.1, 'sine', 0.15);
}

// Near graduation alert - rising tones
export function playNearGraduation() {
  playTone(600, 0.15, 'sine', 0.3);
  setTimeout(() => playTone(800, 0.15, 'sine', 0.3), 150);
  setTimeout(() => playTone(1000, 0.2, 'sine', 0.3), 300);
}

// Graduation celebration - success fanfare
export function playGraduation() {
  playTone(523, 0.15, 'sine', 0.4); // C
  setTimeout(() => playTone(659, 0.15, 'sine', 0.4), 150); // E
  setTimeout(() => playTone(784, 0.15, 'sine', 0.4), 300); // G
  setTimeout(() => playTone(1047, 0.3, 'sine', 0.4), 450); // High C
}

// Error sound - low buzz
export function playError() {
  playTone(200, 0.3, 'sawtooth', 0.2);
}

// Rug pull alert - descending warning tones
export function playRug() {
  playTone(600, 0.15, 'sawtooth', 0.3);
  setTimeout(() => playTone(400, 0.15, 'sawtooth', 0.3), 150);
  setTimeout(() => playTone(200, 0.3, 'sawtooth', 0.3), 300);
}

// Connection sound - two-tone chime
export function playConnected() {
  playTone(440, 0.1, 'sine', 0.2);
  setTimeout(() => playTone(880, 0.15, 'sine', 0.2), 100);
}

// Disconnection sound - descending
export function playDisconnected() {
  playTone(880, 0.1, 'sine', 0.2);
  setTimeout(() => playTone(440, 0.15, 'sine', 0.2), 100);
}

// Resume audio context (needed after user interaction)
export function resumeAudio() {
  const ctx = getAudioContext();
  if (ctx && ctx.state === 'suspended') {
    ctx.resume();
  }
}
