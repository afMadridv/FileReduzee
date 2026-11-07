import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';

// Formato: vertical (Reel/Short 9:16) u horizontal (16:9). Las escenas se
// acomodan solas; `u` es una unidad que escala con el lado corto del video.
export function useLayout() {
  const { width, height } = useVideoConfig();
  const vertical = height > width;
  const u = Math.min(width, height) / 1080;
  return { width, height, vertical, u };
}

// Entrada con resorte que arranca en `delay` (frames). 0 -> 1.
export function useEnter(delay = 0, damping = 16) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - delay, fps, config: { damping, mass: 0.8 } });
}

// Rampa lineal suavizada entre dos frames. 0 -> 1.
export function ramp(frame: number, from: number, to: number, ease = Easing.inOut(Easing.cubic)) {
  return interpolate(frame, [from, to], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: ease });
}

// Flotar suave (mockups suspendidos en el aire).
export function float(frame: number, amp = 10, period = 90, phase = 0) {
  return Math.sin(((frame + phase) / period) * Math.PI * 2) * amp;
}

// Número que cuenta hacia arriba con desaceleración.
export function countUp(frame: number, from: number, to: number, target: number) {
  return Math.round(target * ramp(frame, from, to, Easing.out(Easing.cubic)));
}

export const fmt = (n: number) => n.toLocaleString('es-CO');
