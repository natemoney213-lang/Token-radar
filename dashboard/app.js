// Token Radar v4 dashboard. All figures come from window.RADAR, recomputed by
// main.ts from the sealed snapshot. No network, no external assets, no hidden
// competitor data. Hash state supports direct board, detail, filtered, evidence,
// audit and recorded-token views.
const R = window.RADAR;
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const usd = (n) => n == null ? '—' : n >= 1e9 ? '$'+(n/1e9).toFixed(2)+'B' : n >= 1e6 ? '$'+(n/1e6).toFixed(1)+'M' : n >= 1e3 ? '$'+Math.round(n/1e3)+'K' : '$'+Math.round(n);
const exact = (n) => '$'+Math.round(n).toLocaleString('en-US');
const pct = (n, d=1) => (100*n).toFixed(d)+'%';
const signed = (n) => n == null ? '—' : (n > 0 ? '+' : '') + n.toFixed(1) + '%';
const params = new URLSearchParams(location.hash.slice(1));
const V = R.value_evidence, P = R.propensity_evidence, U = R.universe;

$('lede').textContent = `A robust size curve ranks ${U.ranked} clean no-token candidates by conditional value if their ${R.as_of} record stayed as it is. Recorded tokens and structural exclusions stay visible in a complete audit ledger.`;
$('equation').innerHTML = [
  [U.total,'snapshot records',''],[U.ranked,'ranked','lime'],[U.recorded_token,'token recorded','cyan'],
  [U.structural_exclusion,'structural exclusions','amber'],[U.watchlist+'/'+U.watchlist,'watchlist covered','lime']
].map(([n,l,c]) => `<div class="stat ${c}"><b>${n}</b><span>${l}</span></div>`).join('');
$('hero-evidence').innerHTML = [
  ['Size-curve slope', V.slope.toFixed(3)+' <small>log TVL</small>'],
  ['5-fold MAE', V.cross_validation.mae_log.toFixed(3)+' <small>vs '+V.global_ratio_baseline.mae_log.toFixed(3)+' baseline</small>'],
  ['Within 3×', pct(V.cross_validation.within_3x,1)+' <small>out of fold</small>'],
  ['Propensity AUC / Brier', P.auc.toFixed(3)+' / '+P.brier.toFixed(3)],
  ['Bootstrap', R.bootstrap_replicates.toLocaleString()+' <small>full refits</small>']
].map(([a,b]) => `<div class="metric"><span>${a}</span><b>${b}</b></div>`).join('');
$('footer').textContent = `${R.source} · snapshot ${R.as_of} · ${R.model_version}. Conditional estimates, not investment advice. Gas, capital and reward scenarios are illustrative; no airdrop or token is promised.`;

function options(id, values, label) {
  $(id).innerHTML = `<option value="">${label}</option>` + values.map(v => `<option>${esc(v)}</option>`).join('');
}
options('category', [...new Set(R.rows.map(r => r.category || 'Uncategorised'))].sort(), 'All categories');
options('chain', [...new Set(R.rows.flatMap(r => r.chains))].sort(), 'All chains');
if (params.get('category')) $('category').value = params.get('category');
if (params.get('chain')) $('chain').value = params.get('chain');
if (params.get('q')) $('search').value = params.get('q');
if (params.get('sort')) $('sort').value = params.get('sort');
$('watchlist').checked = params.get('watchlist') === '1';

function filteredRows() {
  const q = $('search').value.toLowerCase(), cat = $('category').value, chain = $('chain').value;
  let rows = R.rows.filter(r =>
    (!q || (r.name+' '+r.slug).toLowerCase().includes(q)) &&
    (!cat || (r.category || 'Uncategorised') === cat) &&
    (!chain || r.chains.includes(chain)) &&
    (!$('watchlist').checked || r.watchlist));
  const sort = $('sort').value;
  const key = {
    rank:r=>r.rank, propensity:r=>-r.recorded_token_propensity,
    screen:r=>-r.propensity_weighted_screen_usd, tvl:r=>-r.tvl_usd,
    growth:r=>-(r.change_7d ?? -999), breakeven:r=>r.farm_economics.breakeven_reward_usd
  }[sort];
  return rows.sort((a,b) => key(a)-key(b) || a.rank-b.rank);
}

function renderBoard() {
  const rows = filteredRows(), max = Math.max(...R.rows.map(r => r.implied_value_usd));
  $('board-count').textContent = `${rows.length} of ${R.rows.length} candidates`;
  $('rows').innerHTML = rows.map(r => `<tr data-slug="${esc(r.slug)}">
    <td class="rank">${r.rank}</td>
    <td><span class="name">${esc(r.name)}</span>${r.watchlist?'<span class="badge">WATCHLIST</span>':''}<span class="sub">${esc(r.slug)} · ${r.age_days == null ? 'listing date missing' : r.age_days+' days tracked'}</span></td>
    <td>${esc(r.category || 'Uncategorised')}<span class="sub">${esc(r.chains.join(' · ') || 'No chain recorded')}</span></td>
    <td class="num">${usd(r.tvl_usd)}</td>
    <td class="num ${r.change_7d > 0 ? 'up' : r.change_7d < 0 ? 'down' : ''}">${signed(r.change_7d)}</td>
    <td class="num"><span class="value">${usd(r.implied_value_usd)}</span><span class="bar" style="width:${Math.max(4,100*r.implied_value_usd/max)}%"></span></td>
    <td class="num">${pct(r.recorded_token_propensity,0)}</td>
    <td class="num"><span class="pill">${r.rank_interval_90.low}–${r.rank_interval_90.high}</span></td>
  </tr>`).join('') || '<tr><td colspan="8">No candidate matches these filters.</td></tr>';
  document.querySelectorAll('#rows tr[data-slug]').forEach(tr => tr.onclick = () => showDetail(tr.dataset.slug));
}
['search','category','chain','sort','watchlist'].forEach(id => $(id).addEventListener('input', renderBoard));
$('reset').onclick = () => { $('search').value=''; $('category').value=''; $('chain').value=''; $('sort').value='rank'; $('watchlist').checked=false; renderBoard(); };

function show(view) {
  ['board','detail','evidence','audit','live'].forEach(v => $('view-'+v).hidden = v !== view);
  document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('active', b.dataset.view === view || (view==='detail' && b.dataset.view==='board')));
}
document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => show(b.dataset.view));

function showDetail(slug) {
  const r = R.rows.find(x => x.slug === slug); if (!r) return;
  const e = r.farm_economics, band = r.rank_interval_90;
  $('view-detail').innerHTML = `
    <button class="back" id="back">← Ranked board</button>
    <div class="detail-top"><div>
      <p class="eyebrow">RANK ${r.rank} · ${esc(r.category || 'Uncategorised')} ${r.watchlist?'· WATCHLIST':''}</p>
      <div class="detail-title">${esc(r.name)}</div>
      <p class="muted">${esc(r.chains.join(' · '))} · TVL ${exact(r.tvl_usd)} · 7-day ${signed(r.change_7d)} · ${r.age_days == null ? 'listing date missing' : r.age_days+' days tracked'}</p>
    </div><div class="card"><span class="fine">CONDITIONAL VALUE</span><div class="big lime">${usd(r.implied_value_usd)}</div><span class="fine">80% prediction interval ${usd(r.prediction_low_usd)}–${usd(r.prediction_high_usd)}</span></div></div>
    <div class="facts">
      <div class="fact"><span>Size curve</span><b>${usd(r.size_curve_value_usd)}</b></div>
      <div class="fact"><span>90% bootstrap rank</span><b>${band.low}–${band.high}</b><small class="fine">median ${band.median} · top-10 ${pct(band.top10_share,0)}</small></div>
      <div class="fact"><span>Recorded-token propensity</span><b>${pct(r.recorded_token_propensity,1)}</b><small class="fine">not launch probability</small></div>
      <div class="fact"><span>Propensity-weighted screen</span><b>${usd(r.propensity_weighted_screen_usd)}</b><small class="fine">secondary sort only</small></div>
    </div>
    <div class="grid2">
      <div class="card"><h3>Exact model path</h3><div class="formula">log value = ${V.intercept.toFixed(4)} + ${V.slope.toFixed(4)} × log(TVL / $50M)<br>+ growth ${r.growth_adjustment_log.toFixed(4)} + age ${r.age_adjustment_log.toFixed(4)} + category ${r.category_effect_log.toFixed(4)}<br>category comparables = ${r.category_comps}; effect pooled n/(n+8), capped ±0.20</div>
      <p class="fine">The prediction interval uses out-of-fold residuals (${V.oof_residual_q10.toFixed(2)} to ${V.oof_residual_q90.toFixed(2)} log points). It is wide because recorded market caps at similar TVL are genuinely dispersed.</p></div>
      <div class="card"><h3>Farm economics</h3>
        <div class="metric"><span>Capital at risk</span><b>${exact(e.capital_usd)}</b></div>
        <div class="metric"><span>Sunk gas + opportunity</span><b>$${e.sunk_low_usd}–$${e.sunk_high_usd}</b></div>
        <div class="metric"><span>Break-even reward</span><b>$${e.breakeven_reward_usd}</b></div>
        <div class="metric"><span>Hypothetical $100 reward</span><b>$${e.net_at_100_usd} net · $${e.net_hourly_at_100_usd}/h</b></div>
        <div class="metric"><span>Active time / hold</span><b>${e.active_minutes} min · ${e.hold_days} days</b></div>
      </div>
    </div>
    <div class="section-head" style="margin-top:22px"><div><p class="eyebrow">CONCRETE, COSTED, NO PROMISED AIRDROP</p><h2>Eight-step farm plan</h2></div></div>
    <ol class="steps">${r.farm_steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol>`;
  $('back').onclick = () => show('board');
  show('detail');
  if (params.get('focus') === 'detail') $('view-detail').scrollIntoView();
}

function metricRows(m) {
  return [['n',m.n],['MAE (log)',m.mae_log.toFixed(3)],['Median abs. error',m.median_abs_log.toFixed(3)],
    ['RMSE (log)',m.rmse_log.toFixed(3)],['Within 2×',pct(m.within_2x)],['Within 3×',pct(m.within_3x)]]
    .map(([a,b])=>`<div class="metric"><span>${a}</span><b>${b}</b></div>`).join('');
}
$('evidence').innerHTML = `
  <div class="grid">
    <div class="card"><p class="eyebrow">ROBUST SIZE CURVE</p><div class="big lime">${V.slope.toFixed(3)}</div><p class="muted">Huber slope of log market cap on log TVL. At $50M TVL the unadjusted curve is ${usd(V.value_at_reference_tvl)}. Trained on ${V.comparable_n} structurally comparable records from ${V.recorded_mcap_n} positive market caps.</p></div>
    <div class="card"><p class="eyebrow">5-FOLD, SIZE-STRATIFIED</p>${metricRows(V.cross_validation)}</div>
    <div class="card"><p class="eyebrow">GLOBAL RATIO BASELINE</p>${metricRows(V.global_ratio_baseline)}</div>
  </div>
  <div class="grid2">
    <div class="card"><h3>Listed-date holdouts</h3><p class="fine">Expanding splits by DefiLlama listing date. This is a record-age holdout, not a true market time series, and is labelled that way.</p>
      ${V.listed_date_splits.map(s=>`<div class="metric"><span>Train ${pct(s.train_share,0)} · test from ${s.first_test_listed_at} · n=${s.n}</span><b>MAE ${s.mae_log.toFixed(3)} · 3× ${pct(s.within_3x,0)}</b></div>`).join('')}
      <h3 style="margin-top:18px">Why rank is not value × “launch odds”</h3><p class="muted">The bounty asks conditional value if the record stayed as it is and explicitly does not ask whether or when a token launches. A single snapshot has no future launch outcomes, so multiplying by an invented probability would be false precision. The propensity-weighted screen remains an optional sort.</p></div>
    <div class="card"><h3>Recorded-token propensity</h3>
      <div class="metric"><span>Comparable universe</span><b>${P.universe_n} (${P.recorded_n} recorded)</b></div>
      <div class="metric"><span>5-fold AUC</span><b>${P.auc.toFixed(4)}</b></div>
      <div class="metric"><span>Brier</span><b>${P.brier.toFixed(4)} vs ${P.base_rate_brier.toFixed(4)} base</b></div>
      <p class="fine">Ridge logistic: log TVL, clipped 7-day change, tracked age, missing-age indicator, chain count and leave-one-out smoothed category prevalence. Missing age may reflect tracking history, so it is disclosed rather than interpreted causally.</p>
      <div class="formula">β = [${P.coefficients.join(', ')}]</div></div>
  </div>
  <div class="card" style="margin-top:14px"><h3>Partially pooled category effects</h3><div class="table-wrap"><table><thead><tr><th>Category</th><th class="num">Comparables</th><th class="num">Effect (log)</th><th class="num">Board rows</th></tr></thead><tbody>
  ${R.category_effects.map(c=>`<tr><td>${esc(c.category)}</td><td class="num">${c.comparables}</td><td class="num">${c.effect_log.toFixed(4)}</td><td class="num">${c.board_rows}</td></tr>`).join('')}
  </tbody></table></div></div>`;

$('reason-counts').innerHTML = Object.entries(U.reason_counts)
  .sort((a,b)=>b[1]-a[1]).map(([r,n])=>`<div class="reason"><b>${n}</b><span>${esc(r)}</span></div>`).join('');
function renderAudit() {
  const q=$('audit-search').value.toLowerCase(), status=$('audit-status').value;
  const rows=R.audit.filter(r=>(!status||r.status===status)&&(!q||(r.name+' '+r.slug+' '+(r.category||'')).toLowerCase().includes(q)));
  $('audit-count').textContent=`${rows.length} of ${R.audit.length} records`;
  $('audit-rows').innerHTML=rows.map(r=>`<tr><td><span class="name">${esc(r.name)}</span><span class="sub">${esc(r.slug)}</span></td><td>${esc(r.category||'Uncategorised')}</td><td class="num">${usd(r.tvl_usd)}</td><td><span class="pill">${r.rank?'rank '+r.rank:esc(r.status)}</span></td><td class="muted">${esc(r.reason)}</td></tr>`).join('');
}
['audit-search','audit-status'].forEach(id=>$(id).addEventListener('input',renderAudit));
$('live-rows').innerHTML=R.live.map(r=>`<tr><td><span class="name">${esc(r.name)}</span><span class="sub">${esc(r.slug)}</span></td><td>${esc(r.category||'Uncategorised')}</td><td>${esc(r.chains.join(' · '))}</td><td class="num">${usd(r.tvl_usd)}</td><td class="num">${usd(r.mcap_usd)}</td><td class="num">${signed(r.change_7d)}</td></tr>`).join('');

renderBoard(); renderAudit();
if (params.get('compact') === '1' || params.get('detail')) document.body.classList.add('compact');
if (params.get('detail')) showDetail(params.get('detail'));
else if (['evidence','audit','live'].includes(params.get('view'))) show(params.get('view'));
if (params.get('focus') === 'board') $('view-board').scrollIntoView();
if (params.get('focus') === 'evidence') $('view-evidence').scrollIntoView();
