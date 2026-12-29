// Leads de las pestañas extra: ?acc=sc|sv. Devuelve solo [fecha, campaña, anuncio] y, en Ser Closer, las citas por día.
// El ID de cada sheet está en las variables SHEET_SC y SHEET_SV de Vercel, nunca en el código:
// los sheets tienen datos personales y este repositorio es público.
const { leer, cuando, hoy, tel, resultado } = require('../lib/hojas');
const digits = (v) => (String(v || '').match(/\d{6,}/) || [''])[0];
const dia = (v) => cuando(v).slice(0, 10);

// Una fila por persona: dos registros son de la misma si coinciden en teléfono o en correo. Vale el primero.
function porPersona(rows) {
  const padre = rows.map((_, i) => i), visto = {};
  const raiz = (i) => { while (padre[i] !== i) i = padre[i]; return i; };
  rows.forEach((r, i) => {
    const mail = String(r.mail || '').trim().toLowerCase();
    [r.tel && 't' + r.tel, mail && 'm' + mail].filter(Boolean).forEach((k) => {
      if (visto[k] == null) visto[k] = i;
      else { const a = raiz(i), b = raiz(visto[k]); padre[Math.max(a, b)] = Math.min(a, b); }
    });
  });
  return rows.filter((_, i) => raiz(i) === i);
}

const DESDE = '2026-12-01', CAMP_DICIEMBRE = '120250907448750762'; // 17 Nov / Landing / masterclass-gratuita-en-vivo
// "Citas masterclass": plataforma, fecha, calificación setter, calificación closer. Cada fila es una agenda, sin quitar ninguna.
// Está en su propio Excel (SHEET_MC). null = falta la variable o la pestaña.
async function citasMasterclass(id) {
  if (!id) return null;
  const { head, rows } = await leer(id, 'Citas masterclass');
  if (!/plataforma/i.test(head[0] || '') && !rows.some((r) => /masterclass/i.test(r[0] || ''))) return null;
  const max = hoy(), out = {};
  rows.forEach((r) => {
    const d = dia(r[1]);
    if (!d || d < DESDE || d > max) return;
    const k = JSON.stringify([d, d.startsWith('2026-12') ? CAMP_DICIEMBRE : '']);
    const o = out[k] || (out[k] = [0, 0, 0]);
    const [a, s, v] = resultado(r[3]);
    o[0] += a; o[1] += s; o[2] += v;
  });
  return Object.entries(out).map(([k, o]) => [...JSON.parse(k), ...o]);
}

const CFG = {
  // De la URL de la landing solo se usan los IDs de campaña y anuncio
  sc: { env: 'SHEET_SC', async read(id) {
    const [h, citas] = await Promise.all([leer(id, 'Leads', ['A', 'C', 'D', 'F']), citasMasterclass(process.env.SHEET_MC)]);
    const regs = h.rows.map((c) => ({ t: cuando(c[0]), tel: tel(c[1]), mail: c[2], url: String(c[3] || '') }))
      .filter((r) => r.t).sort((a, b) => (a.t < b.t ? -1 : a.t > b.t ? 1 : 0));
    const p = (url, k) => digits((url.match(new RegExp('[?&]' + k + '=([^&#]+)')) || [])[1]);
    return { rows: porPersona(regs).map((r) => [r.t.slice(0, 10), p(r.url, 'utm_campaign'), p(r.url, 'utm_content')]), citas, acceso: h.modo };
  } },
  // Fecha, anuncio y campaña; las filas sin campaña son pruebas
  sv: { env: 'SHEET_SV', async read(id) {
    const h = await leer(id, 'Hoja 1', ['B', 'C', 'G']);
    return { rows: h.rows.map((c) => [dia(c[0]), digits(c[2]), digits(c[1])]).filter((r) => r[0] && r[1]), acceso: h.modo };
  } }
};
module.exports = async (req, res) => {
  const c = Object.prototype.hasOwnProperty.call(CFG, req.query.acc) ? CFG[req.query.acc] : null;
  if (!c) { res.status(400).json({ error: 'Cuenta desconocida' }); return; }
  const id = process.env[c.env];
  if (!id) { res.status(503).json({ error: 'Falta ' + c.env + ' en Vercel' }); return; }
  try {
    const out = await c.read(id);
    res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
    res.status(200).json(out);
  } catch (e) {
    res.status(502).json({ error: 'Google no devolvió el sheet' });
  }
};
