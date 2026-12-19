/* =========================================================
   SmileCare Dental Studio — shared core
   Clinic settings, storage, slot engine, auth, formatting, UI helpers
   Everything is stored in this browser (localStorage).
   ========================================================= */
'use strict';

const DC = (() => {
  /* ---------------- Clinic settings (edit these) ---------------- */
  const CLINIC = {
    name: 'SmileCare Dental Studio',
    short: 'SmileCare',
    phone: '+91 98765 43210',
    whatsapp: '919876543210',
    email: 'hello@smilecare.example',
    address: '2nd Floor, Lotus Plaza, CG Road, Ahmedabad 380009',
    open: '10:00',        // first appointment
    close: '22:00',       // clinic closes (last slot ends here)
    lunchFrom: '14:00',   // lunch break — no appointments
    lunchTo: '16:00',
    slot: 30,             // minutes per appointment
    closedDays: [],       // 0 = Sunday … 6 = Saturday, e.g. [0] to close on Sundays
    bookAheadDays: 14     // how far ahead patients can book online
  };

  const TREATMENTS = [
    { id: 'checkup',   name: 'Check-up & Consultation', icon: 'bi-clipboard2-pulse', fee: 500,  blurb: 'Full mouth check, X-ray advice and a clear treatment plan.' },
    { id: 'cleaning',  name: 'Teeth Cleaning',          icon: 'bi-stars',            fee: 1500, blurb: 'Scaling & polishing to remove stains, tartar and bad breath.' },
    { id: 'filling',   name: 'Tooth Filling',           icon: 'bi-bandaid',          fee: 1200, blurb: 'Tooth-coloured fillings for cavities — done in one visit.' },
    { id: 'rct',       name: 'Root Canal (RCT)',        icon: 'bi-activity',         fee: 6000, blurb: 'Painless rotary root canal to save an infected tooth.' },
    { id: 'extraction',name: 'Tooth Extraction',        icon: 'bi-scissors',         fee: 1000, blurb: 'Gentle removal, including wisdom teeth, with aftercare.' },
    { id: 'braces',    name: 'Braces & Aligners',       icon: 'bi-grid-3x3-gap',     fee: 800,  blurb: 'Metal, ceramic or clear aligners to straighten teeth.' },
    { id: 'whitening', name: 'Teeth Whitening',         icon: 'bi-brightness-high',  fee: 8000, blurb: 'A brighter smile in a single 45-minute session.' },
    { id: 'implant',   name: 'Dental Implants',         icon: 'bi-nut',              fee: 1000, blurb: 'Permanent replacement for missing teeth (consultation).' },
    { id: 'kids',      name: 'Kids Dentistry',          icon: 'bi-emoji-smile',      fee: 600,  blurb: 'Friendly, fear-free care for children of all ages.' },
    { id: 'emergency', name: 'Toothache / Emergency',   icon: 'bi-lightning-charge', fee: 700,  blurb: 'Severe pain, swelling or a broken tooth? Come in today.' }
  ];

  const STATUS = {
    booked:    { label: 'Booked',        short: 'Booked',     icon: 'bi-calendar-check', cls: 'st-booked' },
    arrived:   { label: 'Waiting',       short: 'Waiting',    icon: 'bi-hourglass-split', cls: 'st-arrived' },
    in:        { label: 'With doctor',   short: 'With doctor',icon: 'bi-person-workspace', cls: 'st-in' },
    done:      { label: 'Completed',     short: 'Done',       icon: 'bi-check2-circle', cls: 'st-done' },
    cancelled: { label: 'Cancelled',     short: 'Cancelled',  icon: 'bi-x-circle', cls: 'st-cancelled' },
    noshow:    { label: "Didn't come",   short: 'No-show',    icon: 'bi-person-x', cls: 'st-noshow' }
  };
  const ACTIVE = ['booked', 'arrived', 'in', 'done']; // statuses that occupy a slot

  const HISTORY_OPTIONS = ['Diabetes', 'High BP', 'Heart problem', 'Asthma', 'Allergy to medicine', 'Pregnant', 'Smoker', 'Blood thinner'];

  /* ---------------- Storage ---------------- */
  const K = { doctors: 'sc_doctors', users: 'sc_users', patients: 'sc_patients', appts: 'sc_appts', visits: 'sc_visits', session: 'sc_session', seq: 'sc_seq', seed: 'sc_seed_v1' };
  // Browser storage, with an in-memory fallback when it is blocked (private mode, sandboxed frames)
  const LS = (() => {
    try { localStorage.setItem('sc_t', '1'); localStorage.removeItem('sc_t'); return localStorage; }
    catch { const m = {}; return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: (k) => { delete m[k]; } }; }
  })();
  const store = {
    get(key, fallback) { try { const v = LS.getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; } },
    set(key, value) { try { LS.setItem(key, JSON.stringify(value)); } catch { /* storage full or blocked */ } },
    del(key) { try { LS.removeItem(key); } catch { /* ignore */ } }
  };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  /* ---------------- Date & time helpers ---------------- */
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };
  const today = () => ymd();
  const toMin = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  const fromMin = (m) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
  const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };

  const fmt = {
    t12(t) { let [h, m] = t.split(':').map(Number); const ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12; return `${h}:${pad(m)} ${ap}`; },
    date(s) { return parse(s).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }); },
    dateLong(s) { return parse(s).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); },
    dm(s) { return parse(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }); },
    dow(s) { return parse(s).toLocaleDateString('en-IN', { weekday: 'short' }); },
    rel(s) { const t = today(); if (s === t) return 'Today'; if (s === addDays(t, 1)) return 'Tomorrow'; if (s === addDays(t, -1)) return 'Yesterday'; return fmt.date(s); },
    money(n) { return '₹' + new Intl.NumberFormat('en-IN').format(Math.round(+n || 0)); },
    phone(p) { return p && p.length === 10 ? `${p.slice(0, 5)} ${p.slice(5)}` : (p || ''); }
  };

  /* ---------------- Data access ---------------- */
  const db = {
    doctors: () => store.get(K.doctors, []),
    doctor: (id) => db.doctors().find((d) => d.id === id),
    patients: () => store.get(K.patients, []),
    patient: (id) => db.patients().find((p) => p.id === id),
    appts: () => store.get(K.appts, []),
    appt: (id) => db.appts().find((a) => a.id === id),
    visits: () => store.get(K.visits, []),
    visitFor: (apptId) => db.visits().find((v) => v.apptId === apptId),
    treatment: (id) => TREATMENTS.find((t) => t.id === id) || { id, name: id || 'Consultation', icon: 'bi-clipboard2-pulse', fee: 0 }
  };

  function nextRef() { const n = store.get(K.seq, 1040) + 1; store.set(K.seq, n); return 'SC' + n; }

  function upsertPatient(data) {
    const list = db.patients();
    const phone = (data.phone || '').replace(/\D/g, '').slice(-10);
    let p = list.find((x) => x.phone === phone);
    if (p) {
      Object.keys(data).forEach((k) => { if (data[k] !== undefined && data[k] !== '' && k !== 'id') p[k] = data[k]; });
      p.phone = phone;
    } else {
      p = { id: uid(), name: '', email: '', age: '', gender: '', history: [], createdAt: Date.now(), ...data, phone };
      list.push(p);
    }
    store.set(K.patients, list);
    return p;
  }

  /** Create an appointment. Throws if that doctor is already busy at that time. */
  function createAppt(data) {
    const { date, time } = data;
    let doctorId = data.doctorId;
    if (!doctorId || doctorId === 'any') {
      const free = freeDoctorsAt(date, time);
      if (!free.length) throw new Error('Sorry, this time was just booked. Please choose another time.');
      doctorId = free[0].id;
    } else if (isTaken(date, time, doctorId)) {
      throw new Error('Sorry, this time was just booked by another patient. Please choose another time.');
    }
    const patient = upsertPatient(data.patient);
    const a = {
      id: uid(), ref: nextRef(), patientId: patient.id, doctorId, treatment: data.treatment || 'checkup',
      date, time, status: 'booked', source: data.source || 'reception', notes: data.notes || '',
      seen: data.source !== 'online', createdAt: Date.now(), log: [{ at: Date.now(), s: 'booked', by: data.by || 'Patient (online)' }]
    };
    const list = db.appts(); list.push(a); store.set(K.appts, list);
    return a;
  }

  function updateAppt(id, patch, by) {
    const list = db.appts(); const a = list.find((x) => x.id === id);
    if (!a) throw new Error('Appointment not found.');
    const moving = (patch.date && patch.date !== a.date) || (patch.time && patch.time !== a.time) || (patch.doctorId && patch.doctorId !== a.doctorId);
    if (moving) {
      const d = patch.date || a.date, t = patch.time || a.time, doc = patch.doctorId || a.doctorId;
      if (isTaken(d, t, doc, id)) throw new Error('That time is already booked for this doctor. Please pick another time.');
    }
    if (patch.status && patch.status !== a.status) { a.log = a.log || []; a.log.push({ at: Date.now(), s: patch.status, by: by || '' }); }
    Object.assign(a, patch);
    store.set(K.appts, list);
    return a;
  }

  function saveVisit(v) {
    const list = db.visits();
    const i = list.findIndex((x) => x.apptId === v.apptId);
    if (i >= 0) list[i] = { ...list[i], ...v, updatedAt: Date.now() };
    else list.push({ id: uid(), createdAt: Date.now(), ...v });
    store.set(K.visits, list);
    return list.find((x) => x.apptId === v.apptId);
  }

  /* ---------------- Slot engine ---------------- */
  function daySlots() {
    const out = [];
    const lf = toMin(CLINIC.lunchFrom), lt = toMin(CLINIC.lunchTo);
    for (let m = toMin(CLINIC.open); m + CLINIC.slot <= toMin(CLINIC.close); m += CLINIC.slot) {
      if (m < lt && m + CLINIC.slot > lf) continue; // overlaps lunch
      out.push(fromMin(m));
    }
    return out;
  }
  const isOpenDay = (date) => !CLINIC.closedDays.includes(parse(date).getDay());
  const isPast = (date, time) => date < today() || (date === today() && toMin(time) <= nowMin());
  const isLunch = (time) => toMin(time) >= toMin(CLINIC.lunchFrom) && toMin(time) < toMin(CLINIC.lunchTo);

  function isTaken(date, time, doctorId, ignoreId) {
    return db.appts().some((a) => a.id !== ignoreId && a.date === date && a.time === time && a.doctorId === doctorId && ACTIVE.includes(a.status));
  }
  function freeDoctorsAt(date, time, ignoreId) { return db.doctors().filter((d) => !isTaken(date, time, d.id, ignoreId)); }

  /** Every slot of a day with its state: free / booked / past */
  function slotsFor(date, doctorId, opts = {}) {
    if (!isOpenDay(date)) return [];
    return daySlots().map((time) => {
      const taken = doctorId && doctorId !== 'any' ? isTaken(date, time, doctorId, opts.ignoreId) : freeDoctorsAt(date, time, opts.ignoreId).length === 0;
      const past = isPast(date, time);
      return { time, state: taken ? 'booked' : past && !opts.allowPast ? 'past' : 'free', past };
    });
  }

  /** The next few free times starting from date/time (looks ahead up to 14 days). */
  function nextFree(date, doctorId, afterTime, n = 3, opts = {}) {
    const out = [];
    for (let i = 0; i < 15 && out.length < n; i++) {
      const d = addDays(date, i);
      for (const s of slotsFor(d, doctorId, opts)) {
        if (s.state !== 'free') continue;
        if (i === 0 && afterTime && toMin(s.time) <= toMin(afterTime)) continue;
        out.push({ date: d, time: s.time });
        if (out.length >= n) break;
      }
    }
    return out;
  }

  /** open / lunch / closed right now (for the website badge) */
  function clinicState() {
    const t = today(), m = nowMin();
    if (!isOpenDay(t)) return { state: 'closed', text: 'Closed today' };
    if (m < toMin(CLINIC.open)) return { state: 'closed', text: `Opens at ${fmt.t12(CLINIC.open)}` };
    if (m >= toMin(CLINIC.close)) return { state: 'closed', text: `Closed · opens ${fmt.t12(CLINIC.open)} tomorrow` };
    if (m >= toMin(CLINIC.lunchFrom) && m < toMin(CLINIC.lunchTo)) return { state: 'lunch', text: `Lunch break · back at ${fmt.t12(CLINIC.lunchTo)}` };
    return { state: 'open', text: `Open now · till ${fmt.t12(CLINIC.close)}` };
  }

  /* ---------------- Auth (front-end demo) ---------------- */
  async function hash(text) {
    if (window.crypto && crypto.subtle) {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
      return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
    }
    let h = 5381; for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) >>> 0; return 'x' + h.toString(16);
  }
  async function login(username, password, role) {
    const u = store.get(K.users, []).find((x) => x.username.toLowerCase() === username.trim().toLowerCase());
    if (!u || u.hash !== await hash(u.salt + password)) throw new Error('Wrong username or password. Please try again.');
    if (role && u.role !== role) throw new Error(`This account is for the ${u.role === 'doctor' ? 'Doctor' : 'Reception'} login. Please switch the tab above.`);
    const s = { userId: u.id, role: u.role, name: u.name, doctorId: u.doctorId || null, at: Date.now() };
    store.set(K.session, s);
    return s;
  }
  const session = () => {
    const s = store.get(K.session, null);
    if (s && Date.now() - s.at > 12 * 3600 * 1000) { store.del(K.session); return null; } // 12-hour shift
    return s;
  };
  const logout = () => store.del(K.session);

  /* ---------------- Demo data ---------------- */
  async function seed() {
    if (store.get(K.seed, false)) return;
    const doctors = [
      { id: 'd1', name: 'Dr. Ananya Mehta', short: 'Dr. Ananya', title: 'BDS, MDS — Orthodontist', exp: 12, color: '#0d9488', initials: 'AM', focus: 'Braces, aligners & smile design' },
      { id: 'd2', name: 'Dr. Rohan Shah',   short: 'Dr. Rohan',  title: 'BDS — Cosmetic & General Dentist', exp: 9, color: '#6366f1', initials: 'RS', focus: 'Whitening, fillings & implants' },
      { id: 'd3', name: 'Dr. Kavya Iyer',   short: 'Dr. Kavya',  title: 'MDS — Endodontist & Kids Dentist', exp: 7, color: '#ea580c', initials: 'KI', focus: 'Painless root canals & kids care' }
    ];
    const users = [
      { id: 'u0', username: 'reception', name: 'Priya (Reception)', role: 'reception', pass: 'Reception@123' },
      { id: 'u1', username: 'ananya', name: 'Dr. Ananya Mehta', role: 'doctor', doctorId: 'd1', pass: 'Doctor@123' },
      { id: 'u2', username: 'rohan',  name: 'Dr. Rohan Shah',   role: 'doctor', doctorId: 'd2', pass: 'Doctor@123' },
      { id: 'u3', username: 'kavya',  name: 'Dr. Kavya Iyer',   role: 'doctor', doctorId: 'd3', pass: 'Doctor@123' }
    ];
    for (const u of users) { u.salt = uid(); u.hash = await hash(u.salt + u.pass); delete u.pass; }

    const people = [
      ['Aayushi Patel', 'F', 28], ['Utkarsh Jain', 'M', 34], ['Radhika Tripathi', 'F', 41], ['Nikunj Acharya', 'M', 30],
      ['Fatima Raj', 'F', 25], ['Vishal Panchal', 'M', 52], ['Meera Desai', 'F', 9], ['Arjun Rao', 'M', 46],
      ['Sneha Kulkarni', 'F', 37], ['Kabir Malhotra', 'M', 22], ['Pooja Chaudhary', 'F', 31], ['Dev Trivedi', 'M', 63],
      ['Ishita Bose', 'F', 19], ['Harsh Vora', 'M', 27], ['Zoya Khan', 'F', 44], ['Manish Gupta', 'M', 58]
    ];
    const patients = people.map(([name, g, age], i) => ({
      id: 'p' + i, name, gender: g === 'F' ? 'Female' : 'Male', age, phone: String(9824000000 + i * 1137 + 101).slice(0, 10),
      email: '', history: i % 5 === 0 ? ['Diabetes'] : i % 7 === 0 ? ['High BP'] : [], createdAt: Date.now()
    }));

    const rnd = (a) => a[Math.floor(Math.random() * a.length)];
    const slots = daySlots(), t = today(), m = nowMin();
    const appts = [], visits = []; let seq = 1000;
    const diag = {
      checkup: ['Mild gingivitis', 'Healthy teeth, minor plaque', 'Early cavity on 36'], cleaning: ['Calculus deposits, stains'],
      filling: ['Dental caries (cavity)'], rct: ['Irreversible pulpitis'], extraction: ['Impacted wisdom tooth'],
      braces: ['Crowding of lower front teeth'], whitening: ['Extrinsic staining'], implant: ['Missing tooth 46'],
      kids: ['Milk tooth decay'], emergency: ['Acute tooth pain, deep caries']
    };
    for (let off = -21; off <= 6; off++) {
      const date = addDays(t, off);
      if (!isOpenDay(date)) continue;
      for (const d of doctors) {
        const count = off === 0 ? 6 : 2 + Math.floor(Math.random() * 4);
        const picked = [...slots].sort(() => Math.random() - 0.5).slice(0, count).sort();
        for (const time of picked) {
          const p = rnd(patients), tr = rnd(TREATMENTS);
          const past = off < 0 || (off === 0 && toMin(time) + CLINIC.slot <= m);
          const current = off === 0 && toMin(time) <= m && toMin(time) + CLINIC.slot > m;
          let status = 'booked';
          if (past) status = Math.random() < 0.88 ? 'done' : rnd(['noshow', 'cancelled']);
          else if (current) status = 'in';
          else if (off === 0 && toMin(time) - m <= 60) status = 'arrived';
          const a = { id: uid(), ref: 'SC' + (++seq), patientId: p.id, doctorId: d.id, treatment: tr.id, date, time, status,
            source: Math.random() < 0.55 ? 'online' : 'reception', notes: '', seen: true, createdAt: Date.now(), log: [{ at: Date.now(), s: 'booked', by: 'Demo data' }] };
          appts.push(a);
          if (status === 'done') {
            visits.push({ id: uid(), apptId: a.id, patientId: p.id, doctorId: d.id, date, complaint: tr.id === 'emergency' ? 'Severe pain since 2 days' : 'Routine visit — ' + tr.name.toLowerCase(),
              diagnosis: rnd(diag[tr.id]), teeth: tr.id === 'checkup' || tr.id === 'cleaning' ? [] : [rnd([16, 26, 36, 46, 11, 21])], treatmentDone: tr.name,
              medicines: tr.id === 'rct' || tr.id === 'extraction' || tr.id === 'emergency' ? [{ name: 'Amoxicillin 500 mg', dose: '1-0-1', days: '5' }, { name: 'Paracetamol 650 mg', dose: 'When needed', days: '3' }] : [],
              advice: 'Brush twice daily, floss at night.', fee: tr.fee, paid: Math.random() < 0.85, nextVisit: '', createdAt: Date.now() });
          }
        }
      }
    }
    // two fresh online bookings so reception sees the "new booking" alert
    const fresh = appts.filter((a) => a.date > t && a.status === 'booked').slice(0, 2);
    fresh.forEach((a) => { a.source = 'online'; a.seen = false; a.createdAt = Date.now() - 1000 * 60 * 12; });

    store.set(K.doctors, doctors); store.set(K.users, users); store.set(K.patients, patients);
    store.set(K.appts, appts); store.set(K.visits, visits); store.set(K.seq, seq); store.set(K.seed, true);
  }
  function resetDemo() { Object.values(K).forEach((k) => store.del(k)); }

  /* ---------------- UI helpers ---------------- */
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function toast(msg, type = 'success', title) {
    let wrap = document.getElementById('toastWrap');
    if (!wrap) { wrap = document.createElement('div'); wrap.id = 'toastWrap'; wrap.className = 'toast-wrap'; document.body.appendChild(wrap); }
    const icon = { success: 'bi-check-circle-fill', error: 'bi-exclamation-octagon-fill', info: 'bi-info-circle-fill', warning: 'bi-exclamation-triangle-fill' }[type];
    const el = document.createElement('div');
    el.className = `sc-toast ${type}`; el.setAttribute('role', 'status');
    el.innerHTML = `<i class="bi ${icon}"></i><div>${title ? `<strong>${esc(title)}</strong>` : ''}<span>${esc(msg)}</span></div><button aria-label="Close">&times;</button>`;
    wrap.appendChild(el);
    const kill = () => { el.classList.add('out'); setTimeout(() => el.remove(), 300); };
    el.querySelector('button').onclick = kill;
    setTimeout(kill, type === 'error' ? 6000 : 4200);
  }
  /** Friendly yes/no box. Returns a Promise<boolean>. */
  function ask(title, text, okText = 'Yes', danger = false) {
    return new Promise((resolve) => {
      const el = document.createElement('div');
      el.className = 'modal fade'; el.tabIndex = -1;
      el.innerHTML = `<div class="modal-dialog modal-dialog-centered"><div class="modal-content ask-box">
        <div class="modal-body text-center p-4"><div class="ask-icon ${danger ? 'danger' : ''}"><i class="bi ${danger ? 'bi-exclamation-triangle' : 'bi-question-circle'}"></i></div>
        <h5 class="fw-bold mt-3">${esc(title)}</h5><p class="text-secondary mb-4">${esc(text)}</p>
        <div class="d-flex gap-2 justify-content-center"><button class="btn btn-light btn-lg px-4" data-r="0">No, go back</button>
        <button class="btn ${danger ? 'btn-danger' : 'btn-primary'} btn-lg px-4" data-r="1">${esc(okText)}</button></div></div></div></div>`;
      document.body.appendChild(el);
      const m = new bootstrap.Modal(el); let val = false;
      el.querySelectorAll('[data-r]').forEach((b) => b.onclick = () => { val = b.dataset.r === '1'; m.hide(); });
      el.addEventListener('hidden.bs.modal', () => { el.remove(); resolve(val); });
      m.show();
    });
  }
  const validPhone = (p) => /^[6-9]\d{9}$/.test((p || '').replace(/\D/g, '').slice(-10)) && (p || '').replace(/\D/g, '').length >= 10;
  const validEmail = (e) => !e || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e.trim());

  /** .ics calendar file so patients can add the appointment to their phone calendar */
  function icsFor(a) {
    const doc = db.doctor(a.doctorId), tr = db.treatment(a.treatment);
    const st = a.date.replace(/-/g, '') + 'T' + a.time.replace(':', '') + '00';
    const en = a.date.replace(/-/g, '') + 'T' + fromMin(toMin(a.time) + CLINIC.slot).replace(':', '') + '00';
    const body = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//SmileCare//Booking//EN', 'BEGIN:VEVENT', `UID:${a.id}@smilecare`, `DTSTART:${st}`, `DTEND:${en}`,
      `SUMMARY:${tr.name} with ${doc ? doc.name : 'dentist'}`, `LOCATION:${CLINIC.name}, ${CLINIC.address}`, `DESCRIPTION:Booking ID ${a.ref}. Please arrive 10 minutes early.`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([body], { type: 'text/calendar' }));
    link.download = `SmileCare-${a.ref}.ics`; link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 2000);
  }

  return {
    CLINIC, TREATMENTS, STATUS, ACTIVE, HISTORY_OPTIONS, K, store, uid,
    ymd, parse, addDays, today, toMin, fromMin, nowMin, fmt,
    db, upsertPatient, createAppt, updateAppt, saveVisit,
    daySlots, isOpenDay, isPast, isLunch, isTaken, freeDoctorsAt, slotsFor, nextFree, clinicState,
    login, session, logout, seed, resetDemo,
    esc, toast, ask, validPhone, validEmail, icsFor
  };
})();
