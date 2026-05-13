const state = { results:{}, counts:{total:0,AUTO_APPROVE:0,MANUAL_REVIEW:0,HOLD:0}, flagTypes:{}, log:[], running:false };

function init() {
  const list = document.getElementById('case-list');
  DEMO_CASES.forEach((c,i) => {
    const el = document.createElement('div');
    el.className = 'case-item';
    el.id = 'case-' + c.id;
    el.onclick = () => runCase(c);
    el.innerHTML = '<div class="case-num">Case ' + String(i+1).padStart(2,'0') + '</div>' +
      '<div class="case-name">' + c.scenario + '</div>' +
      '<div class="case-tag">' + c.applicant + ' &middot; ' + c.reg + '</div>';
    list.appendChild(el);
  });
}

function delay(ms){ return new Promise(r=>setTimeout(r,ms)); }

async function runCase(c) {
  document.querySelectorAll('.case-item').forEach(e=>e.classList.remove('active'));
  const el = document.getElementById('case-' + c.id);
  el.classList.add('active');
  document.getElementById('centre-empty').style.display = 'none';
  document.getElementById('centre-result').style.display = 'block';
  showLoading(c);
  await delay(700);
  const result = runDetection(c);
  if (!state.results[c.id]) {
    state.counts.total++;
    state.counts[result.decision]++;
    result.flags.forEach(f=>{ const t=getFlagType(f); state.flagTypes[t]=(state.flagTypes[t]||0)+1; });
    state.log.push({id:c.id,scenario:c.scenario,decision:result.decision});
  }
  state.results[c.id] = result;
  const el2 = document.getElementById('case-' + c.id);
  el2.classList.remove('active');
  const dc = result.decision==='AUTO_APPROVE'?'done-approve':result.decision==='HOLD'?'done-hold':'done-review';
  el2.classList.add(dc);
  if (!el2.querySelector('.case-badge')) {
    const bl = result.decision==='AUTO_APPROVE'?'badge-approve':result.decision==='HOLD'?'badge-hold':'badge-review';
    const bt = result.decision==='AUTO_APPROVE'?'OK':result.decision==='HOLD'?'HOLD':'Review';
    el2.innerHTML += '<span class="case-badge ' + bl + '">' + bt + '</span>';
  }
  renderResult(c, result);
  updateDashboard();
}

function showLoading(c) {
  document.getElementById('centre-result').innerHTML =
    '<div class="result-header"><div class="result-policy-id">' + c.id + '</div><div class="result-name">' + c.scenario + '</div></div>' +
    '<div class="layer-flow"><div class="layer-box shimmer"></div><div class="layer-box shimmer"></div><div class="layer-box shimmer"></div></div>' +
    '<div class="decision-block dec-review shimmer" style="height:60px;margin-bottom:14px"></div>' +
    '<div class="checks-grid">' + Array(6).fill('<div class="chk chk-skip shimmer" style="height:48px"></div>').join('') + '</div>';
}

function renderResult(c, r) {
  const decCls   = r.decision==='AUTO_APPROVE'?'dec-approve':r.decision==='HOLD'?'dec-hold':'dec-review';
  const decLabel = r.decision==='AUTO_APPROVE'?'Auto-Approve':r.decision==='HOLD'?'Hold — Do Not Issue':'Manual Review Required';
  const src  = r.detail.source;
  const v    = r.detail.vahan;
  const cfg  = getSettings();

  // Source risk score colour
  const srcColor = src.riskScore >= cfg.sourceRiskBlock ? '#F85149' : src.riskScore >= 50 ? '#D29922' : '#3FB950';

  let html = '<div class="result-header"><div class="result-policy-id">' + c.id + ' &nbsp;&middot;&nbsp; ' + c.applicant + ' &nbsp;&middot;&nbsp; ' + c.reg + '</div><div class="result-name">' + c.scenario + '</div></div>';

  // LAYER FLOW DIAGRAM
  html += '<div class="layer-flow">';
  const layers = [
    { n:'Layer 1', t:'Source Risk', sub:src ? src.sourceData.label : '—', color: srcColor, pass: src && !src.blocked },
    { n:'Layer 2', t:'Vahan Lookup', sub: v ? v.model : (r.layer==='vahan'?'Not found':'—'), color: v?'#3FB950':'#F85149', pass:!!v },
    { n:'Layer 3', t:'Full Checks', sub: r.layer==='full' ? r.checks.length + ' checks run' : r.layer==='transfer'?'Stopped: Transfer >0':r.layer==='threshold'?'Stopped: Below IDV limit':'Not reached', color: r.layer==='full'?(r.flags.length?'#F85149':'#3FB950'):'#484F58', pass: r.layer==='full' },
  ];
  layers.forEach((l,i) => {
    html += '<div class="layer-box" style="border-color:' + l.color + '">' +
      '<div class="layer-num" style="color:' + l.color + '">' + l.n + '</div>' +
      '<div class="layer-title">' + l.t + '</div>' +
      '<div class="layer-sub">' + l.sub + '</div>' +
      '</div>';
    if (i < 2) html += '<div class="layer-arrow">&rarr;</div>';
  });
  html += '</div>';

  // SOURCE RISK BLOCK
  if (src) {
    html += '<div class="source-block" style="border-color:' + srcColor + ';background:' + (src.riskScore >= cfg.sourceRiskBlock?'#1A0A0A':src.riskScore>=50?'#1C1409':'#0D1F12') + '">' +
      '<div class="source-header"><span class="source-label" style="color:' + srcColor + '">Source Risk Assessment</span>' +
      '<span class="source-score" style="color:' + srcColor + '">' + src.riskScore + '/100 &nbsp;&mdash;&nbsp; ' + src.riskLevel + '</span></div>' +
      '<div class="source-name">' + src.sourceData.label + '</div>' +
      '<div class="source-rationale">' + src.sourceData.rationale + '</div>' +
      '<div class="source-stat">Historical leakage rate: <strong>' + src.sourceData.pct + '%</strong> of policies from this source have had premium leakage or errors</div>' +
      (src.blocked ? '<div class="source-blocked">Stopped here — source risk score exceeds threshold (' + cfg.sourceRiskBlock + '). Proceeding to vehicle checks requires manual clearance.</div>' : '') +
      '</div>';
  }

  // DECISION
  html += '<div class="decision-block ' + decCls + '"><div class="dec-label">' + decLabel + '</div><div class="dec-text">' + r.decisionText + '</div></div>';

  // TRIGGERS
  if (r.triggers.length) {
    html += '<div class="res-section"><div class="res-section-title">Manual Review Triggers</div>';
    r.triggers.forEach(t => html += '<div class="trigger-item">&#9873;&nbsp;&nbsp;' + t + '</div>');
    html += '</div>';
  }

  // FLAGS
  if (r.flags.length) {
    html += '<div class="res-section"><div class="res-section-title">Flags Raised (' + r.flags.length + ')</div>';
    r.flags.forEach(f => html += '<div class="flag-item">&#10007;&nbsp;&nbsp;' + f + '</div>');
    html += '</div>';
  }

  // VAHAN DATA
  if (v) {
    const clsInfo = VEHICLE_CLASSES[v.vehicleClass];
    html += '<div class="res-section"><div class="res-section-title">Vehicle Data &mdash; Vahan</div><div class="vahan-grid">' +
      vahanCell('Vehicle Class', v.vehicleClass + (clsInfo?' ('+clsInfo.label+')':'')) +
      vahanCell('First Registered', String(v.year)) +
      vahanCell('Ownership Transfers', String(v.transfers)) +
      vahanCell('Registered Owner', v.owner) +
      vahanCell('Make / Model', v.model) +
      vahanCell('Fuel Type', v.fuel) +
      vahanCell('Engine CC', v.cc ? v.cc + ' cc' : 'N/A') +
      vahanCell('Ex-Showroom Price', fmtMoney(v.ex)) +
      vahanCell('Seating Capacity', v.seats ? v.seats + ' seats' : 'N/A') +
      (v.gvw ? vahanCell('GVW (Gross Vehicle Weight)', v.gvw.toLocaleString('en-IN') + ' kg') : '') +
      vahanCell('Hypothecation', v.hypo ? 'Yes — under bank loan' : 'No') +
      vahanCell('PUC Status', v.puc ? 'Valid' : 'EXPIRED') +
      (v.fitness ? vahanCell('Fitness Certificate', v.fitness) : '') +
      vahanCell('Pending Challans', String(v.challans)) +
      '</div></div>';
  }

  // COMPUTED IDV
  if (r.detail.compIDV !== undefined || r.detail.mktPrice) {
    const dev = r.detail.idvDev;
    const devFlag = dev != null && dev > cfg.idvDev;
    html += '<div class="res-section"><div class="res-section-title">Computed Values</div><div class="computed-row">' +
      '<div class="comp-card"><div class="comp-label">IRDAI Computed IDV</div><div class="comp-val">' + fmtMoney(r.detail.compIDV) + '</div></div>' +
      '<div class="comp-card"><div class="comp-label">Market Price (Cars24)</div><div class="comp-val">' + fmtMoney(r.detail.mktPrice) + '</div></div>' +
      '<div class="comp-card"><div class="comp-label">IDV Deviation</div><div class="comp-val' + (devFlag?' flag':'') + '">' + (dev!=null?(dev>0?'+':'')+dev.toFixed(1)+'%':'N/A') + '</div></div>' +
      '</div></div>';
  }

  // CHECKS
  html += '<div class="res-section"><div class="res-section-title">Checks Run (' + r.checks.length + ')</div><div class="checks-grid">';
  r.checks.forEach(ch => {
    const cls  = ch.status==='pass'?'chk-pass':ch.status==='fail'?'chk-fail':'chk-skip';
    const icon = ch.status==='pass'?'&#10003;':ch.status==='fail'?'&#10007;':'&mdash;';
    html += '<div class="chk ' + cls + '"><div class="chk-name">' + icon + '&nbsp;&nbsp;' + ch.name + '</div><div class="chk-detail">' + ch.detail + '</div></div>';
  });
  html += '</div></div>';

  document.getElementById('centre-result').innerHTML = html;
}

function vahanCell(k, v) {
  return '<div class="vahan-cell"><div class="vahan-key">' + k + '</div><div class="vahan-val">' + v + '</div></div>';
}

async function runAllCases() {
  if (state.running) return;
  state.running = true;
  for (const c of DEMO_CASES) { await runCase(c); await delay(350); }
  state.running = false;
}

function resetAll() {
  Object.assign(state, {results:{},counts:{total:0,AUTO_APPROVE:0,MANUAL_REVIEW:0,HOLD:0},flagTypes:{},log:[],running:false});
  document.querySelectorAll('.case-item').forEach(el => {
    el.className = 'case-item';
    const b = el.querySelector('.case-badge');
    if (b) b.remove();
  });
  document.getElementById('centre-empty').style.display  = 'flex';
  document.getElementById('centre-result').style.display = 'none';
  updateDashboard();
}

function updateDashboard() {
  const {total,AUTO_APPROVE,MANUAL_REVIEW,HOLD} = state.counts;
  document.getElementById('stat-total').textContent   = total + ' run';
  document.getElementById('stat-approve').textContent = AUTO_APPROVE + ' approved';
  document.getElementById('stat-review').textContent  = MANUAL_REVIEW + ' review';
  document.getElementById('stat-hold').textContent    = HOLD + ' hold';
  document.getElementById('stat-approve').className = 'stat-pill' + (AUTO_APPROVE>0?' green':'');
  document.getElementById('stat-review').className  = 'stat-pill' + (MANUAL_REVIEW>0?' amber':'');
  document.getElementById('stat-hold').className    = 'stat-pill' + (HOLD>0?' red':'');
  document.getElementById('d-total').textContent   = total;
  document.getElementById('d-approve').textContent = AUTO_APPROVE;
  document.getElementById('d-review').textContent  = MANUAL_REVIEW;
  document.getElementById('d-hold').textContent    = HOLD;
  if (total > 0) {
    document.getElementById('bar-approve').style.width = (AUTO_APPROVE/total*100).toFixed(1)+'%';
    document.getElementById('bar-review').style.width  = (MANUAL_REVIEW/total*100).toFixed(1)+'%';
    document.getElementById('bar-hold').style.width    = (HOLD/total*100).toFixed(1)+'%';
  }
  const fb = document.getElementById('flag-breakdown');
  const entries = Object.entries(state.flagTypes);
  fb.innerHTML = entries.length ? entries.sort((a,b)=>b[1]-a[1]).map(([k,v])=>'<div class="flag-row"><span class="flag-type">'+k+'</span><span class="flag-count">'+v+'</span></div>').join('') : '<div class="no-data">No flags yet</div>';
  const rl = document.getElementById('run-log');
  rl.innerHTML = state.log.length ? state.log.slice().reverse().slice(0,8).map(l=>{
    const dc=l.decision==='AUTO_APPROVE'?'approve':l.decision==='HOLD'?'hold':'review';
    return '<div class="log-item"><div class="log-dot '+dc+'"></div><div class="log-text"><span>'+l.id+'</span> &middot; '+l.scenario+'</div></div>';
  }).join('') : '<div class="no-data">No runs yet</div>';
}

function getFlagType(f) {
  if (f.includes('Class mismatch'))    return 'Class mismatch';
  if (f.includes('YOM'))               return 'YOM / Age mismatch';
  if (f.includes('IDV over-declared')) return 'IDV over-declared';
  if (f.includes('IDV above market'))  return 'IDV above market';
  if (f.includes('IDV unverifiable'))  return 'IDV (>5yr vehicle)';
  if (f.includes('NCB'))               return 'NCB fraud';
  if (f.includes('GVW'))               return 'GVW mismatch';
  if (f.includes('Seating'))           return 'Seating mismatch';
  if (f.includes('PUC'))               return 'PUC expired';
  if (f.includes('Fitness'))           return 'Fitness expired';
  if (f.includes('challans'))          return 'High challans';
  if (f.includes('agent'))             return 'High-risk agent';
  return 'Other';
}

init(); updateDashboard();
