import React from 'react';
import { AbsoluteFill, OffthreadVideo, staticFile, useCurrentFrame } from 'remotion';
import { CLIPS, ClipId } from '../data';

// Grabación real de la interfaz si ya está en public/grabaciones/ (y marcada
// `listo` en data.ts); si no, la interfaz recreada en código. Las escenas no
// saben cuál de las dos se está usando.
export const Clip: React.FC<{ id: ClipId; fallback: (t: number) => React.ReactNode }> = ({ id, fallback }) => {
  const t = useCurrentFrame();
  const clip = CLIPS[id];
  if (!clip.listo) return <>{fallback(t)}</>;
  return (
    <AbsoluteFill>
      <OffthreadVideo
        src={staticFile(`grabaciones/${clip.archivo}`)}
        trimBefore={clip.desde}
        muted
        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
      />
    </AbsoluteFill>
  );
};
