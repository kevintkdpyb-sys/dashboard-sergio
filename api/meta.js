// Gasto de Meta Ads por anuncio y día, leído en el momento con la Graph API.
// Necesita la variable de entorno META_TOKEN en Vercel (token con permiso ads_read).
// Cuentas: Sergio Estepa CP y Tivo Group. El token es del usuario del sistema "Kevin" del negocio Sergio Estepa.
const CAMPS = {
  '1201445167657586': ['120250990444130254', '120250874366900254', '120250832119780254', '120251299027090254', '120246153639810254', '120249735978810254', '120251360930410254', '120251393857880254', '120251393471190254', '120251037809080254', '120240093024200254', '120250493882480254', '120251537867250254', '120251545659530254'],
  '1478475044265953': ['52632167813021', '52632160603621', '52630342716421', '52630365696021', '52631533841621', '52631113297821', '52636340954421', '52637574053421', '52637727858221']
};
// Estas dos se llaman igual en Meta: se les agrega la cuenta para no mezclarlas
const NOMBRE = {
  '120251545659530254': '29 Dic / Carencia / Web / Landing Nueva / 4 audiencias (Sergio Estepa CP)',
  '52637727858221': '29 Dic / Carencia / Web / Landing Nueva / 4 audiencias (Tivo Group)'
};
// En estas campañas el lead es de la web (píxel); en el resto, de formulario.
const LEAD_WEB = new Set(['52636340954421', '52632167813021', '52632160603621', '120251299027090254', '120251037809080254', '120251545659530254', '52637574053421', '52637727858221']);
const { estadoAnuncios } = require('../lib/anuncios');
const { previa } = require('../lib/previa');
const V = 'v21.0';

function act(list, type) {
  const a = (list || []).find((x) => x.action_type === type);
  return a ? Number(a.value) || 0 : 0;
}
function follows(list) {
  return (list || []).filter((x) => /follow/i.test(x.action_type)).reduce((m, x) => Math.max(m, Number(x.value) || 0), 0);
}

module.exports = async (req, res) => {
  const token = process.env.META_TOKEN;
  if (!token && await previa(req, res)) return;
  if (!token) { res.status(503).json({ error: 'Falta META_TOKEN en Vercel' }); return; }
  const days = Math.min(Math.max(parseInt(req.query.days, 10) || 4, 1), 40);
  const until = new Date();
  const since = new Date(until.getTime() - (days - 1) * 864e5);
  const iso = (d) => d.toISOString().slice(0, 10);
  const rows = [], errors = [], status = {}, ads = {}, de = {}, conj = {};
  for (const acc of Object.keys(CAMPS)) {
    try {
      const p = new URLSearchParams({
        level: 'ad', time_increment: '1', limit: '500',
        time_range: JSON.stringify({ since: iso(since), until: iso(until) }),
        fields: 'ad_id,ad_name,adset_name,campaign_id,campaign_name,spend,actions',
        filtering: JSON.stringify([{ field: 'campaign.id', operator: 'IN', value: CAMPS[acc] }]),
        access_token: token
      });
      let url = `https://graph.facebook.com/${V}/act_${acc}/insights?${p}`;
      for (let i = 0; url && i < 30; i++) {
        const r = await fetch(url);
        const j = await r.json();
        if (j.error) throw new Error(j.error.message);
        (j.data || []).forEach((x) => rows.push([
          x.date_start, NOMBRE[x.campaign_id] || x.campaign_name, 'ag:' + x.ad_id, x.ad_name, x.adset_name,
          Number(x.spend) || 0,
          act(x.actions, LEAD_WEB.has(x.campaign_id) ? 'lead' : 'onsite_conversion.lead_grouped'),
          follows(x.actions)
        ]));
        url = j.paging && j.paging.next;
      }
      const q = new URLSearchParams({
        fields: 'name,effective_status', limit: '100',
        filtering: JSON.stringify([{ field: 'id', operator: 'IN', value: CAMPS[acc] }]),
        access_token: token
      });
      const c = await (await fetch(`https://graph.facebook.com/${V}/act_${acc}/campaigns?${q}`)).json();
      (c.data || []).forEach((x) => { status[NOMBRE[x.id] || x.name] = x.effective_status === 'ACTIVE' ? 'Activa' : 'Apagada'; });
      const E = await estadoAnuncios(acc, token, CAMPS[acc]);
      Object.assign(ads, E.ads); Object.assign(de, E.de); Object.assign(conj, E.conj);
    } catch (e) {
      errors.push(acc + ': ' + String(e.message || e));
    }
  }
  if (!rows.length && errors.length) { res.status(502).json({ error: errors.join(' | ') }); return; }
  res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
  res.status(200).json({ since: iso(since), at: new Date().toISOString(), rows, status, ads, de, conj, errors });
};
