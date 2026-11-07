import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { Background, Heading, Icon, Soft } from '../components/ui';
import { CONVERSIONES, FAMILIAS } from '../data';
import { countUp, ramp, useLayout } from '../lib/anim';
import { C, FONT } from '../theme';

const total = FAMILIAS.reduce((s, f) => s + f.formatos.length, 0);

// 0:43–0:51 · Amplitud: contador de formatos, familias que se arman y un
// carrusel de conversiones reales.
export const S6Formatos: React.FC = () => {
  const frame = useCurrentFrame();
  const { u, vertical } = useLayout();
  const n = countUp(frame, 10, 70, total);

  // Carrusel: una conversión cada 18 frames.
  const idx = Math.floor(Math.max(0, frame - 80) / 18) % CONVERSIONES.length;
  const local = (Math.max(0, frame - 80) % 18) / 18;
  const [from, to] = CONVERSIONES[idx];
  const swap = interpolate(local, [0, 0.25, 0.85, 1], [0, 1, 1, 0]);

  return (
    <AbsoluteFill>
      <Background glow={C.accent} />
      <AbsoluteFill style={{ flexDirection: 'column', alignItems: vertical ? 'flex-start' : 'center', justifyContent: 'center', gap: 44 * u, padding: `0 ${(vertical ? 70 : 120) * u}px` }}>
        <div style={{ display: 'flex', flexDirection: vertical ? 'column' : 'row', alignItems: vertical ? 'flex-start' : 'center', gap: (vertical ? 20 : 70) * u, alignSelf: 'stretch', justifyContent: 'space-between' }}>
          <Heading kicker="Convertir" title={<>De casi cualquier<br />formato, <Soft>a otro.</Soft></>} />
          <div style={{ textAlign: vertical ? 'left' : 'right' }}>
            <div style={{ fontFamily: FONT.display, fontWeight: 700, fontSize: 200 * u, lineHeight: 0.9, color: C.accent200, fontVariantNumeric: 'tabular-nums' }}>{n}</div>
            <div style={{ fontFamily: FONT.mono, fontSize: 28 * u, color: C.muted }}>formatos de entrada</div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 24 * u, fontFamily: FONT.mono, fontSize: 64 * u, color: C.text, opacity: frame > 80 ? 1 : 0, alignSelf: vertical ? 'center' : 'auto' }}>
          <span style={{ opacity: swap, transform: `translateY(${(1 - swap) * 20 * u}px)` }}>{from}</span>
          <Icon name="arrow" size={60 * u} color={C.accent} stroke={2.4} />
          <span style={{ opacity: swap, color: C.accent200, transform: `translateY(${(1 - swap) * -20 * u}px)` }}>{to}</span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: vertical ? '1fr' : '1fr 1fr', gap: 18 * u, alignSelf: 'stretch' }}>
          {FAMILIAS.map((f, fi) => {
            const color = C[f.color];
            return (
              <div key={f.nombre} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 * u, padding: `${16 * u}px ${20 * u}px`, borderRadius: 18 * u, border: `1px solid ${C.line}`, background: 'rgba(255,255,255,.03)', opacity: ramp(frame, 20 + fi * 10, 34 + fi * 10) }}>
                <span style={{ fontFamily: FONT.body, fontWeight: 600, fontSize: 26 * u, color: C.text, marginRight: 8 * u }}>{f.nombre}</span>
                {f.formatos.map((x, i) => {
                  const p = ramp(frame, 30 + fi * 10 + i * 3, 40 + fi * 10 + i * 3);
                  return (
                    <span key={x} style={{ fontFamily: FONT.mono, fontSize: 20 * u, padding: `${4 * u}px ${10 * u}px`, borderRadius: 8 * u, background: `${color}22`, color, opacity: p, transform: `scale(${0.7 + p * 0.3})` }}>{x}</span>
                  );
                })}
              </div>
            );
          })}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
