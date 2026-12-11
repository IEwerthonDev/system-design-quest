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
  var PALETTES = {
    amethyst: ['dark', '#0a0810'],
    ember: ['dark', '#100708'],
    bloodmoon: ['dark', '#0c0406'],
    dusk: ['dark', '#0d0711'],
    gilded: ['dark', '#080706'],
    ashen: ['dark', '#0c0b0a'],
    grove: ['dark', '#060b07'],
    abyssal: ['dark', '#020b0e'],
    aurora: ['dark', '#060912'],
    frost: ['dark', '#05090e'],
    neon: ['dark', '#04030a'],
    parchment: ['light', '#ebe2cd'],
    sepia: ['light', '#e4d5bb'],
    willow: ['light', '#e2e9da'],
    snowfall: ['light', '#e3eaf1'],
    obsidian: ['dark', '#000000'],
    vigil: ['dark', '#070b10'],
    ink: ['light', '#f0f0f0']
  };
  var html = w.document.documentElement;
  var prefs = null;
  try {
    prefs = JSON.parse(w.localStorage.getItem('sdq-user-preferences'));
  } catch (e) {
    prefs = null;
  }
  var has = function (id) {
    return typeof id === 'string' && Object.prototype.hasOwnProperty.call(PALETTES, id);
  };
  var choice = null;
  if (prefs && prefs.paletteMode === 'system') {
    var light = typeof w.matchMedia === 'function' && w.matchMedia('(prefers-color-scheme: light)').matches;
    var pick = light ? prefs.systemLight : prefs.systemDark;
    choice = has(pick) && PALETTES[pick][0] === (light ? 'light' : 'dark') ? pick : light ? 'parchment' : 'amethyst';
  } else if (prefs && has(prefs.palette)) {
    choice = prefs.palette;
  }
  if (choice) html.setAttribute('data-palette', choice);
  if (prefs && prefs.cvdStates === true) html.setAttribute('data-states', 'cvd');
  /* Brilho, tamanho do texto e grade do canvas: o mesmo que applyPalettePreference, só fora do padrão. */
  if (prefs && prefs.glow === 'soft') html.setAttribute('data-glow', 'soft');
  if (prefs && (prefs.textScale === 112 || prefs.textScale === 125)) html.setAttribute('data-text-scale', String(prefs.textScale));
  if (prefs && (prefs.grid === 'subtle' || prefs.grid === 'hidden')) html.setAttribute('data-grid', prefs.grid);
  /* Metas também na landing: ela segue a paleta desde a AD-148. */
  if (typeof w.document.querySelector === 'function') {
    var auto = typeof w.matchMedia === 'function' && w.matchMedia('(prefers-contrast: more)').matches ? 'obsidian' : 'amethyst';
    var look = PALETTES[choice || auto];
    var scheme = w.document.querySelector('meta[name="color-scheme"]');
    var theme = w.document.querySelector('meta[name="theme-color"]');
    if (scheme) scheme.setAttribute('content', look[0]);
    if (theme) theme.setAttribute('content', look[1]);
  }
  w.document.documentElement.setAttribute('data-route', landing ? 'landing' : 'play');
})(window);
