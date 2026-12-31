// Gasto de Meta Ads por anuncio y día para las pestañas extra del dashboard (Ser Closer, Subvencionamos).
// Usa la misma variable META_TOKEN que /api/meta. ?acc=sc|sv
const ACCS = { sc: '1458105235453515', sv: '1082789005495767' };
const { estadoAnuncios } = require('../lib/anuncios');
const { previa } = require('../lib/previa');
const V = 'v21.0';
function act(list, types) {
  for (const t of types) { const a = (list || []).find((x) => x.action_type === t); if (a) return Number(a.value) || 0; }
  return 0;
}
function follows(list) {
  return (list || []).filter((x) => /follow/i.test(x.action_type)).reduce((m, x) => Math.max(m, Number(x.value) || 0), 0);
}
module.exports = async (req, res) => {
  const token = process.env.META_TOKEN;
  if (!token && await previa(req, res)) return;
  if (!token) { res.status(503).json({ error: 'Falta META_TOKEN en Vercel' }); return; }
  const ACC = ACCS[req.query.acc];
  if (!ACC) { res.status(400).json({ error: 'Cuenta desconocida' }); return; }
  const since = /^\d{4}-\d{2}-\d{2}$/.test(req.query.since || '') ? req.query.since : '2026-11-01';
  const until = new Date().toISOString().slice(0, 10);
  const rows = [], status = {};
  let E = {};
  let currency = 'EUR';
  try {
    const a = await (await fetch(`https://graph.facebook.com/${V}/act_${ACC}?fields=currency&access_token=${encodeURIComponent(token)}`)).json();
    if (a.error) throw new Error(a.error.message);
    currency = a.currency || 'EUR';
    const p = new URLSearchParams({
      level: 'ad', time_increment: '1', limit: '500',
      time_range: JSON.stringify({ since, until }),
      fields: 'ad_id,ad_name,adset_name,campaign_id,campaign_name,spend,actions,impressions,inline_link_clicks',
      access_token: token
    });
    let url = `https://graph.facebook.com/${V}/act_${ACC}/insights?${p}`;
    for (let i = 0; url && i < 40; i++) {
      const j = await (await fetch(url)).json();
      if (j.error) throw new Error(j.error.message);
      (j.data || []).forEach((x) => rows.push([
        x.date_start, x.campaign_id, x.campaign_name, x.ad_id, x.ad_name, x.adset_name,
        Number(x.spend) || 0,
        act(x.actions, ['offsite_conversion.fb_pixel_lead', 'onsite_conversion.lead_grouped', 'lead']),
        follows(x.actions),
        Number(x.inline_link_clicks) || 0,
        Number(x.impressions) || 0
      ]));
      url = j.paging && j.paging.next;
    }
    const q = new URLSearchParams({ fields: 'id,name,effective_status', limit: '200', access_token: token });
    const c = await (await fetch(`https://graph.facebook.com/${V}/act_${ACC}/campaigns?${q}`)).json();
    if (c.error) throw new Error(c.error.message);
    (c.data || []).forEach((x) => { status[x.id] = x.effective_status === 'ACTIVE' ? 'Activa' : 'Apagada'; });
    E = await estadoAnuncios(ACC, token);
  } catch (e) {
    res.status(502).json({ error: String(e.message || e) }); return;
  }
  res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
  res.status(200).json({ since, at: new Date().toISOString(), currency, rows, status, ads: E.ads, de: E.de, conj: E.conj });
};
