/* Staff dashboard: reception + doctor */
'use strict';

(async () => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const { esc, fmt, db } = DC;
  await DC.seed();

  const S = DC.session();
  if (!S) return location.replace('login.html');
  const isDoc = S.role === 'doctor';
  const ME = isDoc ? S.doctorId : null;
  const BY = S.name;

  const state = { view: 'today', filter: null, calDate: DC.today(), calView: 'day', calDoctor: isDoc ? ME : 'all', rQuick: 'month', scrolledFor: '' };

  /* ---------------- helpers ---------------- */
  const PAL = ['#0d9488', '#6366f1', '#ea580c', '#db2777', '#0284c7', '#65a30d', '#9333ea', '#ca8a04'];
  const initials = (n) => (n || '?').replace(/^Dr\.?\s*/i, '').replace(/\(.*\)/, '').trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  const colorFor = (s) => { let h = 0; for (const c of s || '') h = (h * 31 + c.charCodeAt(0)) >>> 0; return PAL[h % PAL.length]; };
  const avatar = (name, cls = '') => `<span class="avatar ${cls}" style="background:${colorFor(name)}">${esc(initials(name))}</span>`;
  const mine = (list) => (isDoc ? list.filter((a) => a.doctorId === ME) : list);
  const myAppts = () => mine(db.appts());
  const scopedDoctors = () => (isDoc ? db.doctors().filter((d) => d.id === ME) : db.doctors());
  const patientOf = (a) => db.patient(a.patientId) || { name: 'Unknown patient', phone: '', history: [] };
  const pill = (s) => { const m = DC.STATUS[s]; return `<span class="pill-st ${m.cls}"><i class="bi ${m.icon}"></i>${m.label}</span>`; };
  const docChip = (id) => { const d = db.doctor(id); return d ? `<span class="doc-chip" style="--dc:${d.color}">${esc(d.short)}</span>` : ''; };
  const ago = (ts) => { const m = Math.round((Date.now() - ts) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} hr ago` : `${Math.round(m / 1440)} days ago`; };
  const byTime = (a, b) => (a.date + a.time).localeCompare(b.date + b.time);
  const modal = (id) => bootstrap.Modal.getOrCreateInstance($(id));
  const canvas = (id) => bootstrap.Offcanvas.getOrCreateInstance($(id));

  /* ---------------- shell ---------------- */
  const meDoc = isDoc && db.doctor(ME);
  $('#meName').textContent = S.name;
  $('#meRole').textContent = isDoc ? (meDoc ? meDoc.title.split('—')[1]?.trim() || 'Doctor' : 'Doctor') : 'Reception desk';
  $('#roleLabel').textContent = isDoc ? 'Doctor desk' : 'Reception desk';
  $('#meAvatar').textContent = initials(S.name);
  $('#meAvatar').style.background = meDoc ? meDoc.color : '#0d9488';
  if (isDoc) { $('#calDoctor').classList.add('d-none'); $('#rDoctor').disabled = true; }

  const TITLES = { today: 'Today', calendar: 'Calendar', patients: 'Patients', reports: 'Reports' };
  function setView(v) {
    state.view = v;
    $$('.side-nav button').forEach((b) => b.classList.toggle('active', b.dataset.view === v));
    $$('.view').forEach((s) => s.classList.toggle('active', s.id === 'view-' + v));
    $('#pageTitle').textContent = TITLES[v];
    closeSide(); render();
    scrollTo({ top: 0 });
  }
  $$('.side-nav button').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));
  const closeSide = () => { $('#sidebar').classList.remove('open'); $('#sideBackdrop').classList.remove('show'); };
  $('#menuBtn').addEventListener('click', () => { $('#sidebar').classList.add('open'); $('#sideBackdrop').classList.add('show'); });
  $('#sideBackdrop').addEventListener('click', closeSide);
  $('#logoutBtn').addEventListener('click', () => { DC.logout(); location.replace('login.html?bye=1'); });
  $('#resetDemo').addEventListener('click', async () => {
    if (!(await DC.ask('Reset all data?', 'This deletes every booking and report saved in this browser and loads fresh sample data.', 'Yes, reset', true))) return;
    DC.resetDemo(); location.replace('login.html');
  });
  $$('[data-new]').forEach((b) => b.addEventListener('click', () => { closeSide(); openApptForm({}); }));

  function tick() {
    const d = new Date();
    $('#clock').textContent = `${fmt.dateLong(DC.today())} · ${d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}`;
  }

  /* ================= TODAY ================= */
  function actionsFor(a, compact = false) {
    const v = db.visitFor(a.id), b = [];
    const more = `<div class="dropdown"><button class="btn btn-light border" data-bs-toggle="dropdown" aria-label="More options"><i class="bi bi-three-dots"></i></button>
      <ul class="dropdown-menu dropdown-menu-end shadow border-0" style="border-radius:14px">
        <li><button class="dropdown-item py-2" data-act="open" data-id="${a.id}"><i class="bi bi-eye me-2"></i>See details</button></li>
        ${['booked', 'arrived'].includes(a.status) ? `<li><button class="dropdown-item py-2" data-act="resched" data-id="${a.id}"><i class="bi bi-calendar2-week me-2"></i>Change date / time</button></li>
        <li><button class="dropdown-item py-2" data-act="noshow" data-id="${a.id}"><i class="bi bi-person-x me-2"></i>Patient didn't come</button></li>
        <li><hr class="dropdown-divider"></li><li><button class="dropdown-item py-2 text-danger" data-act="cancel" data-id="${a.id}"><i class="bi bi-x-circle me-2"></i>Cancel appointment</button></li>` : ''}
        ${['cancelled', 'noshow'].includes(a.status) && !DC.isTaken(a.date, a.time, a.doctorId, a.id) ? `<li><button class="dropdown-item py-2" data-act="undo" data-id="${a.id}"><i class="bi bi-arrow-counterclockwise me-2"></i>Undo — mark as booked</button></li>` : ''}
      </ul></div>`;
    if (isDoc) {
      if (a.status === 'booked' || a.status === 'arrived') b.push(`<button class="btn btn-primary" data-act="sendin" data-id="${a.id}"><i class="bi bi-door-open me-1"></i>Call in</button>`);
      if (a.status === 'in') b.push(`<button class="btn btn-glow" data-act="report" data-id="${a.id}"><i class="bi bi-pencil-square me-1"></i>Write report</button>`);
    } else {
      if (a.status === 'booked') b.push(`<button class="btn btn-outline-primary" data-act="arrive" data-id="${a.id}"><i class="bi bi-person-check me-1"></i>Patient arrived</button>`);
      if (a.status === 'arrived') b.push(`<button class="btn btn-primary" data-act="sendin" data-id="${a.id}"><i class="bi bi-door-open me-1"></i>Send to doctor</button>`);
      if (a.status === 'in') b.push(`<span class="small text-secondary">Doctor is treating</span>`);
    }
    if (a.status === 'done') {
      if (v) b.push(`<button class="btn btn-light border" data-act="view" data-id="${a.id}"><i class="bi bi-file-earmark-text me-1"></i>Report</button>`);
      else if (isDoc) b.push(`<button class="btn btn-outline-primary" data-act="report" data-id="${a.id}"><i class="bi bi-pencil-square me-1"></i>Add report</button>`);
      if (v && !v.paid && !isDoc) b.push(`<button class="btn btn-warning" data-act="paid" data-id="${a.id}"><i class="bi bi-cash me-1"></i>Collect ${fmt.money(v.fee)}</button>`);
    }
    if (!compact) b.push(more);
    return b.join('');
  }

  function renderToday() {
    const t = DC.today(), h = new Date().getHours();
    const list = myAppts().filter((a) => a.date === t).sort(byTime);
    const active = list.filter((a) => DC.ACTIVE.includes(a.status));
    const count = (s) => list.filter((a) => a.status === s).length;
    const left = count('booked') + count('arrived');
    $('#helloText').textContent = `${h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'}, ${S.name.replace(/\s*\(.*\)/, '').split(' ').slice(0, isDoc ? 2 : 1).join(' ')} 👋`;
    $('#helloSub').textContent = `${active.length} patient${active.length === 1 ? '' : 's'} today · ${left} still to come`;
    const cs = DC.clinicState();
    $('#clinicPill').innerHTML = `<i class="bi bi-circle-fill" style="color:${cs.state === 'open' ? '#86efac' : cs.state === 'lunch' ? '#fcd34d' : '#fca5a5'}"></i>${esc(cs.text)}`;

    const tiles = [['booked', 'Still to come', '#2563eb', 'bi-calendar-check'], ['arrived', 'Waiting', '#d97706', 'bi-hourglass-split'], ['in', 'With doctor', '#7c3aed', 'bi-person-workspace'], ['done', 'Completed', '#16a34a', 'bi-check2-circle']];
    $('#statRow').innerHTML = tiles.map(([s, l, c, i]) => `<div class="col-6 col-lg-3"><button class="stat ${state.filter === s ? 'active' : ''}" data-filter="${s}" style="--c:${c}"><span class="ic"><i class="bi ${i}"></i></span><span><b>${count(s)}</b><span>${l}</span></span></button></div>`).join('');

    const shown = state.filter ? list.filter((a) => a.status === state.filter) : list;
    $('#clearFilter').classList.toggle('d-none', !state.filter);
    $('#queueTitle').textContent = state.filter ? `${DC.STATUS[state.filter].label} — today` : "Today's patients";
    const nowM = DC.nowMin();
    $('#queue').innerHTML = shown.length ? shown.map((a, i) => {
      const p = patientOf(a), tr = db.treatment(a.treatment);
      const isNow = DC.toMin(a.time) <= nowM && DC.toMin(a.time) + DC.CLINIC.slot > nowM;
      return `<div class="queue-row ${isNow ? 'now' : ''}" style="animation-delay:${i * 30}ms">
        <div class="time">${fmt.t12(a.time).replace(' ', '<small class="d-inline"> ')}</small>${isNow ? '<small class="text-primary">Now</small>' : ''}</div>
        <div class="who" data-act="open" data-id="${a.id}">${avatar(p.name)}<div class="min-w-0"><b>${esc(p.name)}${a.source === 'online' ? '<span class="src-online">ONLINE</span>' : ''}</b>
          <small>${esc(tr.name)}${isDoc ? '' : ' · '}${isDoc ? '' : docChip(a.doctorId)}</small><div class="mt-1">${pill(a.status)}</div></div></div>
        <div class="acts">${actionsFor(a)}</div></div>`;
    }).join('') : `<div class="empty-state"><i class="bi bi-calendar-heart"></i>${state.filter ? 'Nobody in this list right now.' : 'No appointments today yet.'}<div class="mt-3"><button class="btn btn-glow" data-new2><i class="bi bi-plus-lg me-1"></i>Book an appointment</button></div></div>`;

    // Up next (doctor) / waiting room (reception)
    if (isDoc) {
      const cur = list.find((a) => a.status === 'in');
      const nxt = list.find((a) => a.status === 'arrived') || list.find((a) => a.status === 'booked' && DC.toMin(a.time) + DC.CLINIC.slot > nowM);
      const a = cur || nxt;
      $('#upNextPanel').innerHTML = `<div class="panel-head"><h5><i class="bi bi-person-video2 text-brand me-2"></i>${cur ? 'With you now' : 'Up next'}</h5></div><div class="panel-body">` + (a ? (() => {
        const p = patientOf(a);
        return `<div class="upnext"><div class="d-flex gap-3 align-items-center mb-3">${avatar(p.name)}<div><b class="fs-5">${esc(p.name)}</b><div class="small text-secondary">${fmt.t12(a.time)} · ${esc(db.treatment(a.treatment).name)}</div></div></div>
          ${p.history && p.history.length ? `<div class="chip-list mb-3">${p.history.map((x) => `<span><i class="bi bi-exclamation-triangle me-1"></i>${esc(x)}</span>`).join('')}</div>` : ''}
          ${a.notes ? `<p class="small mb-3"><i class="bi bi-chat-left-text me-1"></i>${esc(a.notes)}</p>` : ''}
          <div class="d-grid">${a.status === 'in' ? `<button class="btn btn-glow btn-lg" data-act="report" data-id="${a.id}"><i class="bi bi-pencil-square me-1"></i>Write report</button>` : `<button class="btn btn-primary btn-lg" data-act="sendin" data-id="${a.id}"><i class="bi bi-door-open me-1"></i>Call in now</button>`}</div></div>`;
      })() : '<div class="empty-state py-3"><i class="bi bi-cup-hot"></i>No one waiting. Relax!</div>') + '</div>';
    } else {
      const waiting = list.filter((a) => a.status === 'arrived');
      $('#upNextPanel').innerHTML = `<div class="panel-head"><h5><i class="bi bi-hourglass-split text-warning me-2"></i>Waiting room</h5><span class="badge rounded-pill text-bg-warning">${waiting.length}</span></div><div class="panel-body py-2">` +
        (waiting.length ? waiting.map((a) => { const p = patientOf(a), arr = (a.log || []).filter((l) => l.s === 'arrived').pop();
          return `<div class="free-row">${avatar(p.name)}<div class="flex-grow-1 min-w-0"><b class="d-block text-truncate">${esc(p.name)}</b><small class="text-secondary">${docChip(a.doctorId)} · ${arr ? 'waiting ' + ago(arr.at).replace(' ago', '') : fmt.t12(a.time)}</small></div><button class="btn btn-sm btn-primary" data-act="sendin" data-id="${a.id}">Send in</button></div>`; }).join('')
          : '<p class="text-secondary small my-2">Nobody is waiting right now. When a patient comes, tap <b>Patient arrived</b>.</p>') + '</div>';
    }

    // New online bookings
    const fresh = unseen();
    $('#newBookingsPanel').innerHTML = `<div class="panel-head"><h5><i class="bi bi-globe2 text-brand me-2"></i>New online bookings</h5>${fresh.length ? `<button class="btn btn-sm btn-link" data-act="seenall">Mark all seen</button>` : ''}</div><div class="panel-body py-2">` +
      (fresh.length ? fresh.map((a) => { const p = patientOf(a);
        return `<div class="free-row" role="button" data-act="open" data-id="${a.id}">${avatar(p.name)}<div class="flex-grow-1 min-w-0"><b class="d-block text-truncate">${esc(p.name)} <span class="badge text-bg-danger">NEW</span></b><small class="text-secondary">${fmt.rel(a.date)} ${fmt.t12(a.time)} · ${esc(db.treatment(a.treatment).name)}</small></div><i class="bi bi-chevron-right text-secondary"></i></div>`; }).join('')
        : '<p class="text-secondary small my-2"><i class="bi bi-check2-all me-1"></i>All caught up. New website bookings will appear here with a bell sound.</p>') + '</div>';

    // Next free per doctor
    $('#freeList').innerHTML = scopedDoctors().map((d) => {
      const n = DC.nextFree(t, d.id, null, 1)[0];
      return `<div class="free-row"><span class="avatar" style="background:${d.color}">${esc(d.initials)}</span><div class="flex-grow-1"><b class="d-block">${esc(d.short)}</b><small class="text-secondary">${n ? `${fmt.rel(n.date)}, ${fmt.t12(n.time)}` : 'Fully booked'}</small></div>
        ${n ? `<button class="btn btn-sm btn-outline-primary" data-book="${d.id}|${n.date}|${n.time}">Book</button>` : ''}</div>`;
    }).join('');
    $('#navTodayCount').textContent = left;
  }
  $('#statRow').addEventListener('click', (e) => { const b = e.target.closest('[data-filter]'); if (!b) return; state.filter = state.filter === b.dataset.filter ? null : b.dataset.filter; renderToday(); });
  $('#clearFilter').addEventListener('click', () => { state.filter = null; renderToday(); });

  /* ================= CALENDAR ================= */
  function weekStart(d) { const dt = DC.parse(d), dow = (dt.getDay() + 6) % 7; return DC.addDays(d, -dow); }
  function renderCalendar() {
    const docs = state.calDoctor === 'all' ? db.doctors() : db.doctors().filter((d) => d.id === state.calDoctor);
    const sel = $('#calDoctor');
    if (!sel.options.length) sel.innerHTML = '<option value="all">All doctors</option>' + db.doctors().map((d) => `<option value="${d.id}">${esc(d.name)}</option>`).join('');
    sel.value = state.calDoctor;
    $('#calDate').value = state.calDate;
    $$('.seg [data-cv]').forEach((b) => b.classList.toggle('active', b.dataset.cv === state.calView));
    $('#docLegend').innerHTML = docs.map((d) => `<span class="doc-chip" style="--dc:${d.color}">${esc(d.name)}</span>`).join('') +
      '<span class="doc-chip" style="--dc:repeating-linear-gradient(45deg,#fff3dc,#fff3dc 2px,#f4d28a 2px,#f4d28a 4px)">Lunch 2–4 PM</span>';

    const appts = db.appts();
    const slots = DC.daySlots(), t = DC.today(), lf = DC.toMin(DC.CLINIC.lunchFrom);
    let cols, html = '';
    if (state.calView === 'day') {
      $('#calLabel').textContent = fmt.dateLong(state.calDate);
      cols = docs.map((d) => ({ date: state.calDate, doc: d }));
      $('#cal').style.gridTemplateColumns = `86px repeat(${cols.length}, minmax(180px, 1fr))`;
      html += '<div class="h corner"></div>' + cols.map((c) => `<div class="h" style="border-top:4px solid ${c.doc.color}">${esc(c.doc.name)}<small>${appts.filter((a) => a.date === c.date && a.doctorId === c.doc.id && DC.ACTIVE.includes(a.status)).length} booked</small></div>`).join('');
    } else {
      const ws = weekStart(state.calDate);
      cols = Array.from({ length: 7 }, (_, i) => ({ date: DC.addDays(ws, i) }));
      $('#calLabel').textContent = `${fmt.dm(cols[0].date)} – ${fmt.dm(cols[6].date)} ${DC.parse(cols[6].date).getFullYear()}`;
      $('#cal').style.gridTemplateColumns = `86px repeat(7, minmax(130px, 1fr))`;
      html += '<div class="h corner"></div>' + cols.map((c) => `<div class="h ${c.date === t ? 'today-col' : ''}" role="button" data-goday="${c.date}">${fmt.dow(c.date)} ${DC.parse(c.date).getDate()}<small>${c.date === t ? 'Today' : DC.isOpenDay(c.date) ? appts.filter((a) => a.date === c.date && DC.ACTIVE.includes(a.status) && docs.some((d) => d.id === a.doctorId)).length + ' booked' : 'Closed'}</small></div>`).join('');
    }
    let lunchDone = false;
    for (const time of slots) {
      if (!lunchDone && DC.toMin(time) >= lf) { html += `<div class="lunch"><i class="bi bi-cup-hot me-1"></i>${fmt.t12(DC.CLINIC.lunchFrom)} – ${fmt.t12(DC.CLINIC.lunchTo)} · Lunch break — no appointments</div>`; lunchDone = true; }
      html += `<div class="tm" data-t="${time}">${fmt.t12(time)}</div>`;
      for (const c of cols) {
        const cdocs = c.doc ? [c.doc] : docs;
        const here = appts.filter((a) => a.date === c.date && a.time === time && cdocs.some((d) => d.id === a.doctorId)).sort((a, b) => DC.ACTIVE.includes(b.status) - DC.ACTIVE.includes(a.status));
        const open = DC.isOpenDay(c.date);
        const freeDoc = cdocs.find((d) => !DC.isTaken(c.date, time, d.id));
        const past = DC.isPast(c.date, time);
        const canBook = open && freeDoc && (!past || c.date === t);
        const cls = ['cell', past || !open ? 'past' : '', canBook && !here.some((a) => DC.ACTIVE.includes(a.status) && cdocs.length === 1) ? 'free' : '', c.date === t && state.calView === 'week' ? 'today-col' : ''].join(' ');
        const evs = here.map((a) => {
          const p = patientOf(a), d = db.doctor(a.doctorId), mini = state.calView === 'week';
          return `<div class="ev ${DC.STATUS[a.status].cls} ${mini ? 'mini' : ''}" style="--dc:${d.color}" data-act="open" data-id="${a.id}" title="${esc(p.name)} · ${esc(DC.STATUS[a.status].label)}">
            <b><span class="dot"></span>${esc(mini ? p.name.split(' ')[0] : p.name)}</b>${mini ? '' : `<small>${esc(db.treatment(a.treatment).name)} · ${DC.STATUS[a.status].short}</small>`}</div>`;
        }).join('');
        html += `<div class="${cls}" ${canBook ? `data-slot="${c.date}|${time}|${c.doc ? c.doc.id : state.calDoctor === 'all' ? freeDoc.id : state.calDoctor}"` : ''}>${evs}</div>`;
      }
    }
    $('#cal').innerHTML = html;
    // red "now" line
    if (cols.some((c) => c.date === t)) {
      const m = DC.nowMin(), slotStart = DC.fromMin(m - ((m - DC.toMin(DC.CLINIC.open)) % DC.CLINIC.slot));
      const row = $(`#cal .tm[data-t="${slotStart}"]`);
      if (row) { const line = document.createElement('div'); line.className = 'now-line'; line.style.top = row.offsetTop + ((m - DC.toMin(slotStart)) / DC.CLINIC.slot) * row.offsetHeight + 'px'; $('#cal').appendChild(line); }
    }
    const key = state.calView + state.calDate + state.calDoctor;
    if (state.scrolledFor !== key) {
      state.scrolledFor = key;
      const target = $('#cal .now-line') || $('#cal .ev');
      $('#calWrap').scrollTop = target ? Math.max(0, target.offsetTop - 140) : 0;
    }
  }
  const calStep = (n) => { state.calDate = DC.addDays(state.calDate, state.calView === 'week' ? 7 * n : n); renderCalendar(); };
  $('#calPrev').addEventListener('click', () => calStep(-1));
  $('#calNext').addEventListener('click', () => calStep(1));
  $('#calToday').addEventListener('click', () => { state.calDate = DC.today(); renderCalendar(); });
  $('#calDate').addEventListener('change', (e) => { if (e.target.value) { state.calDate = e.target.value; renderCalendar(); } });
  $('#calDoctor').addEventListener('change', (e) => { state.calDoctor = e.target.value; renderCalendar(); });
  $$('.seg [data-cv]').forEach((b) => b.addEventListener('click', () => { state.calView = b.dataset.cv; renderCalendar(); }));
  $('#cal').addEventListener('click', (e) => {
    if (e.target.closest('[data-act]')) return;
    const g = e.target.closest('[data-goday]'); if (g) { state.calDate = g.dataset.goday; state.calView = 'day'; renderCalendar(); return; }
    const c = e.target.closest('[data-slot]'); if (!c) return;
    const [date, time, doctorId] = c.dataset.slot.split('|');
    openApptForm({ date, time, doctorId });
  });

  /* ================= PATIENTS ================= */
  function renderPatients() {
    const q = $('#patSearch').value.trim().toLowerCase();
    const appts = myAppts(), visits = db.visits(), t = DC.today();
    let pats = db.patients();
    if (isDoc) { const ids = new Set(appts.map((a) => a.patientId)); pats = pats.filter((p) => ids.has(p.id)); }
    if (q) pats = pats.filter((p) => p.name.toLowerCase().includes(q) || p.phone.includes(q));
    const rows = pats.map((p) => {
      const pa = appts.filter((a) => a.patientId === p.id);
      const done = pa.filter((a) => a.status === 'done').sort(byTime);
      const next = pa.filter((a) => ['booked', 'arrived'].includes(a.status) && a.date >= t).sort(byTime)[0];
      return { p, visits: done.length, last: done.pop(), next };
    }).sort((a, b) => (b.last ? b.last.date : '').localeCompare(a.last ? a.last.date : '') || a.p.name.localeCompare(b.p.name));
    $('#patCount').textContent = `(${rows.length})`;
    $('#patTable').innerHTML = rows.length ? rows.map(({ p, visits: n, last, next }) => `<tr data-pat="${p.id}">
      <td><div class="d-flex align-items-center gap-2">${avatar(p.name, 'sm')}<b>${esc(p.name)}</b>${p.history && p.history.length ? '<i class="bi bi-exclamation-triangle-fill text-danger small" title="Has medical history"></i>' : ''}</div></td>
      <td>${fmt.phone(p.phone)}</td><td>${p.age || '—'} / ${esc(p.gender || '—')}</td><td>${n}</td>
      <td>${last ? fmt.rel(last.date) : '<span class="text-secondary">—</span>'}</td>
      <td>${next ? `<span class="text-brand fw-semibold">${fmt.rel(next.date)}, ${fmt.t12(next.time)}</span>` : '<span class="text-secondary">—</span>'}</td></tr>`).join('')
      : '<tr><td colspan="6"><div class="empty-state"><i class="bi bi-search"></i>No patient found.</div></td></tr>';
  }
  $('#patSearch').addEventListener('input', renderPatients);
  $('#patTable').addEventListener('click', (e) => { const r = e.target.closest('[data-pat]'); if (r) openPatient(r.dataset.pat); });

  function openPatient(id) {
    const p = db.patient(id); if (!p) return;
    const list = myAppts().filter((a) => a.patientId === id).sort(byTime).reverse();
    $('#patTitle').textContent = p.name;
    $('#patBody').innerHTML = `
      <div class="d-flex align-items-center gap-3 mb-3">${avatar(p.name)}<div><b class="fs-5">${esc(p.name)}</b><div class="text-secondary small">${p.age ? p.age + ' yrs' : ''} ${esc(p.gender || '')}</div></div></div>
      <div class="info-grid mb-3"><div><small>Mobile</small><b><a href="tel:+91${p.phone}">${fmt.phone(p.phone)}</a></b></div><div><small>Email</small><b>${esc(p.email || '—')}</b></div></div>
      <small class="text-secondary d-block mb-1">Medical history</small>
      <div class="chip-list mb-3">${p.history && p.history.length ? p.history.map((x) => `<span>${esc(x)}</span>`).join('') : '<em class="text-secondary small">Nothing noted</em>'}</div>
      <div class="d-flex gap-2 mb-4"><button class="btn btn-glow flex-fill" data-bookpat="${p.id}"><i class="bi bi-calendar-plus me-1"></i>Book appointment</button><a class="btn btn-light border" href="tel:+91${p.phone}"><i class="bi bi-telephone"></i></a></div>
      <h6 class="fw-bold mb-3">Visit history (${list.length})</h6>
      <ul class="timeline">${list.map((a) => { const v = db.visitFor(a.id), st = DC.STATUS[a.status];
        return `<li class="${st.cls}"><div class="d-flex justify-content-between gap-2"><b>${fmt.date(a.date)}</b>${pill(a.status)}</div>
          <div class="small text-secondary">${fmt.t12(a.time)} · ${esc(db.treatment(a.treatment).name)} · ${esc(db.doctor(a.doctorId)?.short || '')}</div>
          ${v ? `<div class="small mt-1"><i class="bi bi-clipboard2-pulse me-1 text-brand"></i>${esc(v.diagnosis)}</div><button class="btn btn-sm btn-link px-0" data-act="view" data-id="${a.id}">Open report</button>` : `<button class="btn btn-sm btn-link px-0" data-act="open" data-id="${a.id}">Details</button>`}</li>`; }).join('') || '<li class="text-secondary small">No visits yet.</li>'}</ul>`;
    canvas('#patDrawer').show();
  }
  $('#patBody').addEventListener('click', (e) => {
    const b = e.target.closest('[data-bookpat]'); if (!b) return;
    const p = db.patient(b.dataset.bookpat); canvas('#patDrawer').hide(); openApptForm({ patient: p });
  });

  /* ================= REPORTS ================= */
  function quickRange(q) {
    const t = DC.today();
    if (q === 'today') return [t, t];
    if (q === 'week') return [DC.addDays(t, -6), t];
    const d = DC.parse(t); return [DC.ymd(new Date(d.getFullYear(), d.getMonth(), 1)), t];
  }
  function reportRows() {
    const from = $('#rFrom').value, to = $('#rTo').value, doc = isDoc ? ME : $('#rDoctor').value, q = $('#rSearch').value.trim().toLowerCase();
    return db.visits().filter((v) => (!from || v.date >= from) && (!to || v.date <= to) && (doc === 'all' || v.doctorId === doc)).map((v) => ({ v, a: db.appt(v.apptId), p: db.patient(v.patientId) || { name: '?', phone: '' } }))
      .filter((r) => r.a && (!q || r.p.name.toLowerCase().includes(q) || r.p.phone.includes(q))).sort((x, y) => byTime(y.a, x.a));
  }
  function renderReports() {
    const sel = $('#rDoctor');
    if (!sel.options.length) { sel.innerHTML = '<option value="all">All doctors</option>' + db.doctors().map((d) => `<option value="${d.id}">${esc(d.name)}</option>`).join(''); if (isDoc) sel.value = ME; }
    if (!$('#rFrom').value) { const [f, t] = quickRange(state.rQuick); $('#rFrom').value = f; $('#rTo').value = t; }
    const rows = reportRows();
    const billed = rows.reduce((s, r) => s + (+r.v.fee || 0), 0), got = rows.filter((r) => r.v.paid).reduce((s, r) => s + (+r.v.fee || 0), 0);
    const stat = (l, v, c, i) => `<div class="col-6 col-xl-3"><div class="stat" style="--c:${c};cursor:default"><span class="ic"><i class="bi ${i}"></i></span><span><b>${v}</b><span>${l}</span></span></div></div>`;
    $('#rStats').innerHTML = stat('Patients treated', rows.length, '#0d9488', 'bi-people') + stat('Total fees', fmt.money(billed), '#6366f1', 'bi-receipt') + stat('Collected', fmt.money(got), '#16a34a', 'bi-cash-stack') + stat('Pending', fmt.money(billed - got), '#dc2626', 'bi-hourglass');
    $('#rTable').innerHTML = rows.length ? rows.map(({ v, a, p }) => `<tr data-act="view" data-id="${a.id}">
      <td class="text-nowrap">${fmt.dm(v.date)}<div class="small text-secondary">${fmt.t12(a.time)}</div></td>
      <td><b>${esc(p.name)}</b><div class="small text-secondary">${esc(v.diagnosis || '')}</div></td>
      <td>${docChip(v.doctorId)}</td><td>${esc(db.treatment(a.treatment).name)}</td><td class="fw-semibold">${fmt.money(v.fee)}</td>
      <td>${v.paid ? '<span class="paid-yes"><i class="bi bi-check-circle-fill me-1"></i>Paid</span>' : `<span class="paid-no"><i class="bi bi-clock me-1"></i>Pending</span>`}</td></tr>`).join('')
      : '<tr><td colspan="6"><div class="empty-state"><i class="bi bi-file-earmark"></i>No reports for these filters.</div></td></tr>';
    const counts = {};
    rows.forEach(({ a }) => { const n = db.treatment(a.treatment).name; counts[n] = (counts[n] || 0) + 1; });
    const top = Object.entries(counts).sort((x, y) => y[1] - x[1]).slice(0, 7), max = top[0] ? top[0][1] : 1;
    $('#rBars').innerHTML = top.length ? top.map(([n, c]) => `<div class="bar-row"><span class="text-truncate">${esc(n)}</span><div class="bar"><i data-w="${(c / max) * 100}"></i></div><b class="text-end">${c}</b></div>`).join('') : '<p class="text-secondary small mb-0">No data yet.</p>';
    requestAnimationFrame(() => $$('#rBars [data-w]').forEach((el) => { el.style.width = el.dataset.w + '%'; }));
  }
  ['#rFrom', '#rTo', '#rDoctor'].forEach((s) => $(s).addEventListener('change', () => { state.rQuick = null; $$('#rQuick button').forEach((b) => b.classList.remove('active')); renderReports(); }));
  $('#rSearch').addEventListener('input', renderReports);
  $('#rQuick').addEventListener('click', (e) => {
    const b = e.target.closest('[data-q]'); if (!b) return;
    state.rQuick = b.dataset.q; $$('#rQuick button').forEach((x) => x.classList.toggle('active', x === b));
    const [f, t] = quickRange(b.dataset.q); $('#rFrom').value = f; $('#rTo').value = t; renderReports();
  });
  $('#rCsv').addEventListener('click', () => {
    const rows = reportRows();
    const head = ['Date', 'Time', 'Booking ID', 'Patient', 'Mobile', 'Doctor', 'Treatment', 'Diagnosis', 'Teeth', 'Fee', 'Payment'];
    const q = (s) => `"${String(s ?? '').replace(/"/g, '""')}"`;
    const csv = [head, ...rows.map(({ v, a, p }) => [v.date, fmt.t12(a.time), a.ref, p.name, p.phone, db.doctor(v.doctorId)?.name, db.treatment(a.treatment).name, v.diagnosis, (v.teeth || []).join(' '), v.fee, v.paid ? 'Paid' : 'Pending'])].map((r) => r.map(q).join(',')).join('\r\n');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' }));
    link.download = `SmileCare-reports-${$('#rFrom').value}-to-${$('#rTo').value}.csv`; link.click();
    DC.toast(`${rows.length} reports downloaded. Open the file in Excel.`, 'success');
  });

  /* ================= Appointment drawer ================= */
  function openAppt(id) {
    const a = db.appt(id); if (!a) return;
    if (!a.seen) { DC.updateAppt(id, { seen: true }); renderBell(); }
    const p = patientOf(a), d = db.doctor(a.doctorId), tr = db.treatment(a.treatment), v = db.visitFor(a.id);
    const order = ['booked', 'arrived', 'in', 'done'], idx = order.indexOf(a.status);
    let big = '';
    if (isDoc) {
      if (a.status === 'booked' || a.status === 'arrived') big += `<button class="btn btn-primary" data-act="sendin" data-id="${a.id}"><i class="bi bi-door-open me-1"></i>Call patient in</button>`;
      if (a.status === 'in' || (a.status === 'done' && !v)) big += `<button class="btn btn-glow" data-act="report" data-id="${a.id}"><i class="bi bi-pencil-square me-1"></i>Write visit report</button>`;
    } else {
      if (a.status === 'booked') big += `<button class="btn btn-primary" data-act="arrive" data-id="${a.id}"><i class="bi bi-person-check me-1"></i>Patient has arrived</button>`;
      if (a.status === 'arrived') big += `<button class="btn btn-primary" data-act="sendin" data-id="${a.id}"><i class="bi bi-door-open me-1"></i>Send to doctor</button>`;
      if (a.status === 'in') big += `<button class="btn btn-outline-success" data-act="finish" data-id="${a.id}"><i class="bi bi-check2-circle me-1"></i>Mark visit completed</button>`;
    }
    if (v) big += `<button class="btn btn-light border" data-act="view" data-id="${a.id}"><i class="bi bi-file-earmark-text me-1"></i>Open report</button>`;
    if (v && !v.paid && !isDoc) big += `<button class="btn btn-warning" data-act="paid" data-id="${a.id}"><i class="bi bi-cash me-1"></i>Payment received ${fmt.money(v.fee)}</button>`;
    if (['booked', 'arrived'].includes(a.status)) big += `<button class="btn btn-light border" data-act="resched" data-id="${a.id}"><i class="bi bi-calendar2-week me-1"></i>Change date / time</button>`;

    $('#drawerTitle').textContent = `Booking ${a.ref}`;
    $('#drawerBody').innerHTML = `
      <div class="d-flex align-items-center gap-3 mb-3" role="button" data-pat-open="${p.id}">${avatar(p.name)}<div class="flex-grow-1"><b class="fs-5">${esc(p.name)}</b><div class="small text-secondary">${p.age ? p.age + ' yrs · ' : ''}${esc(p.gender || '')} · <span class="text-brand">View profile</span></div></div>${pill(a.status)}</div>
      ${p.history && p.history.length ? `<div class="chip-list mb-3">${p.history.map((x) => `<span><i class="bi bi-exclamation-triangle me-1"></i>${esc(x)}</span>`).join('')}</div>` : ''}
      ${idx >= 0 ? `<div class="flow">${order.map((_, i) => `<span class="${i <= idx ? 'on' : ''}"></span>`).join('')}</div><div class="flow-labels mb-3"><span>Booked</span><span>Waiting</span><span>With doctor</span><span>Done</span></div>` : ''}
      <div class="info-grid mb-4">
        <div><small>Date</small><b>${fmt.rel(a.date)}</b></div><div><small>Time</small><b>${fmt.t12(a.time)}</b></div>
        <div><small>Doctor</small><b>${esc(d ? d.name : '—')}</b></div><div><small>Treatment</small><b>${esc(tr.name)}</b></div>
        <div><small>Mobile</small><b><a href="tel:+91${p.phone}">${fmt.phone(p.phone)}</a></b></div><div><small>Booked by</small><b>${a.source === 'online' ? 'Website' : 'Clinic'}</b></div>
        ${a.notes ? `<div style="grid-column:1/-1"><small>Notes</small><b class="fw-normal">${esc(a.notes)}</b></div>` : ''}
      </div>
      <div class="big-act mb-4">${big || '<p class="text-secondary small mb-0">Nothing to do for this booking.</p>'}</div>
      ${['booked', 'arrived'].includes(a.status) ? `<div class="d-flex gap-2 mb-4"><button class="btn btn-sm btn-outline-secondary flex-fill" data-act="noshow" data-id="${a.id}"><i class="bi bi-person-x me-1"></i>Didn't come</button><button class="btn btn-sm btn-outline-danger flex-fill" data-act="cancel" data-id="${a.id}"><i class="bi bi-x-circle me-1"></i>Cancel</button></div>` : ''}
      ${['cancelled', 'noshow'].includes(a.status) && !DC.isTaken(a.date, a.time, a.doctorId, a.id) ? `<button class="btn btn-sm btn-outline-primary w-100 mb-4" data-act="undo" data-id="${a.id}"><i class="bi bi-arrow-counterclockwise me-1"></i>Undo — mark as booked again</button>` : ''}
      <h6 class="fw-bold">History</h6>
      <ul class="timeline small">${(a.log || []).slice().reverse().map((l) => `<li class="${DC.STATUS[l.s]?.cls || ''}"><b>${DC.STATUS[l.s]?.label || l.s}</b> <span class="text-secondary">· ${new Date(l.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}${l.by ? ' · ' + esc(l.by) : ''}</span></li>`).join('')}</ul>`;
    canvas('#apptDrawer').show();
  }
  $('#drawerBody').addEventListener('click', (e) => { const p = e.target.closest('[data-pat-open]'); if (p) { canvas('#apptDrawer').hide(); openPatient(p.dataset.patOpen); } });

  /* ================= Global actions ================= */
  async function setStatus(id, s, msg) { DC.updateAppt(id, { status: s }, BY); DC.toast(msg, 'success'); afterChange(id); }
  function afterChange(id) {
    render(); renderBell();
    if ($('#apptDrawer').classList.contains('show') && id) openApptQuiet(id);
  }
  const openApptQuiet = (id) => openAppt(id); // drawer already open: just refresh its content

  document.addEventListener('click', async (e) => {
    if (e.target.closest('[data-new2]')) return openApptForm({});
    const bk = e.target.closest('[data-book]');
    if (bk) { const [doctorId, date, time] = bk.dataset.book.split('|'); return openApptForm({ doctorId, date, time }); }
    const el = e.target.closest('[data-act]'); if (!el) return;
    const id = el.dataset.id, a = id && db.appt(id), act = el.dataset.act;
    if (act !== 'seenall' && !a) return;
    const p = a && patientOf(a);
    switch (act) {
      case 'open': openAppt(id); break;
      case 'arrive': await setStatus(id, 'arrived', `${p.name} is in the waiting room.`); break;
      case 'sendin': await setStatus(id, 'in', `${p.name} has been sent to ${db.doctor(a.doctorId).short}.`); break;
      case 'finish': await setStatus(id, 'done', 'Visit marked as completed.'); break;
      case 'undo': try { DC.updateAppt(id, { status: 'booked' }, BY); DC.toast('Booking restored.', 'success'); afterChange(id); } catch (err) { DC.toast(err.message, 'error'); } break;
      case 'report': canvas('#apptDrawer').hide(); openReport(id); break;
      case 'view': canvas('#apptDrawer').hide(); canvas('#patDrawer').hide(); openPrint(id); break;
      case 'resched': canvas('#apptDrawer').hide(); openApptForm({ edit: a }); break;
      case 'paid': { const v = db.visitFor(id); DC.saveVisit({ apptId: id, paid: true, paidAt: Date.now() }); DC.toast(`${fmt.money(v.fee)} received from ${p.name}.`, 'success', 'Payment saved'); afterChange(id); break; }
      case 'cancel':
        if (await DC.ask('Cancel this appointment?', `${p.name} · ${fmt.rel(a.date)} at ${fmt.t12(a.time)}. The time will become free for others.`, 'Yes, cancel', true)) await setStatus(id, 'cancelled', 'Appointment cancelled. The time is free again.');
        break;
      case 'noshow':
        if (await DC.ask("Mark as didn't come?", `${p.name} did not come for ${fmt.t12(a.time)}.`, 'Yes, mark it')) await setStatus(id, 'noshow', 'Marked as did not come.');
        break;
      case 'seenall': unseen().forEach((x) => DC.updateAppt(x.id, { seen: true })); renderBell(); render(); break;
    }
  });

  /* ================= Appointment form ================= */
  const F = { edit: null, date: null, time: null, doctorId: null };
  $('#aHistory').innerHTML = DC.HISTORY_OPTIONS.map((h) => `<label><input type="checkbox" value="${esc(h)}"><span>${esc(h)}</span></label>`).join('');
  $('#aDoctor').innerHTML = db.doctors().map((d) => `<option value="${d.id}">${esc(d.name)}</option>`).join('');
  $('#aTreatment').innerHTML = DC.TREATMENTS.map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join('');

  function fillPatient(p) {
    $('#aName').value = p ? p.name : ''; $('#aAge').value = p ? p.age || '' : ''; $('#aEmail').value = p ? p.email || '' : '';
    $$('[name=aGender]').forEach((r) => { r.checked = !!p && r.value === p.gender; });
    $$('#aHistory input').forEach((c) => { c.checked = !!p && (p.history || []).includes(c.value); });
  }
  function openApptForm({ edit, date, time, doctorId, patient, treatment }) {
    const f = $('#apptForm'); f.reset(); $$('.is-invalid', f).forEach((x) => x.classList.remove('is-invalid'));
    F.edit = edit || null;
    const p = edit ? db.patient(edit.patientId) : patient || null;
    $('#aPhone').value = p ? p.phone : ''; fillPatient(p);
    $('#lookupHit').classList.add('d-none');
    F.doctorId = edit ? edit.doctorId : doctorId || ME || db.doctors()[0].id;
    F.date = edit ? edit.date : date || DC.today();
    F.time = edit ? edit.time : time || null;
    $('#aDoctor').value = F.doctorId; $('#aDate').value = F.date; $('#aDate').min = DC.today();
    $('#aTreatment').value = edit ? edit.treatment : treatment || 'checkup';
    $('#aNotes').value = edit ? edit.notes || '' : '';
    $('#apptTitle').textContent = edit ? `Change appointment · ${edit.ref}` : 'New appointment';
    $('#apptSave').innerHTML = edit ? '<i class="bi bi-check2-circle me-1"></i>Save changes' : '<i class="bi bi-check2-circle me-1"></i>Book appointment';
    if (F.time && DC.isTaken(F.date, F.time, F.doctorId, edit && edit.id)) F.time = null;
    renderFormSlots();
    modal('#apptModal').show();
    setTimeout(() => (p ? $('#aDate') : $('#aPhone')).focus(), 400);
  }
  function renderFormSlots() {
    const ign = F.edit && F.edit.id, t = DC.today();
    const slots = DC.slotsFor(F.date, F.doctorId, { ignoreId: ign, allowPast: F.date === t });
    const msg = $('#aSlotsMsg');
    if (!DC.isOpenDay(F.date)) { msg.innerHTML = '<div class="alert alert-warning py-2">The clinic is closed on this day. Please pick another date.</div>'; $('#aSlots').innerHTML = ''; return; }
    if (F.date < t) { msg.innerHTML = '<div class="alert alert-warning py-2">This date has passed. Please pick today or a future date.</div>'; $('#aSlots').innerHTML = ''; return; }
    const appts = db.appts();
    let html = '', lunchShown = false;
    for (const s of slots) {
      if (!lunchShown && DC.toMin(s.time) >= DC.toMin(DC.CLINIC.lunchFrom)) { html += '<div class="lunch-bar my-1" style="grid-column:1/-1"><i class="bi bi-cup-hot"></i>2 – 4 PM lunch break</div>'; lunchShown = true; }
      const who = s.state === 'booked' ? appts.find((a) => a.date === F.date && a.time === s.time && a.doctorId === F.doctorId && a.id !== ign && DC.ACTIVE.includes(a.status)) : null;
      const label = s.state === 'booked' ? `<small>${esc(who ? patientOf(who).name.split(' ')[0] : 'Booked')}</small>` : s.past ? '<small>earlier</small>' : '';
      html += `<button type="button" class="slot ${s.state} ${s.past && s.state === 'free' ? 'past-ok' : ''} ${F.time === s.time ? 'selected' : ''}" data-ftime="${s.time}" ${s.state !== 'free' ? 'disabled' : ''} title="${who ? 'Booked: ' + esc(patientOf(who).name) : ''}">${fmt.t12(s.time)}${label}</button>`;
    }
    $('#aSlots').innerHTML = html;
    const anyFree = slots.some((s) => s.state === 'free' && !s.past);
    if (!anyFree) {
      const nx = DC.nextFree(F.date, F.doctorId, null, 4, { ignoreId: ign });
      msg.innerHTML = `<div class="next-free mb-2"><b><i class="bi bi-info-circle me-1"></i>${esc(db.doctor(F.doctorId).short)} has no free time on ${fmt.rel(F.date)}.</b><div class="small">Next free times:</div>${nx.map((n) => `<button type="button" class="btn btn-sm btn-outline-primary" data-fjump="${n.date}|${n.time}">${fmt.rel(n.date)} · ${fmt.t12(n.time)}</button>`).join('')}</div>`;
    } else msg.innerHTML = F.time ? '' : '<div class="small text-secondary mb-2"><i class="bi bi-hand-index me-1"></i>Tap a white time to choose it.</div>';
  }
  $('#aSlots').addEventListener('click', (e) => { const b = e.target.closest('[data-ftime]'); if (!b || b.disabled) return; F.time = b.dataset.ftime; renderFormSlots(); });
  $('#aSlotsMsg').addEventListener('click', (e) => { const b = e.target.closest('[data-fjump]'); if (!b) return; [F.date, F.time] = b.dataset.fjump.split('|'); $('#aDate').value = F.date; renderFormSlots(); });
  $('#aDoctor').addEventListener('change', (e) => {
    F.doctorId = e.target.value;
    if (F.time && DC.isTaken(F.date, F.time, F.doctorId, F.edit && F.edit.id)) { DC.toast(`${db.doctor(F.doctorId).short} is busy at ${fmt.t12(F.time)}. Please pick another time.`, 'warning'); F.time = null; }
    renderFormSlots();
  });
  $('#aDate').addEventListener('change', (e) => { if (!e.target.value) return; F.date = e.target.value; if (F.time && DC.isTaken(F.date, F.time, F.doctorId, F.edit && F.edit.id)) F.time = null; renderFormSlots(); });
  ['#aPhone', '#aAge'].forEach((s) => $(s).addEventListener('input', (e) => { e.target.value = e.target.value.replace(/\D/g, ''); e.target.classList.remove('is-invalid'); }));
  $('#aName').addEventListener('input', (e) => e.target.classList.remove('is-invalid'));
  $('#aPhone').addEventListener('input', (e) => {
    const hit = $('#lookupHit');
    if (e.target.value.length !== 10 || F.edit) { hit.classList.add('d-none'); return; }
    const p = db.patients().find((x) => x.phone === e.target.value);
    if (p) {
      fillPatient(p);
      const visits = db.appts().filter((a) => a.patientId === p.id && a.status === 'done').length;
      hit.innerHTML = `<div class="lookup-hit"><i class="bi bi-person-check-fill me-1"></i><b>Old patient found:</b> ${esc(p.name)} · ${visits} past visit${visits === 1 ? '' : 's'}. Details filled in.</div>`;
      hit.classList.remove('d-none');
    } else hit.classList.add('d-none');
  });

  $('#apptSave').addEventListener('click', () => {
    let ok = true;
    const bad = (sel, cond) => { const el = $(sel); el.classList.toggle('is-invalid', !cond); if (!cond && ok) { el.focus(); ok = false; } };
    bad('#aPhone', DC.validPhone($('#aPhone').value));
    bad('#aName', $('#aName').value.trim().length >= 2);
    bad('#aEmail', DC.validEmail($('#aEmail').value));
    if (!ok) return DC.toast('Please fill the highlighted boxes.', 'error');
    if (!F.time) return DC.toast('Please tap a time for the appointment.', 'warning');
    const patient = {
      name: $('#aName').value.trim(), phone: $('#aPhone').value, age: $('#aAge').value, email: $('#aEmail').value.trim(),
      gender: ($$('[name=aGender]').find((r) => r.checked) || {}).value || '', history: $$('#aHistory input:checked').map((c) => c.value)
    };
    try {
      let a;
      if (F.edit) {
        const pt = DC.upsertPatient(patient);
        a = DC.updateAppt(F.edit.id, { patientId: pt.id, date: F.date, time: F.time, doctorId: F.doctorId, treatment: $('#aTreatment').value, notes: $('#aNotes').value.trim() }, BY);
        DC.toast(`Moved to ${fmt.rel(a.date)} at ${fmt.t12(a.time)}.`, 'success', 'Appointment changed');
      } else {
        a = DC.createAppt({ date: F.date, time: F.time, doctorId: F.doctorId, treatment: $('#aTreatment').value, notes: $('#aNotes').value.trim(), source: 'reception', by: BY, patient });
        DC.toast(`${patient.name} · ${fmt.rel(a.date)} at ${fmt.t12(a.time)} with ${db.doctor(a.doctorId).short}. Booking ID ${a.ref}.`, 'success', 'Appointment booked');
      }
      modal('#apptModal').hide();
      render(); renderBell();
    } catch (err) { DC.toast(err.message, 'error'); F.time = null; renderFormSlots(); }
  });

  /* ================= Visit report ================= */
  const R = { apptId: null, teeth: new Set(), paid: false };
  const UP = [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28], LOW = [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38];
  const drawTeeth = () => {
    $('#teethUp').innerHTML = UP.map((n) => `<button type="button" class="${R.teeth.has(n) ? 'on' : ''}" data-tooth="${n}">${n}</button>`).join('');
    $('#teethLow').innerHTML = LOW.map((n) => `<button type="button" class="${R.teeth.has(n) ? 'on' : ''}" data-tooth="${n}">${n}</button>`).join('');
  };
  $('.teeth-wrap').addEventListener('click', (e) => { const b = e.target.closest('[data-tooth]'); if (!b) return; const n = +b.dataset.tooth; R.teeth.has(n) ? R.teeth.delete(n) : R.teeth.add(n); b.classList.toggle('on'); });
  const medRow = (m = {}) => `<div class="med-row"><input class="form-control form-control-sm" placeholder="Medicine name" value="${esc(m.name || '')}"><input class="form-control form-control-sm" placeholder="How to take (1-0-1)" value="${esc(m.dose || '')}"><input class="form-control form-control-sm" placeholder="Days" value="${esc(m.days || '')}"><button type="button" class="btn btn-sm btn-light border" data-delmed aria-label="Remove"><i class="bi bi-trash"></i></button></div>`;
  $('#addMed').addEventListener('click', () => $('#medRows').insertAdjacentHTML('beforeend', medRow()));
  $('#medRows').addEventListener('click', (e) => { const b = e.target.closest('[data-delmed]'); if (b) b.parentElement.remove(); });
  $('#medQuick').addEventListener('click', (e) => { const b = e.target.closest('[data-m]'); if (!b) return; const [name, dose, days] = b.dataset.m.split('|'); $('#medRows').insertAdjacentHTML('beforeend', medRow({ name, dose, days })); });
  $$('.quick-chips[data-for]').forEach((box) => box.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return; const inp = $('#' + box.dataset.for);
    inp.value = box.dataset.append && inp.value.trim() ? `${inp.value.trim()} ${b.textContent}` : b.textContent; inp.classList.remove('is-invalid');
  }));
  $('#rPaid').addEventListener('click', (e) => { const b = e.target.closest('[data-p]'); if (!b) return; R.paid = b.dataset.p === '1'; $$('#rPaid button').forEach((x) => x.classList.toggle('active', x === b)); });
  $('#nextQuick').addEventListener('click', (e) => { const b = e.target.closest('[data-d]'); if (b) $('#rNext').value = DC.addDays(DC.today(), +b.dataset.d); });

  function openReport(apptId) {
    const a = db.appt(apptId), p = patientOf(a), tr = db.treatment(a.treatment), v = db.visitFor(apptId);
    R.apptId = apptId; R.teeth = new Set(v ? v.teeth : []); R.paid = v ? !!v.paid : false;
    $('#repForm').reset(); $$('#repForm .is-invalid').forEach((x) => x.classList.remove('is-invalid'));
    $('#repTitle').textContent = `Visit report — ${p.name}`;
    $('#repSub').textContent = `${fmt.date(a.date)} · ${fmt.t12(a.time)} · ${p.age ? p.age + ' yrs · ' : ''}${p.gender || ''}${p.history && p.history.length ? ' · ⚠ ' + p.history.join(', ') : ''}`;
    $('#rComplaint').value = v ? v.complaint : a.notes || '';
    $('#rDiagnosis').value = v ? v.diagnosis : '';
    $('#rTreatmentDone').value = v ? v.treatmentDone : tr.name;
    $('#rAdvice').value = v ? v.advice : '';
    $('#rFee').value = v ? v.fee : tr.fee;
    $('#rNext').value = v ? v.nextVisit || '' : '';
    $('#rBookNext').checked = !v;
    $('#medRows').innerHTML = (v && v.medicines.length ? v.medicines : []).map(medRow).join('');
    $$('#rPaid button').forEach((x) => x.classList.toggle('active', (x.dataset.p === '1') === R.paid));
    drawTeeth();
    modal('#reportModal').show();
  }
  $('#rFee').addEventListener('input', (e) => { e.target.value = e.target.value.replace(/\D/g, ''); });
  $('#repSave').addEventListener('click', () => {
    let ok = true;
    ['#rComplaint', '#rDiagnosis', '#rTreatmentDone'].forEach((s) => { const el = $(s), good = el.value.trim().length > 1; el.classList.toggle('is-invalid', !good); if (!good && ok) { el.focus(); ok = false; } });
    if (!ok) return DC.toast('Please fill the highlighted boxes.', 'error');
    const a = db.appt(R.apptId);
    const medicines = $$('#medRows .med-row').map((r) => { const [n, d, days] = $$('input', r).map((i) => i.value.trim()); return { name: n, dose: d, days }; }).filter((m) => m.name);
    DC.saveVisit({ apptId: a.id, patientId: a.patientId, doctorId: a.doctorId, date: a.date, complaint: $('#rComplaint').value.trim(), diagnosis: $('#rDiagnosis').value.trim(), teeth: [...R.teeth].sort(), treatmentDone: $('#rTreatmentDone').value.trim(), medicines, advice: $('#rAdvice').value.trim(), fee: +$('#rFee').value || 0, paid: R.paid, nextVisit: $('#rNext').value });
    if (a.status !== 'done') DC.updateAppt(a.id, { status: 'done' }, BY);
    DC.toast(`Report saved for ${patientOf(a).name}.`, 'success', 'Visit completed');
    const follow = $('#rNext').value && $('#rBookNext').checked;
    const m = $('#reportModal');
    m.addEventListener('hidden.bs.modal', () => { if (follow) openApptForm({ date: $('#rNext').value < DC.today() ? DC.today() : $('#rNext').value, doctorId: a.doctorId, patient: patientOf(a), treatment: a.treatment }); }, { once: true });
    modal('#reportModal').hide();
    render();
  });

  /* ================= Printable report ================= */
  function openPrint(apptId) {
    const a = db.appt(apptId), v = db.visitFor(apptId); if (!v) return DC.toast('No report written for this visit yet.', 'info');
    const p = patientOf(a), d = db.doctor(a.doctorId), C = DC.CLINIC;
    $('#printBody').innerHTML = `<div class="rx">
      <div class="rx-head"><div class="d-flex gap-3 align-items-center"><span class="logo-mark" style="width:52px;height:52px"><svg viewBox="0 0 64 64" fill="currentColor"><path d="M20 6C12 6 6 12 6 21c0 6 2 10 4 15 2 6 2 22 8 22 5 0 4-14 9-14h10c5 0 4 14 9 14 6 0 6-16 8-22 2-5 4-9 4-15 0-9-6-15-14-15-5 0-8 3-12 3s-7-3-12-3z"/></svg></span>
        <div><h4 class="mb-0">${esc(C.name)}</h4><small class="text-secondary">${esc(C.address)}<br>${esc(C.phone)} · ${esc(C.email)}</small></div></div>
        <div class="text-end small"><b>${esc(d.name)}</b><br>${esc(d.title)}</div></div>
      <div class="row g-2 small mb-2">
        <div class="col-6"><span class="text-secondary">Patient:</span> <b>${esc(p.name)}</b></div><div class="col-6 text-end"><span class="text-secondary">Date:</span> <b>${fmt.date(a.date)}</b></div>
        <div class="col-6"><span class="text-secondary">Age / Gender:</span> ${p.age || '—'} / ${esc(p.gender || '—')}</div><div class="col-6 text-end"><span class="text-secondary">Booking ID:</span> ${a.ref}</div>
        <div class="col-6"><span class="text-secondary">Mobile:</span> ${fmt.phone(p.phone)}</div>${p.history && p.history.length ? `<div class="col-6 text-end"><span class="text-secondary">Medical history:</span> <b class="text-danger">${esc(p.history.join(', '))}</b></div>` : ''}
      </div>
      <h6>Problem</h6><p class="mb-0">${esc(v.complaint)}</p>
      <h6>Diagnosis</h6><p class="mb-0">${esc(v.diagnosis)}${v.teeth && v.teeth.length ? ` <span class="text-secondary">(Tooth ${v.teeth.join(', ')})</span>` : ''}</p>
      <h6>Treatment done</h6><p class="mb-0">${esc(v.treatmentDone)}</p>
      ${v.medicines && v.medicines.length ? `<h6>℞ Medicines</h6><table><thead><tr><th>#</th><th>Medicine</th><th>How to take</th><th>Days</th></tr></thead><tbody>${v.medicines.map((m, i) => `<tr><td>${i + 1}</td><td>${esc(m.name)}</td><td>${esc(m.dose)}</td><td>${esc(m.days)}</td></tr>`).join('')}</tbody></table>` : ''}
      ${v.advice ? `<h6>Advice</h6><p class="mb-0">${esc(v.advice)}</p>` : ''}
      ${v.nextVisit ? `<h6>Next visit</h6><p class="mb-0"><b>${fmt.dateLong(v.nextVisit)}</b></p>` : ''}
      <div class="rx-sign"><div class="small"><span class="text-secondary">Fee:</span> <b>${fmt.money(v.fee)}</b> · ${v.paid ? '<span class="paid-yes">Paid</span>' : '<span class="paid-no">Payment pending</span>'}</div>
        <div class="text-center small"><div style="border-top:1px solid #94a3b8;width:180px;padding-top:4px">${esc(d.name)}</div></div></div>
    </div>`;
    const wa = `https://wa.me/91${p.phone}?text=${encodeURIComponent(`Hello ${p.name}, here is your visit summary from ${C.name} (${fmt.date(a.date)}):\nDiagnosis: ${v.diagnosis}\nTreatment: ${v.treatmentDone}${v.medicines.length ? '\nMedicines: ' + v.medicines.map((m) => `${m.name} (${m.dose}, ${m.days} days)`).join('; ') : ''}${v.nextVisit ? '\nNext visit: ' + fmt.date(v.nextVisit) : ''}`)}`;
    $('#printFoot').innerHTML = `${isDoc && a.doctorId === ME ? `<button class="btn btn-light border me-auto" data-edit-rep="${a.id}"><i class="bi bi-pencil me-1"></i>Edit</button>` : ''}
      ${!v.paid && !isDoc ? `<button class="btn btn-warning" data-act="paid" data-id="${a.id}" data-bs-dismiss="modal"><i class="bi bi-cash me-1"></i>Payment received</button>` : ''}
      <a class="btn btn-outline-success" href="${wa}" target="_blank" rel="noopener"><i class="bi bi-whatsapp me-1"></i>Send on WhatsApp</a>
      <button class="btn btn-glow" id="doPrint"><i class="bi bi-printer me-1"></i>Print / Save PDF</button>`;
    modal('#printModal').show();
  }
  $('#printFoot').addEventListener('click', (e) => {
    if (e.target.closest('#doPrint')) { document.body.classList.add('printing'); window.print(); }
    const ed = e.target.closest('[data-edit-rep]');
    if (ed) { const id = ed.dataset.editRep; $('#printModal').addEventListener('hidden.bs.modal', () => openReport(id), { once: true }); modal('#printModal').hide(); }
  });
  addEventListener('afterprint', () => document.body.classList.remove('printing'));

  /* ================= Bell: new online bookings ================= */
  const unseen = () => myAppts().filter((a) => a.source === 'online' && !a.seen && a.status !== 'cancelled').sort((a, b) => b.createdAt - a.createdAt);
  function renderBell() {
    const list = unseen(), c = $('#bellCount');
    c.textContent = list.length; c.classList.toggle('d-none', !list.length);
    $('#notifMenu').innerHTML = `<div class="head"><b>New online bookings</b>${list.length ? '<button class="btn btn-sm btn-link p-0" data-act="seenall">Mark all seen</button>' : ''}</div>` +
      (list.length ? list.map((a) => { const p = patientOf(a); return `<div class="notif-item" data-act="open" data-id="${a.id}"><span class="ic"><i class="bi bi-calendar-plus"></i></span><div><b>${esc(p.name)}</b> booked <b>${esc(db.treatment(a.treatment).name)}</b><br><small>${fmt.rel(a.date)} ${fmt.t12(a.time)} · ${esc(db.doctor(a.doctorId).short)} · ${ago(a.createdAt)}</small></div></div>`; }).join('')
        : '<div class="p-4 text-center text-secondary small"><i class="bi bi-check2-all fs-3 d-block mb-1"></i>No new bookings</div>');
  }
  let known = new Set(unseen().map((a) => a.id));
  function beep() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      [880, 1320].forEach((f, i) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = f; o.connect(g); g.connect(ctx.destination); g.gain.setValueAtTime(.12, ctx.currentTime + i * .18); g.gain.exponentialRampToValueAtTime(.001, ctx.currentTime + i * .18 + .3); o.start(ctx.currentTime + i * .18); o.stop(ctx.currentTime + i * .18 + .32); });
    } catch { /* sound not allowed */ }
  }
  addEventListener('storage', (e) => {
    if (e.key === DC.K.session && !DC.session()) return location.replace('login.html');
    if (![DC.K.appts, DC.K.visits, DC.K.patients].includes(e.key)) return;
    const now = unseen(), fresh = now.filter((a) => !known.has(a.id));
    known = new Set(now.map((a) => a.id));
    fresh.forEach((a) => DC.toast(`${patientOf(a).name} · ${fmt.rel(a.date)} at ${fmt.t12(a.time)} with ${db.doctor(a.doctorId).short}`, 'info', 'New online booking'));
    if (fresh.length) { beep(); const b = $('#bellBtn'); b.classList.remove('ring'); void b.offsetWidth; b.classList.add('ring'); }
    render(); renderBell();
  });

  /* ================= render loop ================= */
  function render() {
    if (state.view === 'today') renderToday();
    else { renderToday(); } // keeps the sidebar counter fresh
    if (state.view === 'calendar') renderCalendar();
    if (state.view === 'patients') renderPatients();
    if (state.view === 'reports') renderReports();
  }
  tick(); render(); renderBell();
  setInterval(() => { tick(); if (!document.querySelector('.modal.show')) render(); }, 60000);
})();
