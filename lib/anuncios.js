// Estado de cada anuncio en Meta: { id: 'Activo' | 'Apagado' }.
// effective_status también da apagado si está pausado su conjunto o su campaña.
// Si Meta no responde devuelve lo que haya: el gasto se muestra igual, sin estado.
const V = 'v21.0';
async function estadoAnuncios(cuenta, token, campanas) {
  const out = {};
  try {
    const p = new URLSearchParams({ fields: 'effective_status', limit: '500', access_token: token });
    if (campanas) p.set('filtering', JSON.stringify([{ field: 'campaign.id', operator: 'IN', value: campanas }]));
    let url = `https://graph.facebook.com/${V}/act_${cuenta}/ads?${p}`;
    for (let i = 0; url && i < 20; i++) {
      const j = await (await fetch(url)).json();
      if (j.error) throw new Error(j.error.message);
      (j.data || []).forEach((x) => { out[x.id] = x.effective_status === 'ACTIVE' ? 'Activo' : 'Apagado'; });
      url = j.paging && j.paging.next;
    }
  } catch (e) { console.warn('Estado de anuncios: ' + e.message); }
  return out;
}
module.exports = { estadoAnuncios };
