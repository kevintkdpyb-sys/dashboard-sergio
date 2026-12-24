// Ser Closer: gasto de Meta Ads por anuncio y día (cuenta "SerCloser - Anuncios MetsAds"), leído con la Graph API.
// Usa la misma variable META_TOKEN que /api/meta.
const ACC = '1458105235453515';
const V0 = 'v21.0';
function act(list, types) {
  for (const t of types) { const a = (list || []).find((x) => x.action_type === t); if (a) return Number(a.value) || 0; }
  return 0;
}
function follows(list) {
  return (list || []).filter((x) => /follow/i.test(x.action_type)).reduce((m, x) => Math.max(m, Number(x.value) || 0), 0);
}
module.exports = async (req, res) => {
  const V = /^v\d+\.0$/.test(req.query.v || '') ? req.query.v : V0;
  const token = process.env.META_TOKEN;
  if (!token) { res.status(503).json({ error: 'Falta META_TOKEN en Vercel' }); return; }
  const since = /^\d{4}-\d{2}-\d{2}$/.test(req.query.since || '') ? req.query.since : '2026-11-01';
  const until = new Date().toISOString().slice(0, 10);
  const rows = [], status = {}, types = new Set();
  try {
    const p = new URLSearchParams({
      level: 'ad', time_increment: '1', limit: '500',
      time_range: JSON.stringify({ since, until }),
      fields: 'ad_id,ad_name,adset_name,campaign_id,campaign_name,spend,actions,impressions,inline_link_clicks' + (req.query.extra ? ',' + req.query.extra.replace(/[^a-z0-9_,]/g, '') : ''),
      access_token: token
    });
    let url = `https://graph.facebook.com/${V}/act_${ACC}/insights?${p}`;
    for (let i = 0; url && i < 40; i++) {
      const j = await (await fetch(url)).json();
      if (j.error) throw new Error(j.error.message);
      (j.data || []).forEach((x) => Object.keys(x).forEach((k) => { if (Array.isArray(x[k])) x[k].forEach((y) => types.add(k + ':' + y.action_type)); else if (!/^(ad_|adset_|campaign_|date_|spend$|impressions$|inline_link_clicks$)/.test(k)) types.add(k + '=' + JSON.stringify(x[k]).slice(0, 40)); }));
      (j.data || []).forEach((x) => rows.push([
        x.date_start, x.campaign_id, x.campaign_name, x.ad_id, x.ad_name, x.adset_name,
        Number(x.spend) || 0,
        act(x.actions, ['offsite_conversion.fb_pixel_lead', 'lead']),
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
  } catch (e) {
    res.status(502).json({ error: String(e.message || e) }); return;
  }
  res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
  res.status(200).json({ since, at: new Date().toISOString(), rows, status, types: req.query.debug ? [...types] : undefined });
};
