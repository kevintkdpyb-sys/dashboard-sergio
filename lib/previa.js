// Las vistas previas de Vercel no tienen META_TOKEN: piden los datos de Meta a la versión publicada.
const PUBLICADA = 'https://dashboard-sergio-three.vercel.app';
async function previa(req, res) {
  if (process.env.VERCEL_ENV !== 'preview') return false;
  const r = await fetch(PUBLICADA + req.url);
  res.setHeader('Content-Type', r.headers.get('content-type') || 'application/json');
  res.status(r.status).send(await r.text());
  return true;
}
module.exports = { previa };
