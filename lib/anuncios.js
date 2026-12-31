// Estado de cada anuncio en Meta y su conjunto: { ads: { id: 'Activo' | 'Apagado' }, de: { anuncio: conjunto }, conj: { conjunto: [nombre, estado] } }.
// effective_status también da apagado si está pausado su conjunto o su campaña.
// Si Meta no responde devuelve lo que haya: el gasto se muestra igual, sin estado.
const V = 'v21.0';
async function estadoAnuncios(cuenta, token, campanas) {
  const out = { ads: {}, de: {}, conj: {} }, est = (v) => v === 'ACTIVE' ? 'Activo' : 'Apagado';
  try {
    const p = new URLSearchParams({ fields: 'effective_status,adset{id,name,effective_status}', limit: '500', access_token: token });
    if (campanas) p.set('filtering', JSON.stringify([{ field: 'campaign.id', operator: 'IN', value: campanas }]));
    let url = `https://graph.facebook.com/${V}/act_${cuenta}/ads?${p}`;
    for (let i = 0; url && i < 20; i++) {
      const j = await (await fetch(url)).json();
      if (j.error) throw new Error(j.error.message);
      (j.data || []).forEach((x) => {
        out.ads[x.id] = est(x.effective_status);
        if (x.adset) { out.de[x.id] = x.adset.id; out.conj[x.adset.id] = [x.adset.name, est(x.adset.effective_status)]; }
      });
      url = j.paging && j.paging.next;
    }
  } catch (e) { console.warn('Estado de anuncios: ' + e.message); }
  return out;
}
module.exports = { estadoAnuncios };
