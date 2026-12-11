/* Decide a rota antes do primeiro paint: /play nunca pisca a landing e links antigos (/#sdq1., /?auth=, /?ultimato=, /?intro=1,
   /?lang=en) são reescritos já aqui. Mesma regra de client/src/routing/routes.ts (routes.test.ts confere). */
(function (w) {
  var l = w.location;
  var p = l.pathname;
  var enPath = p === '/en' || p === '/en/' || p === '/en/index.html';
  var landing = p === '' || p === '/' || p === '/index.html' || enPath;
  if (landing) {
    var q = new URLSearchParams(l.search);
    var intro = q.has('intro');
    q.delete('intro');
    var lang = q.get('lang');
    var next = null;
    if (l.hash.indexOf('#sdq1.') === 0 || q.has('auth') || q.has('ultimato')) {
      var s1 = q.toString();
      next = '/play' + (s1 ? '?' + s1 : '') + l.hash;
      landing = false;
    } else {
      q.delete('lang');
      var en = lang === 'en' || (enPath && lang !== 'pt' && lang !== 'pt-BR');
      var target = en ? '/en' : '/';
      var s2 = q.toString();
      if (intro || lang !== null || p !== target) next = target + (s2 ? '?' + s2 : '') + l.hash;
    }
    if (next) {
      try {
        w.history.replaceState(w.history.state, '', next);
      } catch (e) {
        /* sem history: o main.ts tenta de novo */
      }
    }
  }
  /* Paleta (AD-144): o mesmo que theme/palette-preference.ts, antes do primeiro paint. Esquema e fundo de cada
     paleta conferidos com theme/palettes.ts em theme/route-guard-palette.test.ts. */
  var PALETTES = { amethyst: ['dark', '#0a0810'], parchment: ['light', '#ebe2cd'], obsidian: ['dark', '#000000'], vigil: ['dark', '#070b10'] };
  var html = w.document.documentElement;
  var prefs = null;
  try {
    prefs = JSON.parse(w.localStorage.getItem('sdq-user-preferences'));
  } catch (e) {
    prefs = null;
  }
  var choice = prefs && typeof prefs.palette === 'string' && Object.prototype.hasOwnProperty.call(PALETTES, prefs.palette) ? prefs.palette : null;
  if (choice) html.setAttribute('data-palette', choice);
  if (prefs && prefs.cvdStates === true) html.setAttribute('data-states', 'cvd');
  if (!landing && typeof w.document.querySelector === 'function') {
    var auto = typeof w.matchMedia === 'function' && w.matchMedia('(prefers-contrast: more)').matches ? 'obsidian' : 'amethyst';
    var look = PALETTES[choice || auto];
    var scheme = w.document.querySelector('meta[name="color-scheme"]');
    var theme = w.document.querySelector('meta[name="theme-color"]');
    if (scheme) scheme.setAttribute('content', look[0]);
    if (theme) theme.setAttribute('content', look[1]);
  }
  w.document.documentElement.setAttribute('data-route', landing ? 'landing' : 'play');
})(window);
