// Lectura de Google Sheets y reglas comunes de citas. Se usa solo en el servidor:
// los teléfonos y correos sirven para cruzar y nunca salen en una respuesta.
const crypto = require('crypto');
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

// ---------- Acceso privado ----------
// GOOGLE_SA_JSON (variable de Vercel) es la clave de una cuenta de servicio de Google con la que se comparten los Excel como lector.
let pase = null, hasta = 0;
function token() {
  if (!pase || Date.now() > hasta) {
    hasta = Date.now() + 50 * 60e3;
    pase = pedirToken().catch((e) => { pase = null; throw e; });
  }
  return pase;
}
async function pedirToken() {
  const sa = JSON.parse(process.env.GOOGLE_SA_JSON);
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const base = b64({ alg: 'RS256', typ: 'JWT' }) + '.' + b64({
    iss: sa.client_email, scope: 'https://www.googleapis.com/auth/spreadsheets.readonly',
    aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600
  });
  const firma = crypto.createSign('RSA-SHA256').update(base).sign(sa.private_key).toString('base64url');
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: base + '.' + firma })
  });
  const j = await r.json();
  if (!j.access_token) throw new Error('Google no aceptó la clave de GOOGLE_SA_JSON');
  return j.access_token;
}
async function privado(id, tab, cols) {
  const q = new URLSearchParams({ majorDimension: 'COLUMNS', valueRenderOption: 'UNFORMATTED_VALUE', dateTimeRenderOption: 'FORMATTED_STRING' });
  const t = `'${tab.replace(/'/g, "''")}'!`;
  (cols ? cols.map((c) => `${c}:${c}`) : ['A:Z']).forEach((r) => q.append('ranges', t + r));
  const r = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${id}/values:batchGet?${q}`, { headers: { authorization: 'Bearer ' + (await token()) } });
  const j = await r.json();
  // 400 "Unable to parse range": la pestaña no existe
  if (r.status === 400 && /parse range/i.test((j.error || {}).message || '')) return { head: [], rows: [] };
  if (!r.ok) throw new Error('Sin acceso privado (' + r.status + ')');
  const C = cols ? j.valueRanges.map((v) => (v.values || [])[0] || []) : j.valueRanges[0].values || [];
  const n = Math.max(0, ...C.map((c) => c.length));
  const all = Array.from({ length: n }, (_, i) => C.map((c) => (c[i] == null ? '' : String(c[i]))));
  return { head: all[0] || [], rows: all.slice(1).filter((x) => x.some((v) => v !== '')) };
}
// Lectura por el enlace "cualquiera con el enlace"
async function porEnlace(id, tab, cols) {
  const q = new URLSearchParams({ tqx: 'out:csv', headers: '1', sheet: tab });
  if (cols) q.set('tq', 'select ' + cols.join(','));
  const r = await fetch(`https://docs.google.com/spreadsheets/d/${id}/gviz/tq?${q}`);
  const t = await r.text();
  if (!r.ok || /^\s*</.test(t)) throw new Error('No se pudo leer la pestaña ' + tab);
  const all = csv(t);
  return { head: all[0] || [], rows: all.slice(1) };
}
// Lee solo las columnas pedidas (todas si no se indican). Devuelve { head, rows, modo }.
// Mientras un Excel no esté compartido con la cuenta de servicio, se lee por el enlace.
async function leer(id, tab, cols) {
  if (process.env.GOOGLE_SA_JSON) {
    try { return { ...(await privado(id, tab, cols)), modo: 'privado' }; } catch (e) { console.warn(tab + ': ' + e.message); }
  }
  return { ...(await porEnlace(id, tab, cols)), modo: 'enlace' };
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
