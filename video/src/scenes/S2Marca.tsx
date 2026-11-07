import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { Background } from '../components/ui';
import { BRAND } from '../data';
import { ramp, useEnter, useLayout } from '../lib/anim';
import { C, FONT } from '../theme';

// 0:03–0:08 · Marca: el nombre letra por letra y la promesa.
export const S2Marca: React.FC = () => {
  const frame = useCurrentFrame();
  const { u, vertical } = useLayout();
  const size = (vertical ? 128 : 170) * u;
  const tag = useEnter(40);
  const claim = useEnter(54);
  const line = ramp(frame, 30, 70);
  const zoom = interpolate(frame, [0, 150], [1, 1.05]);

  return (
    <AbsoluteFill>
      <Background />
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', textAlign: 'center', transform: `scale(${zoom})` }}>
        <div style={{ display: 'flex', overflow: 'hidden', paddingBottom: size * 0.08 }}>
          {BRAND.name.split('').map((ch, i) => {
            const p = ramp(frame, 4 + i * 2, 18 + i * 2);
            return (
              <span key={i} style={{ display: 'inline-block', fontFamily: FONT.mono, fontWeight: 500, fontSize: size, letterSpacing: size * 0.04, color: i < 4 ? C.text : C.accent, transform: `translateY(${(1 - p) * 110}%)` }}>
                {ch}
              </span>
            );
          })}
        </div>
        <div style={{ height: 6 * u, width: `${line * (vertical ? 80 : 60)}%`, background: `linear-gradient(90deg, ${C.accent600}, ${C.accent200})`, borderRadius: 6, margin: `${16 * u}px 0 ${34 * u}px` }} />
        <div style={{ fontFamily: FONT.display, fontWeight: 600, fontSize: (vertical ? 58 : 54) * u, color: C.text, opacity: claim, transform: `translateY(${(1 - claim) * 30}px)`, maxWidth: 900 * u }}>
          {BRAND.claim}
        </div>
        <div style={{ marginTop: 26 * u, display: 'inline-flex', gap: 14 * u, alignItems: 'center', padding: `${10 * u}px ${20 * u}px`, borderRadius: 999, border: `1px solid ${C.line}`, fontFamily: FONT.mono, fontSize: 24 * u, color: C.muted, opacity: tag }}>
          <span style={{ width: 12 * u, height: 12 * u, borderRadius: 99, background: C.ok, boxShadow: `0 0 ${14 * u}px ${C.ok}` }} />
          {BRAND.version} · todo ocurre en tu navegador
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
