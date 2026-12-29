// Vista previa pública de un anuncio: /api/anuncio?id=<id>&f=<formato>
// Meta genera la vista en el momento con META_TOKEN, así que se puede ver sin cuenta ni acceso a Meta. El token no sale del servidor.
const CUENTAS = new Set(['1201445167657586', '1478475044265953', '1458105235453515', '1082789005495767']);
const V = 'v21.0';
const FORMATOS = {
  ig: ['Instagram', 'INSTAGRAM_STANDARD'],
  fb: ['Facebook', 'MOBILE_FEED_STANDARD'],
  historia: ['Historia', 'INSTAGRAM_STORY'],
  reel: ['Reel', 'INSTAGRAM_REELS']
};
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function graph(path, params) {
  const q = new URLSearchParams({ ...params, access_token: process.env.META_TOKEN });
  const j = await (await fetch(`https://graph.facebook.com/${V}/${path}?${q}`)).json();
  if (j.error) throw new Error(j.error.message);
  return j;
}
// Del código que da Meta solo se usa la dirección del marco, y solo si es de Facebook
async function marco(id, formato) {
  const j = await graph(id + '/previews', { ad_format: formato });
  const m = String((j.data && j.data[0] && j.data[0].body) || '').match(/src="([^"]+)"/);
  const url = m ? m[1].replace(/&amp;/g, '&') : '';
  if (!url) console.warn(id + ' ' + formato + ': respuesta sin marco');
  return /^https:\/\/www\.facebook\.com\/ads\//.test(url) && !/access_token/i.test(url) ? url : '';
}
function pagina(titulo, cuerpo) {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>${esc(titulo)}</title><style>
body{margin:0;font:16px/1.5 "Instrument Sans",system-ui,sans-serif;background:#f5f4f2;color:#111}
main{max-width:600px;margin:0 auto;padding:24px 16px 40px}h1{font-size:20px;margin:0 0 14px;overflow-wrap:anywhere}
nav{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:16px}nav a{padding:7px 14px;border:1px solid #111;color:inherit;text-decoration:none;font-weight:600;font-size:14px}nav a[aria-current]{background:#111;color:#fff}
iframe{display:block;width:100%;height:820px;border:0;background:#fff}
@media(prefers-color-scheme:dark){body{background:#110d0b;color:#f5f1ec}nav a{border-color:#f5f1ec}nav a[aria-current]{background:#f5f1ec;color:#110d0b}}
</style></head><body><main>${cuerpo}</main></body></html>`;
}
module.exports = async (req, res) => {
  const id = String(req.query.id || '');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  const fin = (st, t) => res.status(st).send(pagina(t, `<h1>${esc(t)}</h1>`));
  if (!/^\d{8,20}$/.test(id)) return fin(400, 'Falta el anuncio');
  try {
    const ad = await graph(id, { fields: 'name,account_id,preview_shareable_link,creative{instagram_permalink_url,effective_object_story_id}' });
    if (!CUENTAS.has(ad.account_id)) return fin(404, 'Anuncio no encontrado');
    console.log(id + ' alternativas: ' + [ad.preview_shareable_link, ad.creative && ad.creative.instagram_permalink_url, ad.creative && ad.creative.effective_object_story_id].join(' | '));
    const pedido = Object.prototype.hasOwnProperty.call(FORMATOS, req.query.f) ? req.query.f : null;
    let f = pedido, url = '';
    for (const k of pedido ? [pedido] : Object.keys(FORMATOS)) {
      url = await marco(id, FORMATOS[k][1]).catch((e) => { console.warn(id + ' ' + k + ': ' + e.message); return ''; });
      f = k;
      if (url) break;
    }
    const nav = '<nav>' + Object.entries(FORMATOS).map(([k, [n]]) => `<a href="?id=${id}&amp;f=${k}"${k === f ? ' aria-current="page"' : ''}>${n}</a>`).join('') + '</nav>';
    res.setHeader('Cache-Control', 's-maxage=600');
    return res.status(200).send(pagina(ad.name, `<h1>${esc(ad.name)}</h1>${nav}` +
      (url ? `<iframe src="${esc(url)}" title="Vista previa del anuncio" allow="autoplay; encrypted-media" allowfullscreen></iframe>` : '<p>Meta no tiene vista previa de este anuncio en este formato. Prueba con otro.</p>')));
  } catch (e) {
    return fin(502, 'Meta no pudo mostrar este anuncio ahora. Prueba de nuevo en un rato.');
  }
};
