// Token Launch Radar — the page. Renders window.RADAR (written by main.ts), no network.
//
// Controls: search, category, chain, watchlist-only, sort. Click a row for the detail
// view and its farm plan. The URL hash carries the same state (#detail=<slug>,
// #watchlist=1, #category=<name>, #q=<text>) so a view can be opened directly.

(function () {
  'use strict';
  var R = window.RADAR;
  if (!R || !Array.isArray(R.rows)) {
    document.getElementById('rows').innerHTML =
      '<tr><td colspan="8">No radar data loaded.</td></tr>';
    return;
  }

  var rows = R.rows;
  var live = R.live || [];
  // The watchlist slugs are the board rows the snapshot named; they carry the badge.
  var watchSlugs = new Set(R.watchlist_slugs || []);
  var state = { q: '', cat: '', chain: '', watchOnly: false, sort: 'rank', detail: null };

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function money(n) {
    if (n == null || !isFinite(n)) return '—';
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
    return '$' + Math.round(n);
  }
  function pct(v) {
    if (v == null || !isFinite(v)) return '<span class="flat">—</span>';
    var cls = v > 0 ? 'up' : v < 0 ? 'down' : 'flat';
    var sign = v > 0 ? '+' : '';
    return '<span class="' + cls + '">' + sign + v.toFixed(1) + '%</span>';
  }
  function age(v) {
    if (v == null) return '—';
    if (v < 30) return v + 'd';
    if (v < 365) return Math.round(v / 30) + 'mo';
    return (v / 365).toFixed(1) + 'y';
  }
  function num(n, d) { return n == null ? '—' : Number(n).toFixed(d == null ? 2 : d); }

  // ---- stats ----
  var stats = [
    ['Watchlist', R.watchlist_size],
    ['Ranked', R.board_size],
    ['Early finds', R.early_size],
    ['Live set aside', R.live_size],
    ['Floor TVL', money(R.floor_usd)],
  ];
  $('stats').innerHTML = stats.map(function (s) {
    return '<div><dt>' + s[0] + '</dt><dd>' + s[1] + '</dd></div>';
  }).join('');
  $('asOf').textContent = R.as_of || '';

  // ---- filter options ----
  function fillSelect(el, values) {
    var cur = el.value;
    el.innerHTML = '<option value="">All ' + (el.id === 'cat' ? 'categories' : 'chains') + '</option>' +
      values.map(function (v) { return '<option value="' + esc(v) + '">' + esc(v) + '</option>'; }).join('');
    if (values.indexOf(cur) >= 0) el.value = cur;
  }
  var cats = Array.from(new Set(rows.map(function (r) { return r.category || 'Uncategorised'; }))).sort();
  var chains = Array.from(new Set(rows.reduce(function (a, r) { return a.concat(r.chains || []); }, []))).sort();
  fillSelect($('cat'), cats);
  fillSelect($('chain'), chains);

  // ---- filtering and sorting ----
  function filtered() {
    var q = state.q.trim().toLowerCase();
    var list = rows.filter(function (r) {
      if (state.watchOnly && !watchSlugs.has(r.slug)) return false;
      if (state.cat && (r.category || 'Uncategorised') !== state.cat) return false;
      if (state.chain && (r.chains || []).indexOf(state.chain) < 0) return false;
      if (q && r.name.toLowerCase().indexOf(q) < 0 && r.slug.toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    var by = state.sort;
    list.sort(function (a, b) {
      if (by === 'tvl') return (b.tvl_usd || 0) - (a.tvl_usd || 0);
      if (by === 'growth') return (b.change_7d == null ? -1e9 : b.change_7d) - (a.change_7d == null ? -1e9 : a.change_7d);
      if (by === 'age') return (b.age_days == null ? -1 : b.age_days) - (a.age_days == null ? -1 : a.age_days);
      return a.rank - b.rank;
    });
    return list;
  }

  function renderRows() {
    var list = filtered();
    $('rowCount').textContent = '— ' + list.length + ' of ' + rows.length + ' shown';
    $('rows').innerHTML = list.map(function (r) {
      var badge = watchSlugs.has(r.slug) ? '<span class="badge">Watchlist</span>' : '';
      return '<tr data-slug="' + esc(r.slug) + '">' +
        '<td class="rank">' + r.rank + '</td>' +
        '<td><strong>' + esc(r.name) + '</strong>' + badge + '<br><span class="flat">' + esc(r.slug) + '</span></td>' +
        '<td>' + esc(r.category || '—') + '</td>' +
        '<td>' + esc((r.chains || []).slice(0, 3).join(', ') || '—') + '</td>' +
        '<td class="num">' + money(r.tvl_usd) + '</td>' +
        '<td class="num">' + pct(r.change_7d) + '</td>' +
        '<td class="num">' + age(r.age_days) + '</td>' +
        '<td class="num"><strong>' + money(r.implied_value_usd) + '</strong></td></tr>';
    }).join('') || '<tr><td colspan="8">Nothing matches these filters.</td></tr>';
  }

  // ---- detail view ----
  function showDetail(slug) {
    var r = null;
    for (var i = 0; i < rows.length; i++) if (rows[i].slug === slug) { r = rows[i]; break; }
    if (!r) { hideDetail(); return; }
    state.detail = slug;
    var badge = watchSlugs.has(r.slug) ? '<span class="badge">Watchlist</span>' : '';
    var steps = (r.farm_steps || []).map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('');
    $('detailBody').innerHTML =
      '<h3>' + esc(r.name) + ' ' + badge + '</h3>' +
      '<p class="sub">' + esc(r.slug) + ' &middot; ' + esc(r.category || 'Uncategorised') + ' &middot; ' +
      esc((r.chains || []).join(', ') || 'chain not listed') + ' &middot; tracked since ' + esc(r.listed_at || 'unknown') + '</p>' +
      '<dl class="facts">' +
      '<div><dt>Implied value</dt><dd>' + money(r.implied_value_usd) + '</dd></div>' +
      '<div><dt>Rank</dt><dd>#' + r.rank + ' of ' + rows.length + '</dd></div>' +
      '<div><dt>TVL</dt><dd>' + money(r.tvl_usd) + '</dd></div>' +
      '<div><dt>7-day change</dt><dd>' + (r.change_7d == null ? '—' : (r.change_7d > 0 ? '+' : '') + r.change_7d.toFixed(1) + '%') + '</dd></div>' +
      '<div><dt>Age, no token</dt><dd>' + age(r.age_days) + '</dd></div>' +
      '<div><dt>Growth &times;</dt><dd>' + num(r.growth_multiplier) + '</dd></div>' +
      '<div><dt>Maturity &times;</dt><dd>' + num(r.maturity_multiplier) + '</dd></div>' +
      '<div><dt>Readiness &times;</dt><dd>' + num(r.readiness_multiplier) + '</dd></div>' +
      '</dl>' +
      '<h4>Farm plan — seven steps</h4><ol>' + steps + '</ol>' +
      '<p class="note">Steps are built from this protocol\'s own category, chains, TVL and age. ' +
      'Costs are estimates for one position; check the protocol\'s own page before you move funds.</p>';
    $('detail').hidden = false;
    $('detail').scrollIntoView();
  }
  function hideDetail() {
    state.detail = null;
    $('detail').hidden = true;
    $('detailBody').innerHTML = '';
  }

  // ---- live table ----
  $('liveRows').innerHTML = live.map(function (p) {
    return '<tr><td><strong>' + esc(p.name) + '</strong><br><span class="flat">' + esc(p.slug) + '</span></td>' +
      '<td>' + esc(p.category || '—') + '</td>' +
      '<td class="num">' + money(p.tvl_usd) + '</td>' +
      '<td class="num">' + money(p.mcap_usd) + '</td>' +
      '<td class="num">' + pct(p.change_7d) + '</td></tr>';
  }).join('');

  // ---- events ----
  $('q').addEventListener('input', function (e) { state.q = e.target.value; renderRows(); });
  $('cat').addEventListener('change', function (e) { state.cat = e.target.value; renderRows(); });
  $('chain').addEventListener('change', function (e) { state.chain = e.target.value; renderRows(); });
  $('watchOnly').addEventListener('change', function (e) { state.watchOnly = e.target.checked; renderRows(); });
  $('sort').addEventListener('change', function (e) { state.sort = e.target.value; renderRows(); });
  $('rows').addEventListener('click', function (e) {
    var tr = e.target.closest ? e.target.closest('tr[data-slug]') : null;
    if (tr) { showDetail(tr.getAttribute('data-slug')); writeHash(); }
  });
  document.querySelectorAll('#board th[data-sort]').forEach(function (th) {
    th.addEventListener('click', function () {
      state.sort = th.getAttribute('data-sort');
      $('sort').value = state.sort;
      renderRows();
    });
  });
  $('back').addEventListener('click', function () { hideDetail(); writeHash(); });

  function writeHash() {
    var parts = [];
    if (state.detail) parts.push('detail=' + encodeURIComponent(state.detail));
    if (state.watchOnly) parts.push('watchlist=1');
    if (state.cat) parts.push('category=' + encodeURIComponent(state.cat));
    if (state.q) parts.push('q=' + encodeURIComponent(state.q));
    history.replaceState(null, '', parts.length ? '#' + parts.join('&') : location.pathname);
  }
  function readHash() {
    var h = location.hash.replace(/^#/, '');
    if (!h) return;
    h.split('&').forEach(function (kv) {
      var p = kv.split('=');
      var k = decodeURIComponent(p[0] || '');
      var v = decodeURIComponent(p[1] || '');
      if (k === 'detail') state.detail = v;
      if (k === 'watchlist' && v === '1') { state.watchOnly = true; $('watchOnly').checked = true; }
      if (k === 'category') { state.cat = v; $('cat').value = v; }
      if (k === 'q') { state.q = v; $('q').value = v; }
    });
  }

  readHash();
  renderRows();
  if (state.detail) showDetail(state.detail);
})();
