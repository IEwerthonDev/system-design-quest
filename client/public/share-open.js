/* /d/<slug>: o HTML vem da função (metas para as prévias do X/WhatsApp); no navegador, abre o desenho no app.
   Só segue para /play?d=<slug> (nada de URL de fora). */
(function (w) {
  var m = w.document.querySelector('meta[name="sg-open"]');
  var target = m && m.getAttribute('content');
  if (target && /^\/play\?d=[0-9A-Za-z]{8}$/.test(target)) w.location.replace(target);
})(window);
