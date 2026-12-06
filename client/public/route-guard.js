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
  w.document.documentElement.setAttribute('data-route', landing ? 'landing' : 'play');
})(window);
