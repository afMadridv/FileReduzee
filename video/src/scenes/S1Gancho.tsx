import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { Background, Icon, Toast } from '../components/ui';
import { countUp, ramp, useEnter, useLayout } from '../lib/anim';
import { C, FONT } from '../theme';

// 0:00–0:04 · El problema en 4 segundos: un archivo que no entra.
export const S1Gancho: React.FC = () => {
  const frame = useCurrentFrame();
  const { u, vertical } = useLayout();
  const icon = useEnter(2);
  const mb = countUp(frame, 6, 40, 48);
  const over = ramp(frame, 30, 60);
  const shake = frame > 60 && frame < 76 ? Math.sin(frame * 2.2) * 10 * u : 0;
  const limit = 25 / 48;

  return (
    <AbsoluteFill>
      <Background glow={C.bad} />
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', gap: 50 * u, flexDirection: 'column' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 36 * u, transform: `translateX(${shake}px) scale(${0.8 + icon * 0.2})`, opacity: icon }}>
          <Icon name="file" size={(vertical ? 170 : 150) * u} color={C.text} stroke={1.4} />
          <div>
            <div style={{ fontFamily: FONT.display, fontWeight: 700, fontSize: (vertical ? 190 : 180) * u, lineHeight: 0.9, color: C.text, fontVariantNumeric: 'tabular-nums' }}>
              {mb}<span style={{ fontSize: 70 * u, color: C.muted }}> MB</span>
            </div>
            <div style={{ fontFamily: FONT.mono, fontSize: 28 * u, color: C.muted }}>video-whatsapp.mp4</div>
          </div>
        </div>
        <div style={{ width: (vertical ? 860 : 900) * u }}>
          <div style={{ position: 'relative', height: 26 * u, borderRadius: 26 * u, background: 'rgba(255,255,255,.08)', overflow: 'hidden' }}>
            <div style={{ position: 'absolute', inset: 0, width: `${interpolate(over, [0, 1], [0, 1]) * 100}%`, background: `linear-gradient(90deg, ${C.accent} 0%, ${C.accent} ${limit * 100}%, ${C.bad} ${limit * 100}%)` }} />
            <div style={{ position: 'absolute', left: `${limit * 100}%`, top: -10 * u, bottom: -10 * u, width: 4 * u, background: C.text }} />
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: FONT.mono, fontSize: 24 * u, color: C.muted, marginTop: 12 * u }}>
            <span>0</span>
            <span style={{ marginLeft: `${limit * 100 - 12}%`, color: C.text }}>límite 25 MB</span>
            <span style={{ color: C.bad }}>48 MB</span>
          </div>
        </div>
        <Toast icon="alert" color={C.bad} title="No se pudo adjuntar" text="El archivo supera el límite de 25 MB" delay={62} width={(vertical ? 860 : 760) * u} from="top" />
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
