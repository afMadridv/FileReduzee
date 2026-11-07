import React from 'react';
import { Composition } from 'remotion';
import { FPS } from './theme';
import { DURATION, FileReduzeeVideo } from './Video';

// Dos composiciones, un solo guion. Cada escena lee el tamaño del cuadro
// (lib/anim.ts → useLayout) y se acomoda: en 9:16 apila y usa el celular;
// en 16:9 pone lado a lado y usa el navegador de escritorio.
export const Root: React.FC = () => (
  <>
    <Composition id="Vertical" component={FileReduzeeVideo} defaultProps={{ vertical: true }} durationInFrames={DURATION} fps={FPS} width={1080} height={1920} />
    <Composition id="Horizontal" component={FileReduzeeVideo} defaultProps={{ vertical: false }} durationInFrames={DURATION} fps={FPS} width={1920} height={1080} />
  </>
);
