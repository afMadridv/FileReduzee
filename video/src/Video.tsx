import React from 'react';
import { linearTiming, TransitionPresentation, TransitionSeries } from '@remotion/transitions';
import { fade } from '@remotion/transitions/fade';
import { slide } from '@remotion/transitions/slide';
import { wipe } from '@remotion/transitions/wipe';
import { Easing } from 'remotion';
import { S1Gancho } from './scenes/S1Gancho';
import { S2Marca } from './scenes/S2Marca';
import { S3Comprimir } from './scenes/S3Comprimir';
import { S4Privacidad } from './scenes/S4Privacidad';
import { S5Convertir } from './scenes/S5Convertir';
import { S6Formatos } from './scenes/S6Formatos';
import { S7Escudos } from './scenes/S7Escudos';
import { S8Cierre } from './scenes/S8Cierre';

// Guion (30 fps). Ver GUION.md para el detalle segundo a segundo. Cada
// transición se superpone a dos escenas y resta del total.
export const SCENES = [
  { id: 'gancho', C: S1Gancho, frames: 120 },
  { id: 'marca', C: S2Marca, frames: 150 },
  { id: 'comprimir', C: S3Comprimir, frames: 390 },
  { id: 'privacidad', C: S4Privacidad, frames: 240 },
  { id: 'convertir', C: S5Convertir, frames: 480 },
  { id: 'formatos', C: S6Formatos, frames: 270 },
  { id: 'escudos', C: S7Escudos, frames: 210 },
  { id: 'cierre', C: S8Cierre, frames: 240 },
] as const;

const T = 18;
const timing = linearTiming({ durationInFrames: T, easing: Easing.inOut(Easing.cubic) });

// En vertical se desliza hacia arriba (gesto natural de un feed); en
// horizontal, de derecha a izquierda (lectura de una web).
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- presentaciones de distinto tipo en una lista
const presentations = (vertical: boolean): TransitionPresentation<any>[] => [
  fade(),
  slide({ direction: vertical ? 'from-bottom' : 'from-right' }),
  wipe({ direction: vertical ? 'from-bottom' : 'from-right' }),
  slide({ direction: vertical ? 'from-bottom' : 'from-right' }),
  fade(),
  slide({ direction: vertical ? 'from-bottom' : 'from-right' }),
  fade(),
];

export const DURATION = SCENES.reduce((s, sc) => s + sc.frames, 0) - T * (SCENES.length - 1);

export const FileReduzeeVideo: React.FC<{ vertical: boolean }> = ({ vertical }) => {
  const p = presentations(vertical);
  return (
    <TransitionSeries>
      {SCENES.flatMap(({ id, C, frames }, i) => {
        const seq = (
          <TransitionSeries.Sequence key={id} durationInFrames={frames} name={id}>
            <C />
          </TransitionSeries.Sequence>
        );
        return i === SCENES.length - 1 ? [seq] : [seq, <TransitionSeries.Transition key={`${id}-t`} presentation={p[i]} timing={timing} />];
      })}
    </TransitionSeries>
  );
};
