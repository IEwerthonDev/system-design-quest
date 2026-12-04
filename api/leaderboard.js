// Placeholder so Vercel registers this route on Git deploys. `npm run vercel-build` overwrites it with the real bundle.
module.exports = (_req, res) => {
  res.statusCode = 503;
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({ error: 'Service unavailable', message: 'API bundle was not built' }));
};
