import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { Background } from '../components/ui';
import { BRAND } from '../data';
import { ramp, useEnter, useLayout } from '../lib/anim';
import { C, FONT } from '../theme';

// 0:58–1:06 · Llamada a la acción y firma. Fundido a negro al final para que
// el bucle de Reels/Shorts corte limpio.
export const S8Cierre: React.FC = () => {
  const frame = useCurrentFrame();
  const { u, vertical } = useLayout();
  const a = useEnter(4);
  const b = useEnter(20);
  const c = useEnter(40);
  const glow = interpolate(Math.sin(frame / 12), [-1, 1], [0.5, 1]);
  const out = 1 - ramp(frame, 210, 240);
  return (
    <AbsoluteFill style={{ opacity: out }}>
      <Background />
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: 80 * u }}>
        <div style={{ fontFamily: FONT.display, fontWeight: 700, fontSize: (vertical ? 92 : 104) * u, lineHeight: 1.05, color: C.text, opacity: a, transform: `translateY(${(1 - a) * 30 * u}px)` }}>
          Gratis. Sin cuenta.<br /><span style={{ color: C.accent }}>Sin subir nada.</span>
        </div>
        <div style={{ marginTop: 50 * u, padding: `${24 * u}px ${48 * u}px`, borderRadius: 999, background: C.accent, color: '#14121f', fontFamily: FONT.mono, fontWeight: 500, fontSize: 40 * u, boxShadow: `0 0 ${70 * glow * u}px ${C.accent}aa`, opacity: b, transform: `scale(${0.9 + b * 0.1})` }}>
          {BRAND.url}
        </div>
        <div style={{ marginTop: 60 * u, fontFamily: FONT.body, fontSize: 30 * u, color: C.muted, opacity: c }}>
          Desarrollado por <span style={{ color: C.text }}>{BRAND.author}</span> · {BRAND.authorUrl}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
