import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { Background, Heading, Icon, Soft } from '../components/ui';
import { ramp, useEnter, useLayout } from '../lib/anim';
import { C, FONT } from '../theme';

// 0:20–0:28 · La propuesta de valor: el archivo no sale del equipo. Un
// archivo intenta subir a la nube, rebota, y tres contadores se quedan en 0.
export const S4Privacidad: React.FC = () => {
  const frame = useCurrentFrame();
  const { u, vertical } = useLayout();
  const up = ramp(frame, 20, 55);
  const back = ramp(frame, 58, 80);
  const fileY = interpolate(up, [0, 1], [0, -220 * u]) + interpolate(back, [0, 1], [0, 220 * u]);
  const blocked = frame > 55;
  const cloud = useEnter(8);

  const contadores = [
    { label: 'bytes subidos', value: '0' },
    { label: 'servidores', value: '0' },
    { label: 'pedidos a terceros', value: '0' },
  ];

  const anim = (
    <div style={{ position: 'relative', width: 420 * u, height: 520 * u }}>
      <div style={{ position: 'absolute', left: '50%', top: 0, transform: `translateX(-50%) scale(${0.8 + cloud * 0.2})`, opacity: cloud }}>
        <Icon name="cloud" size={190 * u} color={blocked ? C.bad : C.muted} stroke={1.4} />
        {blocked && (
          <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', opacity: ramp(frame, 55, 62) }}>
            <Icon name="x" size={110 * u} color={C.bad} stroke={2.4} />
          </div>
        )}
      </div>
      <div style={{ position: 'absolute', left: '50%', bottom: 20 * u, transform: `translateX(-50%) translateY(${fileY}px)` }}>
        <div style={{ width: 150 * u, height: 150 * u, borderRadius: 28 * u, background: C.panel, border: `1px solid ${C.accent}`, display: 'grid', placeItems: 'center', boxShadow: `0 0 ${50 * u}px ${C.accent}55` }}>
          <Icon name="lock" size={70 * u} color={C.accent200} />
        </div>
      </div>
    </div>
  );

  const counters = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 * u }}>
      {contadores.map((c, i) => {
        const p = ramp(frame, 85 + i * 14, 100 + i * 14);
        return (
          <div key={c.label} style={{ display: 'flex', alignItems: 'baseline', gap: 22 * u, opacity: p, transform: `translateX(${(1 - p) * 40 * u}px)` }}>
            <span style={{ fontFamily: FONT.display, fontWeight: 700, fontSize: 110 * u, lineHeight: 1, color: C.accent200, width: 90 * u }}>{c.value}</span>
            <span style={{ fontFamily: FONT.body, fontSize: 38 * u, color: C.text }}>{c.label}</span>
          </div>
        );
      })}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 * u, marginTop: 14 * u, opacity: ramp(frame, 140, 160) }}>
        {['WebAssembly', 'ffmpeg.wasm', 'pdf.js', 'sin cuentas', 'sin cookies'].map((s) => (
          <span key={s} style={{ fontFamily: FONT.mono, fontSize: 24 * u, padding: `${8 * u}px ${16 * u}px`, borderRadius: 10 * u, border: `1px solid ${C.accent}55`, background: `${C.accent}1f`, color: C.text }}>{s}</span>
        ))}
      </div>
    </div>
  );

  return (
    <AbsoluteFill>
      <Background glow={C.accent600} />
      <AbsoluteFill style={{ flexDirection: vertical ? 'column' : 'row', alignItems: 'center', justifyContent: 'center', gap: (vertical ? 50 : 110) * u, padding: 90 * u }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 40 * u, maxWidth: (vertical ? 920 : 820) * u }}>
          <Heading kicker="Privacidad" title={<>Tu archivo <Soft>no sale</Soft><br />de tu equipo.</>} />
          {!vertical && counters}
        </div>
        {anim}
        {vertical && counters}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
