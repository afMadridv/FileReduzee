import React from 'react';
import { AbsoluteFill, interpolate, Sequence, useCurrentFrame } from 'remotion';
import { Clip } from '../components/Clip';
import { Browser, Phone } from '../components/devices';
import { MockConvertir, MockWord } from '../components/mocks';
import { Background, Heading, Icon, Soft } from '../components/ui';
import { float, ramp, useEnter, useLayout } from '../lib/anim';
import { C, FONT } from '../theme';

// 0:28–0:43 · UI real: pestaña Convertir. Un formulario PDF (logo, tablas,
// celdas combinadas, firmas) pasa a DOCX y se abre en el procesador de texto:
// sigue siendo una tabla editable de una sola página.
const CHIPS = ['Tablas reales', 'Celdas combinadas', 'Logo y firmas en su lugar', 'Misma hoja y márgenes'];
const WORD_AT = 220;

// Ventana del documento resultante (sin marca de ningún programa).
const DocWindow: React.FC<{ width: number }> = ({ width }) => {
  const k = width / 700;
  return (
    <div style={{ width, height: 900 * k, borderRadius: 14 * k, overflow: 'hidden', border: `1px solid ${C.line}`, boxShadow: '0 50px 90px rgba(0,0,0,.6)' }}>
      <div style={{ width: 700, height: 900, transform: `scale(${k})`, transformOrigin: 'top left' }}>
        <div style={{ height: 40, background: '#2b2e3d', display: 'flex', alignItems: 'center', padding: '0 16px', fontFamily: FONT.body, fontSize: 14, color: '#d6d7e0' }}>
          formulario-contratista.docx
        </div>
        <div style={{ height: 860, position: 'relative' }}>
          <Clip id="wordH" fallback={(t) => <MockWord t={t} />} />
        </div>
      </div>
    </div>
  );
};

const Chips: React.FC<{ from: number; vertical: boolean }> = ({ from, vertical }) => {
  const frame = useCurrentFrame();
  const { u } = useLayout();
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', flexDirection: vertical ? 'row' : 'column', gap: 14 * u }}>
      {CHIPS.map((c, i) => {
        const p = ramp(frame, from + i * 12, from + 14 + i * 12);
        return (
          <span key={c} style={{ display: 'inline-flex', gap: 12 * u, alignItems: 'center', fontFamily: FONT.body, fontSize: 30 * u, padding: `${12 * u}px ${20 * u}px`, borderRadius: 14 * u, background: 'rgba(95,211,160,.12)', border: `1px solid ${C.ok}55`, color: C.text, opacity: p, transform: `scale(${0.9 + p * 0.1})`, alignSelf: 'flex-start' }}>
            <Icon name="check" size={30 * u} color={C.ok} stroke={2.6} />{c}
          </span>
        );
      })}
    </div>
  );
};

export const S5Convertir: React.FC = () => {
  const frame = useCurrentFrame();
  const { u, vertical, height } = useLayout();
  const enter = useEnter(0, 18);
  const word = ramp(frame, WORD_AT, WORD_AT + 30);

  if (vertical) {
    return (
      <AbsoluteFill>
        <Background />
        <AbsoluteFill style={{ alignItems: 'center', padding: `${90 * u}px ${60 * u}px`, gap: 36 * u }}>
          <div style={{ alignSelf: 'flex-start' }}>
            <Heading kicker="Convertir" title={<>PDF a Word,<br /><Soft>con sus tablas.</Soft></>} />
          </div>
          <div style={{ position: 'relative', height: height * 0.5, width: '100%', display: 'flex', justifyContent: 'center' }}>
            <div style={{ position: 'absolute', opacity: enter * (1 - word), transform: `translateY(${(1 - enter) * 240 * u + float(frame, 8 * u, 130)}px) scale(${1 - word * 0.1})` }}>
              <Phone height={height * 0.5}>
                <Clip id="convertirV" fallback={(t) => <MockConvertir t={t} mobile />} />
              </Phone>
            </div>
            <Sequence from={WORD_AT} layout="none">
              <div style={{ position: 'absolute', left: '50%', opacity: word, transform: `translateX(-50%) translateY(${(1 - word) * 120 * u}px)` }}>
                <DocWindow width={760 * u} />
              </div>
            </Sequence>
          </div>
          <Chips from={WORD_AT + 40} vertical />
        </AbsoluteFill>
      </AbsoluteFill>
    );
  }

  const slideApp = interpolate(word, [0, 1], [0, -260 * u]);
  return (
    <AbsoluteFill>
      <Background />
      <AbsoluteFill style={{ padding: `${60 * u}px ${70 * u}px` }}>
        <Heading kicker="Convertir" title={<>PDF a Word, <Soft>con sus tablas.</Soft></>} size={62} />
        <div style={{ position: 'relative', flex: 1, marginTop: 30 * u }}>
          <div style={{ position: 'absolute', left: 0, top: 0, opacity: enter * (1 - word * 0.55), transform: `translate(${slideApp}px, ${(1 - enter) * 240 * u + float(frame, 8 * u, 130)}px) scale(${1 - word * 0.12})`, transformOrigin: 'left top' }}>
            <Browser width={1100 * u}>
              <Clip id="convertirH" fallback={(t) => <MockConvertir t={t} mobile={false} />} />
            </Browser>
          </div>
          <Sequence from={WORD_AT} layout="none">
            <div style={{ position: 'absolute', left: 620 * u, top: -30 * u, opacity: word, transform: `translateX(${(1 - word) * 300 * u}px) rotate(${(1 - word) * 4}deg)` }}>
              <DocWindow width={580 * u} />
            </div>
            <div style={{ position: 'absolute', right: 0, top: 120 * u }}>
              <Chips from={40} vertical={false} />
            </div>
          </Sequence>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
