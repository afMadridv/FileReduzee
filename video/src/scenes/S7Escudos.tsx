import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { Background, Heading, Icon, Soft, Toast } from '../components/ui';
import { ESCUDOS } from '../data';
import { ramp, useEnter, useLayout } from '../lib/anim';
import { C, FONT } from '../theme';

// 0:51–0:58 · Confianza: lo que la app rechaza antes de abrir un archivo.
export const S7Escudos: React.FC = () => {
  const frame = useCurrentFrame();
  const { u, vertical } = useLayout();
  const shield = useEnter(4);
  const w = (vertical ? 920 : 640) * u;
  return (
    <AbsoluteFill>
      <Background glow={C.ok} />
      <AbsoluteFill style={{ flexDirection: vertical ? 'column' : 'row', alignItems: 'center', justifyContent: 'center', gap: (vertical ? 50 : 100) * u, padding: 80 * u }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 30 * u, maxWidth: (vertical ? 920 : 720) * u }}>
          <div style={{ transform: `scale(${0.7 + shield * 0.3})`, opacity: shield, alignSelf: 'flex-start' }}>
            <Icon name="shield" size={120 * u} color={C.ok} stroke={1.6} />
          </div>
          <Heading kicker="Seguridad" title={<>Revisa cada archivo <Soft>antes de abrirlo.</Soft></>} />
          <div style={{ fontFamily: FONT.mono, fontSize: 24 * u, color: C.muted, opacity: ramp(frame, 120, 140) }}>
            CSP estricta · DOMPurify · npm audit en cada push
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 * u }}>
          {ESCUDOS.map((e, i) => (
            <Toast key={e.titulo} icon="x" color={C.bad} title={`${e.titulo}: rechazada`} text={e.texto} delay={20 + i * 22} width={w} from="right" />
          ))}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
