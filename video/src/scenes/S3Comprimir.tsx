import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { Clip } from '../components/Clip';
import { Browser, Phone } from '../components/devices';
import { MockComprimir } from '../components/mocks';
import { Background, Heading, Soft, Toast } from '../components/ui';
import { float, useEnter, useLayout } from '../lib/anim';
import { C } from '../theme';

// 0:08–0:20 · UI real: pestaña Comprimir. Se sueltan tres archivos, la cola
// los procesa uno por uno y aparecen las cifras. Las tarjetas flotantes van
// sincronizadas con el momento en que cada archivo termina en la grabación.
const LLAMADAS = [
  { at: 112, icon: 'check', color: C.ok, title: 'PNG −86 %', text: 'Misma resolución, a simple vista igual' },
  { at: 160, icon: 'file', color: C.doc, title: 'PDF sin pérdida', text: 'Fuera metadatos y objetos sobrantes' },
  { at: 208, icon: 'bolt', color: C.warn, title: 'Vídeo −54 %', text: 'ffmpeg corriendo dentro del navegador' },
  { at: 262, icon: 'shield', color: C.accent, title: 'Nunca más grande', text: 'Si no mejora, te devuelve el original' },
];

export const S3Comprimir: React.FC = () => {
  const frame = useCurrentFrame();
  const { u, vertical, width, height } = useLayout();
  const enter = useEnter(0, 18);
  const y = (1 - enter) * 240 * u + float(frame, 8 * u, 130);

  if (vertical) {
    return (
      <AbsoluteFill>
        <Background />
        <AbsoluteFill style={{ alignItems: 'center', padding: `${90 * u}px ${60 * u}px`, gap: 36 * u }}>
          <div style={{ alignSelf: 'flex-start' }}>
            <Heading kicker="Comprimir" title={<>Suelta. <Soft>Listo.</Soft></>} />
          </div>
          <div style={{ transform: `translateY(${y}px)`, opacity: enter }}>
            <Phone height={height * 0.5}>
              <Clip id="comprimirV" fallback={(t) => <MockComprimir t={t} mobile />} />
            </Phone>
          </div>
          {/* De a una: cada llamada reemplaza a la anterior debajo del celular. */}
          <div style={{ position: 'relative', width: width - 120 * u, height: 130 * u }}>
            {LLAMADAS.map((l, i) => {
              const next = LLAMADAS[i + 1]?.at ?? 10_000;
              const out = interpolate(frame, [next - 6, next], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
              if (frame < l.at - 2 || out <= 0) return null;
              return (
                <div key={l.title} style={{ position: 'absolute', inset: 0, opacity: out }}>
                  <Toast icon={l.icon} color={l.color} title={l.title} text={l.text} delay={l.at} width={width - 120 * u} from="left" />
                </div>
              );
            })}
          </div>
        </AbsoluteFill>
      </AbsoluteFill>
    );
  }

  return (
    <AbsoluteFill>
      <Background />
      <AbsoluteFill style={{ flexDirection: 'row', alignItems: 'center', padding: `0 ${70 * u}px`, gap: 50 * u }}>
        <div style={{ transform: `translateY(${y}px) perspective(${2400 * u}px) rotateY(${interpolate(enter, [0, 1], [-14, -4])}deg)`, opacity: enter }}>
          <Browser width={1180 * u}>
            <Clip id="comprimirH" fallback={(t) => <MockComprimir t={t} mobile={false} />} />
          </Browser>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 * u, flex: 1 }}>
          <Heading kicker="Comprimir" title={<>Suelta.<br /><Soft>Listo.</Soft></>} size={66} />
          <div style={{ height: 10 * u }} />
          {LLAMADAS.map((l) => (
            <Toast key={l.title} icon={l.icon} color={l.color} title={l.title} text={l.text} delay={l.at} width={520 * u} from="right" />
          ))}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
