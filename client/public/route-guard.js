/* Decide a rota antes do primeiro paint: /play nunca pisca a landing e links antigos (/#sdq1., /?auth=, /?intro=1)
   são reescritos já aqui. Mesma regra de client/src/routing/routes.ts (routes.test.ts confere). */
(function (w) {
  var l = w.location;
  var p = l.pathname;
  var landing = p === '' || p === '/' || p === '/index.html';
  if (landing) {
    var q = new URLSearchParams(l.search);
    var intro = q.has('intro');
    q.delete('intro');
    var s = q.toString();
    var qs = s ? '?' + s : '';
    var next = null;
    if (l.hash.indexOf('#sdq1.') === 0 || q.has('auth')) {
      next = '/play' + qs + l.hash;
      landing = false;
    } else if (intro || p !== '/') {
      next = '/' + qs + l.hash;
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
