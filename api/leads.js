// Leads de las pestañas extra: ?acc=sc|sv. Devuelve solo [fecha, campaña, anuncio].
// El ID de cada sheet está en las variables SHEET_SC y SHEET_SV de Vercel, nunca en el código:
// los sheets tienen datos personales y este repositorio es público.
const TZ = 'Europe/Madrid';
function day(v) {
  const s = String(v == null ? '' : v);
  let m = s.match(/^Date\((\d+),(\d+),(\d+)/);
  if (m) return `${m[1]}-${String(+m[2] + 1).padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  if (/^\d{4}-\d{2}-\d{2}T/.test(s)) {
    const d = new Date(s);
    if (!isNaN(d)) return d.toLocaleDateString('sv-SE', { timeZone: TZ });
  }
  return null;
}
const digits = (v) => (String(v || '').match(/\d{6,}/) || [''])[0];
const CFG = {
  // Fecha y URL de la landing; de la URL solo se usan los IDs de campaña y anuncio
  sc: { env: 'SHEET_SC', tab: 'Leads', tq: 'select A,F', row: (c) => {
    const p = (k) => digits((String(c[1] || '').match(new RegExp('[?&]' + k + '=([^&#]+)')) || [])[1]);
    return [day(c[0]), p('utm_campaign'), p('utm_content')];
  } },
  // Fecha, anuncio y campaña; las filas sin campaña son pruebas
  sv: { env: 'SHEET_SV', tab: 'Hoja 1', tq: 'select B,C,G', row: (c) => {
    const camp = digits(c[2]);
    return [camp ? day(c[0]) : null, camp, digits(c[1])];
  } }
};
module.exports = async (req, res) => {
  const c = Object.prototype.hasOwnProperty.call(CFG, req.query.acc) ? CFG[req.query.acc] : null;
  if (!c) { res.status(400).json({ error: 'Cuenta desconocida' }); return; }
  const id = process.env[c.env];
  if (!id) { res.status(503).json({ error: 'Falta ' + c.env + ' en Vercel' }); return; }
  try {
    const q = new URLSearchParams({ tqx: 'out:json', headers: '1', sheet: c.tab, tq: c.tq });
    const t = await (await fetch(`https://docs.google.com/spreadsheets/d/${id}/gviz/tq?${q}`)).text();
    const m = t.match(/setResponse\(([\s\S]*)\);?\s*$/);
    const j = m ? JSON.parse(m[1]) : null;
    if (!j || j.status === 'error') throw new Error('sin acceso');
    const rows = j.table.rows.map((r) => c.row(r.c.map((x) => (x ? x.v : '')))).filter((r) => r[0]);
    res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
    res.status(200).json({ rows });
  } catch (e) {
    res.status(502).json({ error: 'Google no devolvió el sheet' });
  }
};
