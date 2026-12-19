/* Patient website: treatments, booking wizard, my-booking lookup */
'use strict';

document.addEventListener('DOMContentLoaded', async () => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const { esc, fmt } = DC;
  await DC.seed();

  AOS.init({ duration: 700, once: true, offset: 60, easing: 'ease-out-cubic' });
  $('#year').textContent = new Date().getFullYear();
  $('#cAddress').textContent = DC.CLINIC.address;

  /* ---------- Navbar shadow + live open/closed badge ---------- */
  const nav = $('#siteNav');
  addEventListener('scroll', () => nav.classList.toggle('scrolled', scrollY > 20), { passive: true });
  $$('#navMenu a').forEach((a) => a.addEventListener('click', () => bootstrap.Collapse.getInstance($('#navMenu'))?.hide()));
  function refreshClock() {
    const st = DC.clinicState(), el = $('#openState');
    el.className = 'status-dot ' + st.state; el.textContent = st.text;
    const n = DC.nextFree(DC.today(), 'any', null, 1)[0];
    $('#heroNext').textContent = n ? `${fmt.rel(n.date)}, ${fmt.t12(n.time)}` : 'Call us';
  }
  refreshClock(); setInterval(refreshClock, 60000);

  /* ---------- Count-up numbers ---------- */
  const io = new IntersectionObserver((entries) => entries.forEach((e) => {
    if (!e.isIntersecting) return; io.unobserve(e.target);
    const el = e.target, end = +el.dataset.count, dec = +(el.dataset.dec || 0), t0 = performance.now();
    const step = (t) => { const p = Math.min(1, (t - t0) / 1400), v = end * (1 - Math.pow(1 - p, 3)); el.textContent = dec ? v.toFixed(dec) : Math.round(v).toLocaleString('en-IN'); if (p < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }), { threshold: .5 });
  $$('[data-count]').forEach((el) => io.observe(el));

  /* ---------- Treatments & doctors sections ---------- */
  $('#svcGrid').innerHTML = DC.TREATMENTS.map((t, i) => `
    <div class="col-sm-6 col-lg-4 col-xl-3" data-aos="fade-up" data-aos-delay="${(i % 4) * 80}">
      <div class="svc-card"><div class="ic"><i class="bi ${t.icon}"></i></div><h5>${esc(t.name)}</h5><p>${esc(t.blurb)}</p>
      <div class="d-flex justify-content-between align-items-center"><span class="price">From ${fmt.money(t.fee)}</span>
      <a href="#book" class="book-link" data-book="${t.id}">Book this <i class="bi bi-arrow-right"></i></a></div></div>
    </div>`).join('');
  $('#docGrid').innerHTML = DC.db.doctors().map((d, i) => `
    <div class="col-md-4" data-aos="fade-up" data-aos-delay="${i * 120}">
      <div class="doc-card"><div class="doc-photo" style="background:linear-gradient(135deg, ${d.color}, ${d.color}cc)"><div class="big">${esc(d.initials)}</div></div>
      <div class="p-4"><h5 class="mb-1">${esc(d.name)}</h5><p class="text-brand fw-semibold small mb-2">${esc(d.title)}</p>
      <p class="text-secondary small mb-3"><i class="bi bi-award me-1"></i>${d.exp} years · ${esc(d.focus)}</p>
      <a href="#book" class="btn btn-outline-primary w-100" data-book-doc="${d.id}"><i class="bi bi-calendar-plus me-1"></i>Book with ${esc(d.short)}</a></div></div>
    </div>`).join('');

  /* ================= Booking wizard ================= */
  const B = { step: 1, treatment: null, doctor: null, date: null, time: null };
  const panes = $$('.wiz-pane'), steps = $$('.wiz-step');

  function renderTreatments() {
    $('#pickTreatment').innerHTML = DC.TREATMENTS.map((t) => `
      <div class="col-sm-6"><button type="button" class="pick ${B.treatment === t.id ? 'selected' : ''}" data-t="${t.id}">
        <span class="ic"><i class="bi ${t.icon}"></i></span><span><b>${esc(t.name)}</b><small>From ${fmt.money(t.fee)}</small></span></button></div>`).join('');
  }
  function renderDoctors() {
    const docs = DC.db.doctors();
    $('#pickDoctor').innerHTML = `
      <div class="col-12"><button type="button" class="pick ${B.doctor === 'any' ? 'selected' : ''}" data-d="any">
        <span class="ic"><i class="bi bi-people-fill"></i></span><span><b>Any available doctor</b><small>Fastest — shows the most free times</small></span></button></div>` +
      docs.map((d) => {
        const n = DC.nextFree(DC.today(), d.id, null, 1)[0];
        return `<div class="col-sm-6 col-xl-4"><button type="button" class="pick ${B.doctor === d.id ? 'selected' : ''}" data-d="${d.id}">
          <span class="avatar" style="background:${d.color}">${esc(d.initials)}</span>
          <span><b>${esc(d.name)}</b><small class="d-block">${esc(d.focus)}</small>
          <small class="text-brand fw-semibold">${n ? 'Next free: ' + fmt.rel(n.date) + ', ' + fmt.t12(n.time) : 'Fully booked'}</small></span></button></div>`;
      }).join('');
  }

  function freeCount(date) { return DC.slotsFor(date, B.doctor).filter((s) => s.state === 'free').length; }
  function renderDates() {
    const t = DC.today(); let html = '';
    for (let i = 0; i < DC.CLINIC.bookAheadDays; i++) {
      const d = DC.addDays(t, i), open = DC.isOpenDay(d), free = open ? freeCount(d) : 0;
      const label = !open ? 'Closed' : free ? `${free} free` : 'Full';
      html += `<button type="button" class="date-chip ${B.date === d ? 'selected' : ''} ${!open ? 'closed' : !free ? 'full' : ''}" data-date="${d}" ${!open ? 'disabled' : ''}>
        <small>${i === 0 ? 'Today' : i === 1 ? 'Tmrw' : fmt.dow(d)}</small><b>${DC.parse(d).getDate()}</b><small>${DC.parse(d).toLocaleDateString('en-IN', { month: 'short' })}</small><em>${label}</em></button>`;
    }
    $('#dateStrip').innerHTML = html;
  }
  function renderSlots() {
    const area = $('#slotArea');
    if (!B.date) { area.innerHTML = '<p class="text-secondary mt-3">Choose a date above to see the times.</p>'; return; }
    const slots = DC.slotsFor(B.date, B.doctor);
    const lunch = DC.toMin(DC.CLINIC.lunchFrom);
    const btn = (s, i) => {
      const dis = s.state !== 'free';
      return `<button type="button" class="slot ${s.state} ${B.time === s.time ? 'selected' : ''}" data-time="${s.time}" ${dis ? 'disabled' : ''} style="animation-delay:${i * 18}ms" aria-label="${fmt.t12(s.time)} ${s.state}">${fmt.t12(s.time)}${s.state === 'booked' ? '<small>Booked</small>' : s.state === 'past' ? '<small>Over</small>' : ''}</button>`;
    };
    const morning = slots.filter((s) => DC.toMin(s.time) < lunch), evening = slots.filter((s) => DC.toMin(s.time) >= lunch);
    const anyFree = slots.some((s) => s.state === 'free');
    let html = '';
    if (!anyFree) {
      const nx = DC.nextFree(B.date, B.doctor, null, 4);
      html += `<div class="next-free mt-2"><b><i class="bi bi-info-circle me-1"></i>No free time on ${fmt.rel(B.date)}.</b>
        <div class="small text-secondary mb-1">Here are the next free times — tap one to choose it:</div>
        ${nx.map((n) => `<button type="button" class="btn btn-sm btn-outline-primary" data-jump="${n.date}|${n.time}">${fmt.rel(n.date)} · ${fmt.t12(n.time)}</button>`).join('') || 'Please call us to book.'}</div>`;
    }
    html += `<div class="slot-group"><h6><i class="bi bi-sunrise"></i>Morning · 10 AM – 2 PM</h6><div class="slots">${morning.map(btn).join('')}</div></div>
      <div class="lunch-bar"><i class="bi bi-cup-hot"></i>2:00 PM – 4:00 PM · Lunch break — clinic closed</div>
      <div class="slot-group"><h6><i class="bi bi-moon-stars"></i>Evening · 4 PM – 10 PM</h6><div class="slots">${evening.map((s, i) => btn(s, i + morning.length)).join('')}</div></div>`;
    area.innerHTML = html;
  }

  function renderSummary() {
    const set = (id, val) => { const el = $(id); el.textContent = val || 'Not chosen yet'; el.classList.toggle('empty', !val); };
    const t = B.treatment && DC.db.treatment(B.treatment);
    set('#sTreat', t && t.name);
    set('#sDoc', B.doctor === 'any' ? 'Any available doctor' : B.doctor && DC.db.doctor(B.doctor).name);
    set('#sWhen', B.date && B.time ? `${fmt.rel(B.date)}, ${fmt.t12(B.time)}` : B.date ? `${fmt.rel(B.date)} — pick a time` : '');
    $('#sFee').textContent = t ? fmt.money(t.fee) : '—'; $('#sFee').classList.toggle('empty', !t);
  }

  function goto(n, back = false) {
    B.step = n;
    panes.forEach((p) => { p.classList.toggle('active', +p.dataset.pane === n); p.classList.toggle('back', back); });
    steps.forEach((s) => { const k = +s.dataset.step; s.classList.toggle('active', k === n); s.classList.toggle('done', k < n || n === 5); });
    $('#btnBack').style.visibility = n === 1 ? 'hidden' : 'visible';
    $('#wizFoot').classList.toggle('d-none', n === 5);
    $('#summaryCol').classList.toggle('d-none', n === 5);
    $('#stepHint').textContent = `Step ${n} of 4`;
    $('#btnNext').innerHTML = n === 4 ? '<i class="bi bi-check2-circle me-1"></i>Confirm booking' : 'Next <i class="bi bi-arrow-right ms-1"></i>';
    if (n === 1) renderTreatments();
    if (n === 2) renderDoctors();
    if (n === 3) {
      if (!B.date || !DC.isOpenDay(B.date) || !freeCount(B.date)) {
        const first = DC.nextFree(DC.today(), B.doctor, null, 1)[0];
        B.date = first ? first.date : DC.today();
        if (B.time && DC.slotsFor(B.date, B.doctor).find((s) => s.time === B.time)?.state !== 'free') B.time = null;
      }
      renderDates(); renderSlots();
      setTimeout(() => $('.date-chip.selected')?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' }), 50);
    }
    if (n === 4) setTimeout(() => $('#fName').focus({ preventScroll: true }), 300);
    renderSummary();
  }

  function scrollToWizard() { $('#book').scrollIntoView({ behavior: 'smooth' }); }

  // Clicks inside the wizard
  $('#book').addEventListener('click', (e) => {
    const t = e.target.closest('[data-t]'), d = e.target.closest('[data-d]'), dt = e.target.closest('[data-date]'), sl = e.target.closest('[data-time]'), j = e.target.closest('[data-jump]');
    if (t) { B.treatment = t.dataset.t; renderTreatments(); renderSummary(); setTimeout(() => goto(2), 220); }
    else if (d) { if (B.doctor !== d.dataset.d) B.time = null; B.doctor = d.dataset.d; renderDoctors(); renderSummary(); setTimeout(() => goto(3), 220); }
    else if (dt) { B.date = dt.dataset.date; B.time = null; renderDates(); renderSlots(); renderSummary(); }
    else if (sl && !sl.disabled) { B.time = sl.dataset.time; $$('.slot.selected').forEach((x) => x.classList.remove('selected')); sl.classList.add('selected'); renderSummary(); }
    else if (j) { const [date, time] = j.dataset.jump.split('|'); B.date = date; B.time = time; renderDates(); renderSlots(); renderSummary(); $('.date-chip.selected')?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' }); }
  });
  steps.forEach((s) => s.addEventListener('click', () => { const k = +s.dataset.step; if (k < B.step && B.step !== 5) goto(k, true); }));
  $('#btnBack').addEventListener('click', () => goto(Math.max(1, B.step - 1), true));
  $('#btnNext').addEventListener('click', () => {
    if (B.step === 1 && !B.treatment) return DC.toast('Please tap a treatment to continue.', 'warning');
    if (B.step === 2 && !B.doctor) return DC.toast('Please choose a doctor (or "Any available doctor").', 'warning');
    if (B.step === 3 && !B.time) return DC.toast('Please tap a free time to continue.', 'warning');
    if (B.step === 4) return submit();
    goto(B.step + 1);
  });

  // "Book this" links from treatments and doctors sections
  document.addEventListener('click', (e) => {
    const bt = e.target.closest('[data-book]'), bd = e.target.closest('[data-book-doc]');
    if (bt) { e.preventDefault(); B.treatment = bt.dataset.book; goto(B.doctor ? 3 : 2); scrollToWizard(); }
    if (bd) { e.preventDefault(); B.doctor = bd.dataset.bookDoc; B.time = null; goto(B.treatment ? 3 : 1); scrollToWizard(); }
  });

  /* ---------- Details form ---------- */
  const fPhone = $('#fPhone'), fAge = $('#fAge');
  [fPhone, fAge, $('#mbPhone')].forEach((el) => el.addEventListener('input', () => { el.value = el.value.replace(/\D/g, ''); }));
  // returning patient: auto-fill from phone number
  fPhone.addEventListener('input', () => {
    if (fPhone.value.length !== 10) return;
    const p = DC.db.patients().find((x) => x.phone === fPhone.value);
    if (p && !$('#fName').value) { $('#fName').value = p.name; $('#fAge').value = p.age || ''; $('#fGender').value = p.gender || ''; $('#fEmail').value = p.email || ''; DC.toast(`Welcome back, ${p.name.split(' ')[0]}! We filled in your details.`, 'info'); }
  });

  function validate() {
    let ok = true;
    const mark = (el, good) => { el.classList.toggle('is-invalid', !good); if (!good && ok) { el.focus(); ok = false; } };
    mark($('#fName'), $('#fName').value.trim().length >= 2);
    mark(fPhone, DC.validPhone(fPhone.value));
    mark(fAge, !fAge.value || (+fAge.value >= 1 && +fAge.value <= 110));
    mark($('#fEmail'), DC.validEmail($('#fEmail').value));
    return ok;
  }
  $$('#detailsForm input').forEach((el) => el.addEventListener('input', () => el.classList.remove('is-invalid')));

  function submit() {
    if (!validate()) return DC.toast('Please check the highlighted fields.', 'error');
    try {
      const a = DC.createAppt({
        date: B.date, time: B.time, doctorId: B.doctor, treatment: B.treatment, source: 'online', notes: $('#fNotes').value.trim(),
        patient: { name: $('#fName').value.trim(), phone: fPhone.value, age: fAge.value, gender: $('#fGender').value, email: $('#fEmail').value.trim() }
      });
      showSuccess(a);
    } catch (err) {
      DC.toast(err.message, 'error', 'Time not available');
      B.time = null; goto(3, true);
    }
  }

  function showSuccess(a) {
    const doc = DC.db.doctor(a.doctorId), tr = DC.db.treatment(a.treatment), p = DC.db.patient(a.patientId);
    $('#successBox').innerHTML = `
      <svg class="check-anim" viewBox="0 0 110 110"><circle cx="55" cy="55" r="50"/><path d="M33 57 l15 15 l30 -32"/></svg>
      <h3 class="fw-bold">Your appointment is booked!</h3>
      <p class="text-secondary">Thank you, ${esc(p.name.split(' ')[0])}. Please show this Booking ID at the reception.</p>
      <div class="ticket">
        <div class="d-flex justify-content-between align-items-start"><div><small class="text-secondary">Booking ID</small><div class="ref">${a.ref}</div></div>
        <span class="badge rounded-pill text-bg-success px-3 py-2">Confirmed</span></div><hr>
        <div class="row g-3 small">
          <div class="col-6"><span class="text-secondary d-block">Date</span><b>${fmt.dateLong(a.date)}</b></div>
          <div class="col-6"><span class="text-secondary d-block">Time</span><b>${fmt.t12(a.time)}</b></div>
          <div class="col-6"><span class="text-secondary d-block">Doctor</span><b>${esc(doc.name)}</b></div>
          <div class="col-6"><span class="text-secondary d-block">Treatment</span><b>${esc(tr.name)}</b></div>
        </div>
      </div>
      <div class="d-flex flex-wrap gap-2 justify-content-center">
        <button class="btn btn-outline-primary btn-lg" id="addCal"><i class="bi bi-calendar-plus me-1"></i>Add to my calendar</button>
        <button class="btn btn-glow btn-lg" id="bookAgain"><i class="bi bi-plus-lg me-1"></i>Book another</button>
      </div>
      <p class="small text-secondary mt-3 mb-0"><i class="bi bi-info-circle me-1"></i>Need to change it? Use <b>My booking</b> at the top or call ${DC.CLINIC.phone}.</p>`;
    goto(5);
    confetti();
    $('#addCal').onclick = () => DC.icsFor(a);
    $('#bookAgain').onclick = () => { Object.assign(B, { treatment: null, doctor: null, date: null, time: null }); $('#detailsForm').reset(); goto(1, true); };
    $('#book').scrollIntoView({ behavior: 'smooth' });
  }

  function confetti() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const colors = ['#14b8a6', '#f59e0b', '#6366f1', '#ec4899', '#22c55e'];
    for (let i = 0; i < 90; i++) {
      const c = document.createElement('i'); c.className = 'confetti';
      c.style.cssText = `left:${Math.random() * 100}vw;background:${colors[i % 5]};animation-duration:${1.8 + Math.random() * 1.8}s;animation-delay:${Math.random() * .4}s;border-radius:${Math.random() < .5 ? '50%' : '2px'}`;
      document.body.appendChild(c); setTimeout(() => c.remove(), 4200);
    }
  }

  /* ---------- Live update: if someone else books, refresh the times ---------- */
  addEventListener('storage', (e) => {
    if (e.key !== DC.K.appts) return;
    if (B.step === 3) {
      if (B.time && DC.slotsFor(B.date, B.doctor).find((s) => s.time === B.time)?.state !== 'free') { B.time = null; DC.toast('The time you picked was just booked by someone else. Please choose another.', 'warning'); }
      renderDates(); renderSlots(); renderSummary();
    }
    if (B.step === 2) renderDoctors();
    refreshClock();
  });

  /* ---------- My booking ---------- */
  $('#findForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const ref = $('#mbRef').value.trim().toUpperCase(), phone = $('#mbPhone').value.trim(), out = $('#findResult');
    const a = DC.db.appts().find((x) => x.ref === ref);
    const p = a && DC.db.patient(a.patientId);
    if (!a || !p || p.phone !== phone) { out.innerHTML = '<div class="alert alert-warning mb-0"><i class="bi bi-exclamation-triangle me-1"></i>We could not find a booking with this ID and mobile number. Please check and try again.</div>'; return; }
    renderFound(a);
  });
  function renderFound(a) {
    const doc = DC.db.doctor(a.doctorId), tr = DC.db.treatment(a.treatment), st = DC.STATUS[a.status];
    const canCancel = a.status === 'booked' && !DC.isPast(a.date, a.time);
    $('#findResult').innerHTML = `<div class="ticket m-0">
      <div class="d-flex justify-content-between"><div class="ref">${a.ref}</div><span class="badge rounded-pill ${a.status === 'cancelled' ? 'text-bg-secondary' : 'text-bg-success'} align-self-start px-3 py-2">${st.label}</span></div>
      <div class="mt-2"><b>${fmt.dateLong(a.date)}</b> at <b>${fmt.t12(a.time)}</b><br>${esc(tr.name)} with ${esc(doc.name)}</div>
      ${canCancel ? '<button class="btn btn-outline-danger w-100 mt-3" id="cancelMine"><i class="bi bi-x-circle me-1"></i>Cancel this booking</button>' : ''}</div>`;
    const c = $('#cancelMine');
    if (c) c.onclick = async () => {
      if (!(await DC.ask('Cancel your appointment?', `${fmt.rel(a.date)} at ${fmt.t12(a.time)} will be released for other patients.`, 'Yes, cancel it', true))) return;
      DC.updateAppt(a.id, { status: 'cancelled' }, 'Patient (online)');
      DC.toast('Your booking has been cancelled.', 'success');
      renderFound(DC.db.appt(a.id));
    };
  }

  goto(1);
  // remove inline visibility flash for Back on first render
  $('#btnBack').style.visibility = 'hidden';
});
