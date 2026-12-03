/* Filter im Regal und Suche im Browser (#827); ohne JavaScript bleibt alles lesbar. */
(function () {
  var filter = document.querySelector('[data-filter]');
  if (filter) {
    filter.hidden = false;
    var tiles = document.querySelectorAll('.shelf li, .shelf-series > li');
    filter.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      filter.querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
      tiles.forEach(function (li) {
        var own = li.dataset.types !== undefined ? ('|' + li.dataset.types + '|').indexOf('|' + b.dataset.type + '|') >= 0 : li.dataset.type === b.dataset.type;
        li.hidden = !!b.dataset.type && !own;
      });
    });
  }
  // Anker #reihe-<id> öffnet die Reihenkarte (Akkordeon, #971).
  function openSeries() {
    var el = location.hash.length > 1 && document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (el && el.tagName === 'DETAILS') { el.open = true; el.scrollIntoView(); }
  }
  openSeries();
  window.addEventListener('hashchange', openSeries);
  var form = document.getElementById('gw-search');
  if (!form) return;
  var input = document.getElementById('q'), out = document.getElementById('results'), hint = document.getElementById('hint');
  var texts = window.GW_SEARCH || {}, index = null;
  function esc(s) { return s.replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function run() {
    var q = input.value.trim().toLowerCase();
    out.textContent = '';
    if (!q || !index) { hint.hidden = !!q; return; }
    hint.hidden = true;
    var words = q.split(/\s+/), found = 0;
    index.forEach(function (e) {
      var low = (e.t + ' ' + e.x).toLowerCase();
      if (!words.every(function (w) { return low.indexOf(w) >= 0; }) || found >= 50) return;
      found++;
      var at = Math.max(0, low.indexOf(words[0]) - 60), snip = esc(e.x.slice(at, at + 200));
      words.forEach(function (w) { snip = snip.replace(new RegExp(esc(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), '<mark>$&</mark>'); });
      var li = document.createElement('li');
      li.innerHTML = '<a href="' + e.u + '">' + esc(e.t) + '</a> <span class="muted">' + esc(e.b) + ' · ' + esc(e.c) + '</span><br>' + snip;
      out.appendChild(li);
    });
    if (!found) out.innerHTML = '<li>' + esc(texts.none || '') + '</li>';
  }
  fetch('search-index.json').then(function (r) { return r.json(); }).then(function (d) { index = d; run(); });
  form.addEventListener('submit', function (e) { e.preventDefault(); run(); });
  input.addEventListener('input', run);
})();
