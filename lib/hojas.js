// Lectura de Google Sheets y reglas comunes de citas. Se usa solo en el servidor:
// los teléfonos y correos sirven para cruzar y nunca salen en una respuesta.
const TZ = 'Europe/Madrid';

function csv(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (ch !== '\r') cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

// Pide solo las columnas necesarias. Devuelve { head, rows }.
async function leer(id, tab, tq) {
  const q = new URLSearchParams({ tqx: 'out:csv', headers: '1', sheet: tab });
  if (tq) q.set('tq', tq);
  const r = await fetch(`https://docs.google.com/spreadsheets/d/${id}/gviz/tq?${q}`);
  const t = await r.text();
  if (!r.ok || /^\s*</.test(t)) throw new Error('No se pudo leer la pestaña ' + tab);
  const all = csv(t);
  return { head: all[0] || [], rows: all.slice(1) };
}

const p2 = (v) => String(v).padStart(2, '0');
// Fecha y hora de España como texto "aaaa-mm-dd hh:mm:ss" (se puede comparar como texto).
function cuando(v) {
  const s = String(v == null ? '' : v).trim();
  if (/^\d{4}-\d{2}-\d{2}T/.test(s)) {
    const d = new Date(s);
    return isNaN(d) ? '' : d.toLocaleString('sv-SE', { timeZone: TZ });
  }
  let m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) return `${m[3]}-${p2(m[2])}-${p2(m[1])} ${p2(m[4] || 0)}:${m[5] || '00'}:${m[6] || '00'}`;
  m = s.match(/^(\d{4}-\d{2}-\d{2})(?:\s+(\d{1,2}):(\d{2}))?/);
  if (m) return `${m[1]} ${p2(m[2] || 0)}:${m[3] || '00'}:00`;
  const n = Number(s.replace(',', '.'));
  if (s && n > 40000 && n < 80000) {
    return new Date(Date.UTC(1899, 11, 30) + Math.round(n * 86400) * 1000).toISOString().slice(0, 19).replace('T', ' ');
  }
  return '';
}
const hoy = () => new Date().toLocaleDateString('sv-SE', { timeZone: TZ });
const tel = (v) => { const d = String(v || '').replace(/\D/g, '').slice(-9); return d.length === 9 ? d : ''; };

// [agenda, asistió, venta, venta carencia, carencia]
function resultado(calificacion) {
  const s = String(calificacion || '').trim().toUpperCase();
  const v = s === 'VENTA' ? 1 : 0, vc = s === 'VENTA CARENCIA' ? 1 : 0, c = s === 'CARENCIA' ? 1 : 0;
  return [1, v || vc || c || s === 'ASISTIÓ' ? 1 : 0, v, vc, c];
}

module.exports = { leer, cuando, hoy, tel, resultado };
