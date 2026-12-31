// Leads de las webs y citas de Sergio, ya sumados por día, campaña y anuncio.
// Cruza por teléfono "Base closers" con los Excel de leads. No devuelve teléfonos, nombres ni correos.
// Los IDs de los Excel están en las variables SHEET_VD, SHEET_PF, SHEET_VSL y SHEET_CAR de Vercel.
const { leer, cuando, hoy, tel, resultado } = require('../lib/hojas');

const DESDE = '2026-12-01';
// Se compara por el comienzo del ID: algunos enlaces traen mal el último número.
const CAMPS = {
  '120250990444130': '20 Nov / Leads / Pregunta Filtro / Skalex',
  '120250876997200': '12 Nov / Leads / Form / Skalex',
  '120246153639810': 'JUL26 FORMULARIOS CHELA - MODIFICADO',
  '120249735978810': 'SEP FORMULARIOS CHELA 17.10 - MODIFICADO',
  '120250493882480': 'OCT FORMULARIOS TESTIMONIOS - NUEVOS ADS',
  '120251360930410': '15 Dic / Venta Directa / Form',
  '120251393857880': '17 Dic / Venta Directa form / 2',
  '120251393471190': '17 Dic / Form sin preguntas / Venta Directa',
  '120251299027090': '10 Dic / Carencia / Web / Landing Nueva',
  '52636340954421': '23 Dic / Carencia / Web / Landing Nueva',
  '52632167813021': '4 Dic / Sergio / Hyros / Venta Directa / VSL 2',
  '52632160603621': '4 Dic / Sergio / Hyros / Venta Directa / VSL 1',
  '120251537867250': '28 Dic / Venta Directa / Form / 4 audiencias',
  '52637574053421': '28 Dic / Sergio / Hyros / Venta Directa / VSL 2 / 4 audiencias',
  '120251545659530': '29 Dic / Carencia / Web / Landing Nueva / 4 audiencias (Sergio Estepa CP)',
  '52637727858221': '29 Dic / Carencia / Web / Landing Nueva / 4 audiencias (Tivo Group)'
};
const WEB = new Set([
  '10 Dic / Carencia / Web / Landing Nueva', '23 Dic / Carencia / Web / Landing Nueva',
  '4 Dic / Sergio / Hyros / Venta Directa / VSL 1', '4 Dic / Sergio / Hyros / Venta Directa / VSL 2',
  '28 Dic / Sergio / Hyros / Venta Directa / VSL 2 / 4 audiencias',
  '29 Dic / Carencia / Web / Landing Nueva / 4 audiencias (Sergio Estepa CP)',
  '29 Dic / Carencia / Web / Landing Nueva / 4 audiencias (Tivo Group)'
]);
const digitos = (v) => (String(v || '').match(/\d{6,}/) || [''])[0];
const campana = (v) => { const id = digitos(v); return CAMPS[id] || CAMPS[id.slice(0, 15)] || ''; };
const anuncio = (v) => { const id = digitos(v); return id ? 'ag:' + id : ''; };

// En la Hoja 4 el teléfono está en la columna N o en la O, según el formulario.
const FORM = (c) => ({ t: cuando(c[0]), ad: anuncio(c[1]), camp: campana(c[2]), tel: tel(c[3]) || tel(c[4]), web: false });
const LANDING = (c) => ({ t: cuando(c[0]), tel: tel(c[1]), camp: campana(c[2]), ad: anuncio(c[3]), web: true });

// Si la pestaña no existe, Google devuelve la primera del Excel: por eso se miran los títulos.
async function sinFormulario(id) {
  const { head, rows } = await leer(id, 'Sin formulario');
  const col = (re) => head.findIndex((h) => re.test(h.trim()));
  const iT = col(/^tel[eé]fono/i), iF = col(/^fecha/i), iC = col(/^campa[ñn]a/i);
  if (iT < 0 || iF < 0 || iC < 0) return null;
  return rows.map((r) => ({ tel: tel(r[iT]), t: cuando(r[iF]), camp: String(r[iC] || '').trim(), ad: '' })).filter((x) => x.tel);
}

// Mes en que se cuenta cada venta carencia (el del pago de 1 €): pestaña "Ventas carencia" del sheet de métricas,
// por fecha y hora de la cita. Las que no están anotadas cuentan en el mes anterior al de la cita.
const METRICAS = '1jgd6AYupXYNu0UoykB9DirFP26OFS4bGpQ80sGZ3jtE';
async function mesesCarencia() {
  const { head, rows } = await leer(METRICAS, 'Ventas carencia');
  if (!/^fecha y hora de la cita/i.test(head[0] || '')) throw new Error('Falta la pestaña Ventas carencia');
  return new Map(rows.map((r) => [cuando(r[0]).slice(0, 16), String(r[1] || '').trim()]).filter((r) => r[0] && /^\d{4}-\d{2}$/.test(r[1])));
}
const mesAnterior = (d) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 2, 1)).toISOString().slice(0, 7);

// Medio de pago de una venta, según la columna "Observación closer". Solo sale el medio, nunca el texto.
const MEDIOS = [[/se\s*[qc]ura/i, 'SeQura'], [/stripe/i, 'Stripe'], [/whop/i, 'Whop'], [/transfer/i, 'Transferencia'], [/bizum/i, 'Bizum'], [/tarjeta/i, 'Tarjeta']];
const medio = (v) => { const m = MEDIOS.find(([re]) => re.test(String(v || ''))); return m ? m[1] : ''; };

module.exports = async (req, res) => {
  const E = { VD: process.env.SHEET_VD, PF: process.env.SHEET_PF, VSL: process.env.SHEET_VSL, CAR: process.env.SHEET_CAR };
  const falta = Object.keys(E).filter((k) => !E[k]);
  if (falta.length) { res.status(503).json({ error: 'Falta SHEET_' + falta.join(', SHEET_') + ' en Vercel' }); return; }
  try {
    const form = ['B', 'C', 'G', 'O'], web = ['A', 'E', 'H', 'I'];
    const [meses, base, vd, p1, p2, p3, p4, vsl, car, ...sf] = await Promise.all([
      mesesCarencia(),
      leer(E.VD, 'Base closers', ['A', 'D', 'G', 'E']),
      leer(E.VD, 'Hoja 1', form), leer(E.PF, 'Hoja 1', form), leer(E.PF, 'Hoja 2', form), leer(E.PF, 'Hoja 3', form),
      leer(E.PF, 'Hoja 4', ['B', 'C', 'G', 'N', 'O']),
      leer(E.VSL, 'Leads', web), leer(E.CAR, 'Leads', web),
      ...Object.values(E).map(sinFormulario)
    ]);
    if (![base, vd, p1, p2, p3, p4, vsl, car].every((h) => h.rows.length)) throw new Error('Una pestaña llegó vacía');
    const regs = [vd, p1, p2, p3, p4].flatMap((h) => h.rows.map(FORM))
      .concat([vsl, car].flatMap((h) => h.rows.map(LANDING)))
      .filter((x) => x.t).sort((a, b) => (a.t < b.t ? -1 : a.t > b.t ? 1 : 0));

    // Campaña de cada persona: la de su último formulario con campaña identificada
    const ultimo = new Map(), enForm = new Set();
    regs.forEach((x) => {
      if (!x.tel) return;
      if (x.camp || !ultimo.has(x.tel) || !ultimo.get(x.tel).camp) ultimo.set(x.tel, x);
      if (!x.web || (x.camp && !WEB.has(x.camp))) enForm.add(x.tel);
    });

    // Leads de las webs: personas distintas, en su primer registro web. Los que vienen de un formulario ya los cuenta Meta.
    const LS = {}, vistos = new Set();
    regs.forEach((x, i) => {
      if (!x.web || (x.camp && !WEB.has(x.camp)) || (!x.camp && enForm.has(x.tel))) return;
      const quien = x.tel || 'fila' + i;
      if (vistos.has(quien)) return;
      vistos.add(quien);
      const d = x.t.slice(0, 10);
      if (d < DESDE) return;
      const k = JSON.stringify([d, x.camp, x.camp ? x.ad : '']);
      LS[k] = (LS[k] || 0) + 1;
    });

    // Compradores cargados a mano: solo si no están en los Excel de leads
    const tabs = sf.filter(Boolean), manual = new Map();
    tabs.flat().sort((a, b) => (a.t < b.t ? -1 : 1)).forEach((x) => { if (!ultimo.has(x.tel)) manual.set(x.tel, x); });

    const CS = {}, VC = {}, PG = {}, max = hoy(), encontrados = new Set();
    base.rows.forEach((r) => {
      const cita = cuando(r[2]), d = cita.slice(0, 10), t = tel(r[0]);
      if (!t || d < DESDE || d > max) return;
      const x = ultimo.get(t) || manual.get(t);
      if (!x) return;
      const esManual = !ultimo.has(t);
      if (esManual) encontrados.add(t);
      const k = JSON.stringify([d, x.camp, x.camp ? x.ad : '', esManual ? 1 : 0]);
      const o = CS[k] || (CS[k] = [0, 0, 0, 0, 0]);
      const R = resultado(r[1]);
      const pago = (desde) => { const q = JSON.stringify([desde, x.camp, x.camp ? x.ad : '', medio(r[3])]); PG[q] = (PG[q] || 0) + 1; };
      if (R[3]) {
        const mes = meses.get(cita.slice(0, 16)) || mesAnterior(d);
        // Pagó el 1 € y completó en el mismo mes: es una venta normal
        if (mes === d.slice(0, 7)) { R[2] = 1; R[3] = 0; }
        else { pago(mes); const q = JSON.stringify([mes, x.camp, x.camp ? x.ad : '', esManual ? 1 : 0]); VC[q] = (VC[q] || 0) + 1; }
      }
      if (R[2]) pago(d);
      R.forEach((v, i) => { o[i] += v; });
    });

    res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
    res.status(200).json({
      at: new Date().toISOString(),
      // [día, campaña, anuncio, personas]
      leads: Object.entries(LS).map(([k, n]) => [...JSON.parse(k), n]),
      // [día de la cita, campaña, anuncio, 1 si viene de "Sin formulario", agendas, asistieron, ventas, ventas carencia, carencias]
      citas: Object.entries(CS).map(([k, o]) => [...JSON.parse(k), ...o]),
      // [mes en que cuenta, campaña, anuncio, 1 si viene de "Sin formulario", ventas carencia]
      carencia: Object.entries(VC).map(([k, n]) => [...JSON.parse(k), n]),
      // Ventas por medio de pago: [día de la cita, o mes en que cuenta si es venta carencia, campaña, anuncio, medio ('' = sin anotar), ventas]
      pagos: Object.entries(PG).map(([k, n]) => [...JSON.parse(k), n]),
      // Cómo se leyó cada Excel: 'privado' o 'enlace'
      acceso: { VD: base.modo, PF: p4.modo, VSL: vsl.modo, CAR: car.modo },
      sinFormulario: { existe: tabs.length > 0, cargados: manual.size, encontrados: encontrados.size }
    });
  } catch (e) {
    res.status(502).json({ error: 'No se pudieron leer los Excel de leads y citas' });
  }
};
