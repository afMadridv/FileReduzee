import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { C, FONT } from '../theme';
import { float, useEnter, useLayout } from '../lib/anim';

// Fondo de la app: resplandor violeta, trama diagonal y rejilla, como el
// diseño Nocturne. Se mueve lento para que ningún cuadro quede estático.
export const Background: React.FC<{ glow?: string }> = ({ glow = C.accent }) => {
  const frame = useCurrentFrame();
  const { width, height } = useLayout();
  const x = 30 + float(frame, 8, 240);
  const y = 18 + float(frame, 6, 300, 60);
  const cell = Math.round(Math.min(width, height) / 13);
  return (
    <AbsoluteFill style={{ background: C.bg, overflow: 'hidden' }}>
      <AbsoluteFill
        style={{
          background: `radial-gradient(circle at ${x}% ${y}%, ${glow}40 0%, transparent 45%),
            radial-gradient(circle at ${85 - x / 3}% ${88 - y / 2}%, ${C.accent600}2e 0%, transparent 40%)`,
        }}
      />
      <AbsoluteFill
        style={{
          backgroundImage: `repeating-linear-gradient(135deg, ${C.line} 0 1px, transparent 1px 14px)`,
          opacity: 0.25,
        }}
      />
      <AbsoluteFill
        style={{
          backgroundImage: `linear-gradient(${C.line} 1px, transparent 1px), linear-gradient(90deg, ${C.line} 1px, transparent 1px)`,
          backgroundSize: `${cell}px ${cell}px`,
          backgroundPosition: `0 ${(frame * 0.4) % cell}px`,
          maskImage: 'radial-gradient(ellipse at center, black 25%, transparent 75%)',
          WebkitMaskImage: 'radial-gradient(ellipse at center, black 25%, transparent 75%)',
          opacity: 0.7,
        }}
      />
    </AbsoluteFill>
  );
};

// Rótulo + título grande, con entrada escalonada.
export const Heading: React.FC<{ kicker: string; title: React.ReactNode; delay?: number; align?: 'left' | 'center'; size?: number }> = ({
  kicker, title, delay = 0, align = 'left', size,
}) => {
  const { u, vertical } = useLayout();
  const k = useEnter(delay);
  const t = useEnter(delay + 6);
  return (
    <div style={{ textAlign: align }}>
      <div style={{ fontFamily: FONT.mono, fontSize: 26 * u, letterSpacing: 4 * u, textTransform: 'uppercase', color: C.accent300, opacity: k, transform: `translateY(${(1 - k) * 20 * u}px)` }}>
        {kicker}
      </div>
      <div
        style={{
          fontFamily: FONT.display,
          fontWeight: 700,
          fontSize: (size ?? (vertical ? 80 : 74)) * u,
          lineHeight: 1.04,
          letterSpacing: -2 * u,
          color: C.text,
          marginTop: 12 * u,
          opacity: t,
          transform: `translateY(${(1 - t) * 40 * u}px)`,
        }}
      >
        {title}
      </div>
    </div>
  );
};

export const Soft: React.FC<{ children: React.ReactNode }> = ({ children }) => <span style={{ color: C.accent }}>{children}</span>;

const PATHS: Record<string, string> = {
  file: 'M7 3h7l5 5v13H7zM14 3v5h5',
  upload: 'M12 16V4M7 9l5-5 5 5M4 20h16',
  down: 'M12 4v12M7 11l5 5 5-5M4 20h16',
  check: 'M5 12l5 5 9-10',
  x: 'M6 6l12 12M18 6L6 18',
  cloud: 'M7 18a4 4 0 0 1-.5-8A6 6 0 0 1 18 9a4 4 0 0 1-1 9z',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
  lock: 'M6 11h12v10H6zM8 11V8a4 4 0 0 1 8 0v3',
  cpu: 'M7 7h10v10H7zM4 10h3M4 14h3M17 10h3M17 14h3M10 4v3M14 4v3M10 17v3M14 17v3',
  bolt: 'M13 3L5 14h6l-1 7 8-11h-6z',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  alert: 'M12 3l10 18H2zM12 10v4M12 17v.5',
};

export const Icon: React.FC<{ name: string; size: number; color: string; stroke?: number }> = ({ name, size, color, stroke = 2 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round">
    <path d={PATHS[name] ?? ''} />
  </svg>
);

export const Bar: React.FC<{ value: number; color: string; height: number; track?: string }> = ({ value, color, height, track = 'rgba(255,255,255,.08)' }) => (
  <div style={{ height, borderRadius: height, background: track, overflow: 'hidden' }}>
    <div style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%`, height: '100%', background: color, borderRadius: height }} />
  </div>
);

// Notificación flotante (estilo "toast").
export const Toast: React.FC<{ icon: string; color: string; title: string; text: string; delay: number; width: number; from?: 'left' | 'right' | 'top' }> = ({
  icon, color, title, text, delay, width, from = 'right',
}) => {
  const frame = useCurrentFrame();
  const { u } = useLayout();
  const p = useEnter(delay, 14);
  const dx = from === 'left' ? -1 : from === 'right' ? 1 : 0;
  const dy = from === 'top' ? -1 : 0;
  return (
    <div
      style={{
        width,
        display: 'flex',
        gap: 18 * u,
        alignItems: 'center',
        padding: `${20 * u}px ${24 * u}px`,
        borderRadius: 20 * u,
        background: 'rgba(27, 30, 46, 0.9)',
        border: `1px solid ${C.line}`,
        boxShadow: '0 24px 60px rgba(0,0,0,.5)',
        opacity: p,
        transform: `translate(${(1 - p) * dx * 90 * u}px, ${(1 - p) * dy * 90 * u + float(frame, 4 * u, 100, delay)}px) scale(${0.92 + p * 0.08})`,
        fontFamily: FONT.body,
      }}
    >
      <div style={{ width: 54 * u, height: 54 * u, borderRadius: 14 * u, background: `${color}26`, display: 'grid', placeItems: 'center', flexShrink: 0 }}>
        <Icon name={icon} size={28 * u} color={color} />
      </div>
      <div>
        <div style={{ fontSize: 26 * u, fontWeight: 700, color: C.text }}>{title}</div>
        <div style={{ fontSize: 22 * u, color: C.muted, marginTop: 2 * u }}>{text}</div>
      </div>
    </div>
  );
};
