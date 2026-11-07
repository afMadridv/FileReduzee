import React from 'react';
import { interpolate } from 'remotion';
import { COLA } from '../data';
import { fmt, ramp } from '../lib/anim';
import { C, FONT } from '../theme';
import { Bar, Icon } from './ui';

// Interfaz de FileReduzee recreada en código, con los mismos textos y colores
// que la app. Sirve de reemplazo hasta tener las grabaciones reales y de guía
// de qué tiene que pasar en cada grabación. `t` es el frame local de la
// escena; `mobile` cambia a la versión de celular (≤ 900 px en la app).

const TopBar: React.FC<{ tab: 'comprimir' | 'convertir'; mobile: boolean }> = ({ tab, mobile }) => (
  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: mobile ? '58px 20px 14px' : '22px 40px', borderBottom: `1px solid ${C.line}` }}>
    <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
      <span style={{ fontFamily: FONT.mono, fontWeight: 500, letterSpacing: 3, fontSize: mobile ? 15 : 17, color: C.text }}>FILEREDUZEE</span>
      {!mobile && <span style={{ fontFamily: FONT.mono, fontSize: 12, color: C.muted }}>v0.6 · wasm</span>}
    </div>
    <div style={{ display: 'flex', gap: 6, padding: 4, borderRadius: 10, border: `1px solid ${C.line}` }}>
      {(['comprimir', 'convertir'] as const).map((id) => (
        <span
          key={id}
          style={{
            fontFamily: FONT.body,
            fontSize: mobile ? 13 : 14,
            padding: mobile ? '6px 10px' : '7px 16px',
            borderRadius: 7,
            background: tab === id ? C.accent : 'transparent',
            color: tab === id ? '#14121f' : C.muted,
            fontWeight: 600,
          }}
        >
          {id === 'comprimir' ? 'Comprimir' : 'Convertir'}
        </span>
      ))}
    </div>
  </div>
);

const Hero: React.FC<{ word: string; mobile: boolean }> = ({ word, mobile }) => (
  <div style={{ fontFamily: FONT.display, fontWeight: 700, fontSize: mobile ? 46 : 76, lineHeight: 0.95, letterSpacing: -2, color: C.text }}>
    {word}
    <br />
    <span style={{ color: C.accent300, fontWeight: 500 }}>Tu Archivo</span>
  </div>
);

const Dropzone: React.FC<{ active: boolean; mobile: boolean; sub: string; formats: string }> = ({ active, mobile, sub, formats }) => (
  <div
    style={{
      border: `1.5px dashed ${active ? C.accent : 'rgba(233,233,237,.22)'}`,
      background: active ? 'rgba(145,132,217,.12)' : 'rgba(255,255,255,.02)',
      borderRadius: 16,
      padding: mobile ? 18 : 26,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      fontFamily: FONT.body,
    }}
  >
    <div>
      <div style={{ fontSize: mobile ? 17 : 20, fontWeight: 600, color: C.text }}>Suelta un archivo aquí</div>
      <div style={{ fontSize: mobile ? 13 : 15, color: C.muted, marginTop: 4 }}>{sub}</div>
      <div style={{ fontFamily: FONT.mono, fontSize: mobile ? 11 : 13, color: C.muted, marginTop: 10 }}>{formats}</div>
    </div>
    <Icon name="upload" size={mobile ? 30 : 40} color={active ? C.accent : C.muted} />
  </div>
);

// Archivos que vuelan hacia la zona de soltar (el gesto de arrastrar).
const FlyingFiles: React.FC<{ t: number; from: number; names: string[]; mobile: boolean }> = ({ t, from, names, mobile }) => (
  <>
    {names.map((n, i) => {
      const p = ramp(t, from + i * 4, from + 22 + i * 4);
      if (p <= 0 || p >= 1) return null;
      return (
        <div
          key={n}
          style={{
            position: 'absolute',
            left: interpolate(p, [0, 1], [mobile ? 300 : 1200, mobile ? 120 : 520]) + i * 18,
            top: interpolate(p, [0, 1], [mobile ? 120 : 60, mobile ? 300 : 330]) + i * 10,
            padding: '8px 12px',
            borderRadius: 10,
            background: C.panel,
            border: `1px solid ${C.accent}`,
            fontFamily: FONT.mono,
            fontSize: 13,
            color: C.text,
            boxShadow: '0 14px 30px rgba(0,0,0,.5)',
            transform: `rotate(${(1 - p) * 8}deg)`,
          }}
        >
          {n}
        </div>
      );
    })}
  </>
);

// --- Pestaña Comprimir -----------------------------------------------------

export const MockComprimir: React.FC<{ t: number; mobile: boolean }> = ({ t, mobile }) => {
  const dropAt = 30;
  const dropped = t > dropAt + 30;
  const pad = mobile ? 20 : 40;
  // Cada archivo tarda ~45 frames; uno detrás del otro, como la app.
  const rows = COLA.map((f, i) => {
    const start = dropAt + 34 + i * 48;
    const prog = ramp(t, start, start + 44);
    return { ...f, prog, done: prog >= 1, active: prog > 0 && prog < 1 };
  });
  // "Porcentaje de reducción" muestra el último archivo terminado, contando.
  const lastIdx = rows.map((r) => r.done).lastIndexOf(true);
  const last = lastIdx >= 0 ? rows[lastIdx] : null;
  const endAt = dropAt + 34 + lastIdx * 48 + 44;
  const deltaShown = last ? Math.round(last.delta * ramp(t, endAt, endAt + 16)) : null;

  return (
    <div style={{ width: '100%', height: '100%', background: C.bg, position: 'relative', fontFamily: FONT.body }}>
      <TopBar tab="comprimir" mobile={mobile} />
      <div style={{ padding: pad, display: 'grid', gridTemplateColumns: mobile ? '1fr' : '1.3fr 1fr', gap: mobile ? 18 : 32 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: mobile ? 16 : 24 }}>
          <Hero word="Reduce" mobile={mobile} />
          <Dropzone active={t > dropAt + 10 && t < dropAt + 34} mobile={mobile} sub="o haz clic para elegir uno" formats="png / jpg / pdf / mp4 / mp3 / zip / docx" />
        </div>
        <div style={{ border: `1px solid ${C.line}`, borderRadius: 16, padding: mobile ? 16 : 24, alignSelf: 'end' }}>
          <div style={{ fontFamily: FONT.mono, fontSize: 12, letterSpacing: 2, color: C.muted, textTransform: 'uppercase' }}>Porcentaje de reducción</div>
          <div style={{ fontFamily: FONT.display, fontWeight: 700, fontSize: mobile ? 54 : 84, color: deltaShown ? C.accent200 : C.muted, lineHeight: 1.05 }}>
            {deltaShown ? `−${deltaShown}` : '—'}
            <span style={{ fontSize: mobile ? 24 : 34, color: C.muted }}>%</span>
          </div>
          <div style={{ fontFamily: FONT.mono, fontSize: mobile ? 13 : 15, color: C.muted }}>{last ? `${last.antes} → ${last.despues}` : '— → —'}</div>
        </div>
      </div>

      <div style={{ padding: `0 ${pad}px`, display: dropped ? 'flex' : 'none', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: C.muted, fontSize: 13 }}>
          <span style={{ fontFamily: FONT.mono }}>{COLA.length} archivos</span>
          {!mobile && (
            <span style={{ display: 'flex', gap: 6 }}>
              <span>Audio y vídeo</span>
              <span style={{ padding: '2px 8px', borderRadius: 6, border: `1px solid ${C.line}` }}>Equilibrado</span>
              <span style={{ padding: '2px 8px', borderRadius: 6, background: C.accent, color: '#14121f' }}>Agresivo</span>
            </span>
          )}
        </div>
        {rows.map((r, i) => (
          <div
            key={r.nombre}
            style={{
              display: 'grid',
              gridTemplateColumns: mobile ? '44px 1fr 64px' : '56px 1fr 110px 120px',
              gap: 14,
              alignItems: 'center',
              padding: mobile ? '10px 12px' : '14px 18px',
              borderRadius: 12,
              background: r.active ? 'rgba(145,132,217,.10)' : 'rgba(255,255,255,.03)',
              border: `1px solid ${r.active ? `${C.accent}66` : C.line}`,
              opacity: ramp(t, dropAt + 30 + i * 3, dropAt + 40 + i * 3),
            }}
          >
            <span style={{ fontFamily: FONT.mono, fontSize: 12, color: C.accent300, textTransform: 'uppercase' }}>{r.ext}</span>
            <div>
              <div style={{ color: C.text, fontSize: mobile ? 14 : 15 }}>{r.nombre}</div>
              <div style={{ marginTop: 6 }}><Bar value={r.prog} color={r.done ? C.ok : C.accent} height={4} /></div>
              <div style={{ fontSize: 12, color: C.muted, marginTop: 4 }}>
                {r.done ? `Listo · −${r.delta}%` : r.active ? (r.ext === 'mp4' ? 'Recodificando vídeo…' : 'Comprimiendo…') : 'En cola…'}
              </div>
            </div>
            <span style={{ fontFamily: FONT.mono, fontSize: 13, color: C.muted, textAlign: 'right' }}>{r.done ? r.despues : r.antes}</span>
            {!mobile && (
              <span style={{ textAlign: 'right', fontSize: 13, color: r.done ? C.accent300 : C.muted }}>{r.done ? 'Bajar' : '···'}</span>
            )}
          </div>
        ))}
      </div>
      <FlyingFiles t={t} from={dropAt} names={COLA.map((c) => c.nombre)} mobile={mobile} />
    </div>
  );
};

// --- Pestaña Convertir -------------------------------------------------------

export const MockConvertir: React.FC<{ t: number; mobile: boolean }> = ({ t, mobile }) => {
  const pad = mobile ? 20 : 40;
  const added = t > 40;
  const openSelect = t > 60 && t < 100;
  const start = 110;
  const prog = ramp(t, start, start + 60);
  const done = prog >= 1;
  return (
    <div style={{ width: '100%', height: '100%', background: C.bg, position: 'relative', fontFamily: FONT.body }}>
      <TopBar tab="convertir" mobile={mobile} />
      <div style={{ padding: pad, display: 'flex', flexDirection: 'column', gap: mobile ? 16 : 24 }}>
        <Hero word="Convierte" mobile={mobile} />
        <Dropzone active={t > 20 && t < 44} mobile={mobile} sub="y elige a qué formato pasarlo" formats="docx / pdf / md / png / jpg / xlsx / csv / mp4 / mp3 …" />
        {added && (
          <div style={{ border: `1px solid ${done ? `${C.ok}66` : C.line}`, borderRadius: 14, padding: mobile ? 14 : 20, background: 'rgba(255,255,255,.03)', opacity: ramp(t, 40, 52) }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: mobile ? 'wrap' : 'nowrap' }}>
              <span style={{ fontFamily: FONT.mono, fontSize: 12, color: C.accent300 }}>PDF</span>
              <div style={{ flex: 1, minWidth: 160 }}>
                <div style={{ color: C.text, fontSize: 15 }}>formulario-contratista.pdf</div>
                <div style={{ marginTop: 6 }}><Bar value={prog} color={done ? C.ok : C.accent} height={4} /></div>
                <div style={{ fontSize: 12, color: C.muted, marginTop: 4 }}>
                  {done ? 'Listo: DOCX · editable' : prog > 0 ? 'Analizando página 1 de 1…' : 'Listo para convertir'}
                </div>
              </div>
              <div style={{ position: 'relative' }}>
                <span style={{ fontSize: 13, color: C.muted, marginRight: 8 }}>a</span>
                <span style={{ padding: '8px 12px', borderRadius: 8, border: `1px solid ${openSelect ? C.accent : C.line}`, color: C.text, fontSize: 14 }}>DOCX · editable ▾</span>
                {openSelect && (
                  <div style={{ position: 'absolute', top: 40, right: 0, width: 210, background: C.panel, border: `1px solid ${C.line}`, borderRadius: 10, padding: 6, zIndex: 5, boxShadow: '0 20px 40px rgba(0,0,0,.5)' }}>
                    {['DOCX · editable', 'TXT', 'MD', 'HTML', 'PNG · una por página', 'JPG · una por página'].map((o, i) => (
                      <div key={o} style={{ padding: '7px 10px', borderRadius: 6, fontSize: 14, color: C.text, background: i === 0 ? 'rgba(145,132,217,.25)' : 'transparent' }}>{o}</div>
                    ))}
                  </div>
                )}
              </div>
              <span style={{ padding: '8px 14px', borderRadius: 8, background: done ? 'transparent' : C.accent, border: done ? `1px solid ${C.line}` : 'none', color: done ? C.muted : '#14121f', fontWeight: 600, fontSize: 14 }}>
                {done ? 'Hecho' : prog > 0 ? '···' : 'Convertir'}
              </span>
            </div>
          </div>
        )}
        {done && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: mobile ? 14 : 18, borderRadius: 14, border: `1px solid ${C.line}`, opacity: ramp(t, start + 62, start + 74) }}>
            <div>
              <div style={{ color: C.text, fontSize: 15 }}>formulario-contratista.docx</div>
              <div style={{ color: C.muted, fontSize: 12, marginTop: 2 }}>Texto con su formato, 1 tabla y 3 imágenes, reconstruidos desde el PDF.</div>
            </div>
            <span style={{ fontFamily: FONT.mono, color: C.muted, fontSize: 13 }}>27 KB · <span style={{ color: C.accent300 }}>Bajar</span></span>
          </div>
        )}
      </div>
      <FlyingFiles t={t} from={14} names={['formulario-contratista.pdf']} mobile={mobile} />
    </div>
  );
};

// --- Resultado en Word ---------------------------------------------------------
// Hoja con la tabla reconstruida: logo, barra de título, celdas grises,
// filas numeradas y columna combinada. Se arma celda por celda.

export const MockWord: React.FC<{ t: number }> = ({ t }) => {
  const rows = 12;
  return (
    <div style={{ width: '100%', height: '100%', background: '#e9eaee', display: 'flex', justifyContent: 'center', paddingTop: 30, fontFamily: 'Arial, sans-serif' }}>
      <div style={{ width: 620, height: 820, background: '#fff', boxShadow: '0 8px 30px rgba(0,0,0,.2)', padding: 34 }}>
        <div style={{ display: 'grid', gridTemplateColumns: '110px 1fr', border: '1px solid #000', opacity: ramp(t, 5, 15) }}>
          <div style={{ gridRow: 'span 3', borderRight: '1px solid #000', display: 'grid', placeItems: 'center', fontWeight: 700, color: '#1d5fa8', fontSize: 15 }}>LOGO</div>
          <div style={{ background: '#8db4e1', textAlign: 'center', fontSize: 10, padding: 3, borderBottom: '1px solid #000' }}>FORMATO</div>
          <div style={{ textAlign: 'center', fontSize: 10, padding: 10, borderBottom: '1px solid #000' }}>AUTORIZACIÓN INGRESO O SALIDA DE PERSONAL CONTRATISTA</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', background: '#d9d9d9', fontSize: 9 }}>
            {['Código: FT-021', 'Versión: 003', 'Fecha: 02/06/2022', 'Página 1 de 1'].map((c) => (
              <div key={c} style={{ padding: 3, borderRight: '1px solid #000', textAlign: 'center' }}>{c}</div>
            ))}
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '24px 120px 1fr 150px', borderLeft: '1px solid #000', borderRight: '1px solid #000', marginTop: 10, fontSize: 9 }}>
          {['#', 'CÉDULA', 'NOMBRE COMPLETO'].map((h) => (
            <div key={h} style={{ background: '#d9d9d9', border: '1px solid #000', textAlign: 'center', padding: 3, opacity: ramp(t, 15, 25) }}>{h}</div>
          ))}
          <div style={{ gridRow: `span ${rows + 1}`, background: '#f1f1f1', border: '1px solid #000', padding: 6, fontSize: 8, display: 'flex', alignItems: 'center', opacity: ramp(t, 30, 45) }}>
            RECUERDE QUE EN CASO DE ACCIDENTE SE DEBE: 1. Asegurar un medio de comunicación…
          </div>
          {Array.from({ length: rows }, (_, i) => {
            const p = ramp(t, 20 + i * 3, 30 + i * 3);
            const names = ['JAIR B.', 'JORGE A.', 'SERGIO S.'];
            return (
              <React.Fragment key={i}>
                <div style={{ border: '1px solid #000', height: 26, textAlign: 'center', paddingTop: 7, opacity: p }}>{i + 1}</div>
                <div style={{ border: '1px solid #000', height: 26, textAlign: 'right', padding: '7px 4px 0', opacity: p }}>{i < 3 ? fmt(72343842 + i * 1137) : ''}</div>
                <div style={{ border: '1px solid #000', height: 26, textAlign: 'center', paddingTop: 7, opacity: p }}>{names[i] ?? ''}</div>
              </React.Fragment>
            );
          })}
        </div>
      </div>
    </div>
  );
};
