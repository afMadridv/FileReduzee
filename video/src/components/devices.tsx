import React from 'react';
import { C, FONT } from '../theme';

// Marcos de dispositivo en CSS. El contenido se diseña a tamaño nativo
// (navegador 1440×900, celular 390×844) y se escala entero: las grabaciones
// reales encajan sin recortes si se graban a esa proporción (ver GUION.md).

export const BROWSER = { w: 1440, h: 900, bar: 44 };
export const PHONE = { w: 390, h: 844 };

export const Browser: React.FC<{ width: number; children: React.ReactNode; url?: string }> = ({ width, children, url = 'filereduzee.vercel.app' }) => {
  const k = width / BROWSER.w;
  return (
    <div style={{ width, height: BROWSER.h * k, borderRadius: 16 * k, overflow: 'hidden', border: `1px solid ${C.line}`, boxShadow: '0 50px 90px rgba(0,0,0,.6)', background: C.bg }}>
      <div style={{ width: BROWSER.w, height: BROWSER.h, transform: `scale(${k})`, transformOrigin: 'top left' }}>
        <div style={{ height: BROWSER.bar, background: '#1a1c28', display: 'flex', alignItems: 'center', gap: 8, padding: '0 16px', borderBottom: `1px solid ${C.line}` }}>
          {['#ff5f57', '#febc2e', '#28c840'].map((c) => <div key={c} style={{ width: 12, height: 12, borderRadius: 6, background: c }} />)}
          <div style={{ marginLeft: 16, width: 460, height: 28, borderRadius: 8, background: '#0e1018', display: 'flex', alignItems: 'center', padding: '0 12px', fontFamily: FONT.body, fontSize: 14, color: C.muted }}>
            <span style={{ color: C.ok, marginRight: 4 }}>https://</span>{url}
          </div>
        </div>
        <div style={{ height: BROWSER.h - BROWSER.bar, position: 'relative', overflow: 'hidden' }}>{children}</div>
      </div>
    </div>
  );
};

export const Phone: React.FC<{ height: number; children: React.ReactNode }> = ({ height, children }) => {
  const bezel = height * 0.022;
  const screenH = height - bezel * 2;
  const k = screenH / PHONE.h;
  const screenW = PHONE.w * k;
  return (
    <div style={{ width: screenW + bezel * 2, height, padding: bezel, background: 'linear-gradient(145deg, #2c2f42, #12131c)', borderRadius: height * 0.075, border: '1px solid #3a3d55', boxShadow: '0 50px 90px rgba(0,0,0,.65)' }}>
      <div style={{ width: screenW, height: screenH, borderRadius: height * 0.058, overflow: 'hidden', background: C.bg, position: 'relative' }}>
        <div style={{ width: PHONE.w, height: PHONE.h, transform: `scale(${k})`, transformOrigin: 'top left', position: 'relative' }}>{children}</div>
        <div style={{ position: 'absolute', top: screenH * 0.014, left: '50%', width: screenW * 0.3, height: screenH * 0.034, transform: 'translateX(-50%)', borderRadius: 999, background: '#05060a' }} />
      </div>
    </div>
  );
};
