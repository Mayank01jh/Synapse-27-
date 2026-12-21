'use strict';

const ROUND_1_REGISTER_URL = ''; // Paste Round 1 Unstop registration link here when ready
const ROUND_2_PASSES_LOCKED = true;

let allEvents = [];
let activeTrack = 'all';
let searchTerm = '';
let pendingCheckout = null;
let selectedPayMethod = 'UPI';

const SCHEDULE_DATA = {
  sprint: [
    { time: '8:00 AM – 9:00 AM', stage: 'IILM University, Gurugram', title: 'Registration, Lighting Lamp & Ganesh Vandana', tag: 'OPENING' },
    { time: '9:00 AM – 1:00 PM', stage: 'IILM University, Gurugram', title: 'Hackathon Starts — Core Architecture & Build', tag: 'SPRINT 01' },
    { time: '1:00 PM – 2:00 PM', stage: 'IILM University, Gurugram', title: 'Lunch Break', tag: 'BREAK' },
    { time: '2:00 PM – 4:00 PM', stage: 'IILM University, Gurugram', title: 'Hackathon Continues — Feature Polish & Demo Prep', tag: 'SPRINT 02' },
    { time: '4:00 PM – 6:00 PM', stage: 'IILM University, Gurugram', title: 'Evaluation & Live Pitches', tag: 'PITCHES' },
    { time: '6:00 PM – 7:00 PM', stage: 'IILM University, Gurugram', title: 'Results & Closing Ceremony', tag: 'RESULTS' }
  ]
};

function initCountdown() {
  const daysEl = document.getElementById('cd-days');
  const hoursEl = document.getElementById('cd-hours');
  const minsEl = document.getElementById('cd-mins');
  const secsEl = document.getElementById('cd-secs');
  if (!daysEl || !hoursEl || !minsEl || !secsEl) return;

  const target = new Date('2027-01-11T08:00:00+05:30').getTime();

  const tick = () => {
    const diff = Math.max(0, target - Date.now());
    const days = Math.floor(diff / (1000 * 60 * 60 * 24));
    const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
    const mins = Math.floor((diff / (1000 * 60)) % 60);
    const secs = Math.floor((diff / 1000) % 60);

    daysEl.textContent = String(days).padStart(2, '0');
    hoursEl.textContent = String(hours).padStart(2, '0');
    minsEl.textContent = String(mins).padStart(2, '0');
    secsEl.textContent = String(secs).padStart(2, '0');
  };

  tick();
  setInterval(tick, 1000);
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getTrackIconSvg(track) {
  switch (track) {
    case 'software':
      return `<svg viewBox="0 0 24 24" class="w-4 h-4 text-slate-900" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="square">
        <polyline points="4 17 10 11 4 5"></polyline>
        <line x1="12" y1="19" x2="20" y2="19" class="icon-cursor-blink"></line>
      </svg>`;
    case 'robotics':
      return `<svg viewBox="0 0 24 24" class="w-4 h-4 text-slate-900 icon-gear-spin" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="12" cy="12" r="3"></circle>
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
      </svg>`;
    case 'startup':
      return `<svg viewBox="0 0 24 24" class="w-4 h-4 text-slate-900 icon-rocket-nudge" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">
        <path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"></path>
        <path d="M12 15l-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"></path>
      </svg>`;
    case 'cultural':
      return `<svg viewBox="0 0 24 24" class="w-4 h-4 text-slate-900" fill="currentColor">
        <rect x="4" y="8" width="3.5" height="12" class="icon-eq-bar"></rect>
        <rect x="10.25" y="4" width="3.5" height="16" class="icon-eq-bar"></rect>
        <rect x="16.5" y="10" width="3.5" height="10" class="icon-eq-bar"></rect>
      </svg>`;
    default:
      return `<svg viewBox="0 0 24 24" class="w-4 h-4 text-slate-900 icon-dice-wobble" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">
        <rect x="3" y="3" width="18" height="18" rx="3"></rect>
        <circle cx="8.5" cy="8.5" r="1.2" fill="currentColor"></circle>
        <circle cx="15.5" cy="8.5" r="1.2" fill="currentColor"></circle>
        <circle cx="12" cy="12" r="1.2" fill="currentColor"></circle>
        <circle cx="8.5" cy="15.5" r="1.2" fill="currentColor"></circle>
        <circle cx="15.5" cy="15.5" r="1.2" fill="currentColor"></circle>
      </svg>`;
  }
}

function bindEventCardTilt(container) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  container.querySelectorAll('.event-card').forEach((card) => {
    card.addEventListener('mousemove', (e) => {
      const rect = card.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / rect.width - 0.5;
      const ny = (e.clientY - rect.top) / rect.height - 0.5;
      const tiltX = (-ny * 6).toFixed(2);
      const tiltY = (nx * 6).toFixed(2);
      const shadowX = (7 - nx * 6).toFixed(1);
      const shadowY = (7 - ny * 6).toFixed(1);
      card.style.setProperty('--tilt-x', `${tiltX}deg`);
      card.style.setProperty('--tilt-y', `${tiltY}deg`);
      card.style.setProperty('--shadow-x', `${shadowX}px`);
      card.style.setProperty('--shadow-y', `${shadowY}px`);
      card.classList.add('is-tilting');
    });

    card.addEventListener('mouseleave', () => {
      card.classList.remove('is-tilting');
      card.style.removeProperty('--tilt-x');
      card.style.removeProperty('--tilt-y');
      card.style.removeProperty('--shadow-x');
      card.style.removeProperty('--shadow-y');
    });
  });
}

function animatePrizeValue(el) {
  if (el.dataset.animated === '1') return;
  const raw = el.getAttribute('data-prize-raw') || el.textContent || '';
  const match = raw.match(/^(₹)([\d,]+)(.*)$/);
  if (!match) return;
  el.dataset.animated = '1';

  const prefix = match[1];
  const target = Number(match[2].replace(/,/g, ''));
  const suffix = match[3] || '';
  if (!Number.isFinite(target) || target <= 0) return;

  const duration = 680;
  const start = performance.now();
  const step = (now) => {
    const progress = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - progress, 3);
    const current = Math.round(target * eased);
    el.textContent = `${prefix}${current.toLocaleString('en-IN')}${suffix}`;
    if (progress < 1) {
      requestAnimationFrame(step);
    } else {
      el.textContent = raw;
    }
  };
  requestAnimationFrame(step);
}

function observeEventPrizes(container) {
  const prizeEls = container.querySelectorAll('[data-prize-raw]');
  if (!prizeEls.length) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) {
    return;
  }
  const obs = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          animatePrizeValue(entry.target);
          obs.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.25 }
  );
  prizeEls.forEach((el) => obs.observe(el));
}

function renderEvents() {
  const container = document.getElementById('events-grid');
  if (!container) return;

  // Exclude hospitality-pass from Competitions grid since it has its own dedicated section
  const competitions = allEvents.filter((ev) => ev.id !== 'hospitality-pass');

  const filtered = competitions.filter((ev) => {
    const matchTrack = activeTrack === 'all' || ev.track === activeTrack;
    const q = searchTerm.toLowerCase();
    const matchSearch =
      !q ||
      ev.name.toLowerCase().includes(q) ||
      ev.summary.toLowerCase().includes(q) ||
      ev.venue.toLowerCase().includes(q) ||
      ev.track.toLowerCase().includes(q);
    return matchTrack && matchSearch;
  });

  if (filtered.length === 0) {
    container.innerHTML = `<div class="p-8 border-2 border-dashed border-slate-400 font-mono text-sm text-slate-600 text-center bg-white">No events matched your filter.</div>`;
    return;
  }

  const trackMeta = [
    { key: 'software', title: 'AI, Cybersecurity & Hackathon', card: 'card-blue', accent: '#2563eb', badge: 'bg-[#2563eb] text-white border-slate-900', prize: 'text-[#2563eb]', btn: 'hover:text-white' },
    { key: 'robotics', title: 'Hardware & Tech Expo', card: 'card-green', accent: '#16a34a', badge: 'bg-[#16a34a] text-white border-slate-900', prize: 'text-[#16a34a]', btn: 'hover:text-white' },
    { key: 'startup', title: 'Innovation Pitching', card: 'card-red', accent: '#ef4444', badge: 'bg-[#ef4444] text-white border-slate-900', prize: 'text-[#ef4444]', btn: 'hover:text-white' },
    { key: 'cultural', title: 'UI/UX, Debate & JAM', card: '', accent: '#ccff00', badge: 'bg-[#ccff00] text-slate-900 border-slate-900', prize: 'text-slate-900', btn: 'hover:text-slate-900' },
    { key: 'gaming', title: 'Quiz, Gadgets & Treasure Hunt', card: 'card-blue', accent: '#2563eb', badge: 'bg-[#2563eb] text-white border-slate-900', prize: 'text-[#2563eb]', btn: 'hover:text-white' }
  ];

  let cardIndex = 0;
  const sectionsHtml = trackMeta
    .map((meta) => {
      const items = filtered.filter((ev) => ev.track === meta.key);
      if (items.length === 0) return '';
      return `
        <div class="space-y-4">
          <div class="flex items-center justify-between border-b-2 border-slate-900 pb-2">
            <h3 class="text-xl font-bold uppercase text-slate-900 flex items-center gap-2">
              <span class="px-2 py-0.5 text-xs font-mono border ${meta.badge}">${escapeHtml(meta.key.toUpperCase())}</span>
              <span>${escapeHtml(meta.title)}</span>
            </h3>
            <span class="font-mono text-xs font-bold text-slate-600">${items.length} EVENT${items.length > 1 ? 'S' : ''}</span>
          </div>
          <div class="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            ${items
              .map((ev) => {
                const delay = Math.min(cardIndex * 45, 360);
                cardIndex += 1;
                const tickerText = `OPEN FOR REG • ${escapeHtml(ev.feeLabel)} • ${escapeHtml(ev.venue)} • LIMITED SLOTS`;
                return `
              <div
                class="brutal-card event-card event-card-enter ${meta.card} p-6 pt-7 flex flex-col justify-between"
                style="--stagger-delay: ${delay}ms; --card-accent: ${meta.accent}; --btn-wipe: ${meta.accent};"
              >
                <div class="event-ticker-strip" aria-hidden="true">
                  <div class="event-ticker-track">
                    <span>${tickerText}</span>
                    <span>${tickerText}</span>
                  </div>
                </div>
                <div>
                  <div class="flex items-center justify-between gap-2 font-mono text-xs mb-3">
                    <div class="flex items-center gap-2">
                      <span class="track-icon-box" aria-hidden="true">${getTrackIconSvg(ev.track)}</span>
                      <span class="px-2 py-0.5 border font-bold uppercase ${meta.badge}">${escapeHtml(ev.track)}</span>
                    </div>
                    <span class="px-2 py-0.5 bg-slate-100 border border-slate-900 text-slate-900 font-bold">${escapeHtml(ev.feeLabel)}</span>
                  </div>
                  <h4 class="text-xl font-bold leading-snug text-slate-900">${escapeHtml(ev.name)}</h4>
                  <p class="text-sm text-slate-600 mt-2">${escapeHtml(ev.summary)}</p>
                  <div class="mt-4 pt-4 border-t border-slate-200 font-mono text-xs space-y-1 text-slate-700">
                    <div>FORMAT: <span class="text-slate-900 font-semibold">${escapeHtml(ev.format)}</span></div>
                    <div>PRIZE: <span class="${meta.prize} font-bold" data-prize-raw="${escapeHtml(ev.prize)}">${escapeHtml(ev.prize)}</span></div>
                    <div>VENUE: <span class="text-slate-900 font-semibold">${escapeHtml(ev.venue)}</span></div>
                  </div>
                </div>
                <button data-register-event="${escapeHtml(ev.id)}" class="mt-5 w-full brutal-btn-outline event-reg-btn ${meta.btn} py-2.5 text-xs font-mono">
                  REGISTER FOR EVENT <span class="event-reg-arrow">→</span>
                </button>
              </div>
            `;
              })
              .join('')}
          </div>
        </div>
      `;
    })
    .join('');

  container.innerHTML = sectionsHtml;

  container.querySelectorAll('[data-register-event]').forEach((btn) => {
    btn.addEventListener('click', () => openRegisterModal(btn.getAttribute('data-register-event')));
  });

  bindEventCardTilt(container);
  observeEventPrizes(container);
}

function renderSchedule(dayKey) {
  const list = document.getElementById('schedule-list');
  if (!list) return;
  const items = SCHEDULE_DATA[dayKey] || [];
  const palette = [
    { shadow: 'shadow-[3px_3px_0_#2563eb,3px_3px_0_2px_#0f172a]', tag: 'bg-blue-50 text-[#2563eb]' },
    { shadow: 'shadow-[3px_3px_0_#16a34a,3px_3px_0_2px_#0f172a]', tag: 'bg-green-50 text-[#16a34a]' },
    { shadow: 'shadow-[3px_3px_0_#ef4444,3px_3px_0_2px_#0f172a]', tag: 'bg-red-50 text-[#ef4444]' },
    { shadow: 'shadow-[3px_3px_0_#ccff00,3px_3px_0_2px_#0f172a]', tag: 'bg-[#ccff00] text-slate-900' }
  ];
  list.innerHTML = items
    .map((item, idx) => {
      const c = palette[idx % palette.length];
      const delay = Math.min(idx * 55, 330);
      return `
      <div class="timeline-card p-4 bg-white border-2 border-slate-900 ${c.shadow} flex items-start justify-between gap-4" style="--stagger-delay: ${delay}ms;">
        <span class="timeline-node" aria-hidden="true"></span>
        <div>
          <div class="font-mono text-xs font-bold text-[#2563eb]">${escapeHtml(item.time)} • ${escapeHtml(item.stage)}</div>
          <div class="font-bold text-base mt-1 text-slate-900">${escapeHtml(item.title)}</div>
        </div>
        <span class="px-2 py-0.5 font-mono text-[10px] font-bold border border-slate-900 ${c.tag}">${escapeHtml(item.tag)}</span>
      </div>
    `;
    })
    .join('');
}

function populateEventSelect(selectedId) {
  const select = document.getElementById('reg-event-select');
  if (!select) return;
  select.innerHTML = allEvents
    .map((ev) => `<option value="${escapeHtml(ev.id)}">${escapeHtml(ev.name)} (${escapeHtml(ev.feeLabel)})</option>`)
    .join('');
  if (selectedId) select.value = selectedId;
  updateCalculatedFee();
}

function updateCalculatedFee() {
  const select = document.getElementById('reg-event-select');
  const display = document.getElementById('reg-fee-display');
  const roleSelect = document.querySelector('#register-form select[name="role"]');
  const staySelect = document.getElementById('reg-stay-nights');
  const snackCb = document.getElementById('reg-snack-bf');
  const lunchCb = document.getElementById('reg-lunch-dinner');
  if (!select || !display) return;
  const ev = allEvents.find((e) => e.id === select.value);
  const baseFee = ev ? ev.fee : 0;
  const nights = staySelect ? Number.parseInt(staySelect.value || '0', 10) || 0 : 0;
  const addonsFee = nights * 400 + (snackCb?.checked ? 50 : 0) + (lunchCb?.checked ? 88 : 0);
  const total = baseFee + addonsFee;

  display.textContent = total === 0 ? '₹0 (FREE)' : `₹${total}`;
  if (ev && roleSelect && ev.defaultRole) {
    roleSelect.value = ev.defaultRole;
  }
}

function openRegisterModal(eventId) {
  populateEventSelect(eventId || (allEvents[0]?.id ?? 'hospitality-pass'));
  document.getElementById('reg-error').classList.add('hidden');
  document.getElementById('register-modal').classList.remove('hidden');
}

function closeRegisterModal() {
  document.getElementById('register-modal').classList.add('hidden');
}

function openPaymentModal(checkout) {
  pendingCheckout = checkout;
  document.getElementById('pay-ticket-id').textContent = checkout.ticketId;
  document.getElementById('pay-payment-id').textContent = checkout.paymentId;
  document.getElementById('pay-amount').textContent = checkout.amount === 0 ? '₹0 (FREE)' : `₹${checkout.amount}`;
  document.getElementById('pay-error').classList.add('hidden');

  const tabs = document.getElementById('pay-method-tabs');
  if (checkout.amount === 0) {
    selectedPayMethod = 'FREE';
    tabs.classList.add('hidden');
    document.getElementById('pay-method-desc').textContent = 'General Fest Pass — Zero fee required.';
  } else {
    selectedPayMethod = 'UPI';
    tabs.classList.remove('hidden');
  }
  document.getElementById('payment-modal').classList.remove('hidden');
}

function closePaymentModal() {
  document.getElementById('payment-modal').classList.add('hidden');
}

function renderTicketCard(ticket, emailInfo = {}) {
  const section = document.getElementById('ticket');
  const card = document.getElementById('ticket-card');
  if (!section || !card) return;

  const previewBanner = emailInfo.emailPreviewUrl
    ? `<a href="${escapeHtml(emailInfo.emailPreviewUrl)}" target="_blank" rel="noopener" class="underline text-indigo-700 font-bold">Preview Sent Email (Ethereal)</a>`
    : emailInfo.emailSent
      ? '<span class="text-teal-700 font-bold">Email Pass Dispatched</span>'
      : '';

  card.innerHTML = `
    <div class="relative z-10 flex flex-col sm:flex-row justify-between gap-6">
      <div class="flex-1 space-y-3">
        <div class="font-mono text-xs font-bold text-indigo-700 tracking-widest">360° SPRINT // VERVE CLUB IILM UNIVERSITY</div>
        <div class="font-mono text-2xl sm:text-3xl font-bold text-slate-900">${escapeHtml(ticket.ticketId)}</div>
        <div class="grid grid-cols-2 gap-3 pt-2 text-sm">
          <div>
            <div class="font-mono text-[10px] text-slate-500">ATTENDEE</div>
            <div class="font-bold text-slate-900">${escapeHtml(ticket.fullName)}</div>
          </div>
          <div>
            <div class="font-mono text-[10px] text-slate-500">COLLEGE</div>
            <div class="font-semibold text-slate-800">${escapeHtml(ticket.college)}</div>
          </div>
          <div>
            <div class="font-mono text-[10px] text-slate-500">EVENT</div>
            <div class="font-bold text-indigo-700">${escapeHtml(ticket.eventName)}</div>
          </div>
          <div>
            <div class="font-mono text-[10px] text-slate-500">ROLE / TRACK</div>
            <div class="font-mono text-xs font-semibold text-slate-800">${escapeHtml(ticket.role)} • ${escapeHtml(ticket.track.toUpperCase())}</div>
          </div>
          <div>
            <div class="font-mono text-[10px] text-slate-500">ENTRY GATE</div>
            <div class="font-mono text-xs font-bold text-teal-700">${escapeHtml(ticket.gate)}</div>
          </div>
          <div>
            <div class="font-mono text-[10px] text-slate-500">REPORTING TIME</div>
            <div class="font-mono text-xs text-slate-800">${escapeHtml(ticket.reportingTime)}</div>
          </div>
        </div>
        <div class="pt-3 border-t border-slate-300 flex flex-wrap items-center justify-between gap-2 font-mono text-xs text-slate-600">
          <span>STATUS: <strong class="text-teal-700">${escapeHtml(ticket.registrationStatus)}</strong> • ${escapeHtml(ticket.paymentId || '')}</span>
          <span>${previewBanner}</span>
        </div>
      </div>
      <div class="sm:w-48 flex flex-col items-center justify-center bg-white p-3 border-2 border-slate-900">
        <img src="${escapeHtml(ticket.qrDataUrl)}" alt="Ticket QR Code" class="w-40 h-40 object-contain" />
        <div class="font-mono text-[10px] font-bold text-slate-900 mt-2 text-center">SCAN AT CAMPUS GATE</div>
      </div>
    </div>
    <div class="relative z-10 mt-4 pt-3 border-t border-slate-300 font-mono text-[11px] text-slate-600 flex justify-between">
      <span>Initiated by VERVE Club, IILM University</span>
      <span>20 Jan 2027 • IILM University, Gurugram</span>
    </div>
  `;
  section.classList.remove('hidden');
  section.scrollIntoView({ behavior: 'smooth' });
}

async function loadEvents() {
  try {
    const res = await fetch('/api/events');
    const data = await res.json();
    if (data.success && Array.isArray(data.events)) {
      allEvents = data.events;
      renderEvents();
    }
  } catch {
    // ignore
  }
}

function observeReveals() {
  const els = document.querySelectorAll('.reveal-up');
  if (!('IntersectionObserver' in window)) {
    els.forEach((el) => el.classList.add('is-visible'));
    return;
  }
  const obs = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          obs.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.1 }
  );
  els.forEach((el) => obs.observe(el));
}

let matrixBoostUntil = 0;

function initHeroMatrix() {
  const canvas = document.getElementById('hero-matrix-canvas');
  if (!canvas || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const chars = '01360SPRINT{}<>/[]#$@*&'.split('');
  const fontSize = 14;
  let columns = 0;
  let drops = [];

  const resize = () => {
    const parent = canvas.parentElement;
    canvas.width = parent ? parent.clientWidth : window.innerWidth;
    canvas.height = parent ? parent.clientHeight : 520;
    columns = Math.max(1, Math.floor(canvas.width / fontSize));
    drops = Array.from({ length: columns }, () => Math.floor(Math.random() * -25));
  };

  resize();
  window.addEventListener('resize', resize);

  let lastFrame = 0;
  const draw = (now) => {
    const boosted = now < matrixBoostUntil;
    const interval = boosted ? 24 : 58;
    if (now - lastFrame >= interval) {
      lastFrame = now;
      ctx.fillStyle = boosted ? 'rgba(248, 250, 252, 0.16)' : 'rgba(248, 250, 252, 0.24)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.font = `700 ${fontSize}px "JetBrains Mono", monospace`;
      for (let i = 0; i < drops.length; i += 1) {
        const text = chars[Math.floor(Math.random() * chars.length)];
        const x = i * fontSize;
        const y = drops[i] * fontSize;
        if (boosted) {
          ctx.fillStyle = i % 3 === 0 ? '#ef4444' : '#2563eb';
        } else {
          ctx.fillStyle = i % 5 === 0 ? '#2563eb' : '#0f172a';
        }
        ctx.fillText(text, x, y);

        if (y > canvas.height && Math.random() > 0.972) {
          drops[i] = 0;
        }
        drops[i] += boosted ? 2 : 1;
      }
    }
    requestAnimationFrame(draw);
  };

  requestAnimationFrame(draw);
}

function initHackerTerminal() {
  const out = document.getElementById('hacker-terminal-output');
  const card = document.getElementById('hacker-terminal-card');
  const glitchTitle = document.getElementById('hero-glitch-title');
  const overclockBtn = document.getElementById('overclock-btn');
  if (!out) return;

  const sequences = [
    { cmd: 'ssh -i ~/.ssh/verve_key root@360sprint.iilm', res: '[OK] Handshake verified -> IILM Gurugram Node', color: 'text-emerald-400' },
    { cmd: 'nmap -sV --script=ctf-enum 19.01.2027/24', res: '[FOUND] 14_events.json • 5 tracks online', color: 'text-sky-400' },
    { cmd: 'python3 exploit_prompt_wars.py --mode=turbo', res: '[INJECTED] AI + Cyber + Hardware payloads ready', color: 'text-[#ccff00]' },
    { cmd: 'cargo build --release --target=hackathon-6hr', res: '[COMPILED] 0 errors • Prize pool unlocked', color: 'text-emerald-400' },
    { cmd: './verify_gate_pass --qr --verve-club', res: '[ACCESS GRANTED] Claim your pass below ↓', color: 'text-rose-400' }
  ];

  const lines = [];
  let seqIdx = 0;
  let charIdx = 0;
  let phase = 'typing';
  let timerId = null;

  const renderTerminal = (typingText = '') => {
    const visible = lines.slice(-5);
    const historyHtml = visible
      .map(
        (item) =>
          `<div class="${item.color}">${escapeHtml(item.text)}</div>`
      )
      .join('');
    const cursor = '<span class="icon-cursor-blink inline-block w-2 h-3.5 bg-[#ccff00] align-middle ml-1"></span>';
    const activeLine =
      phase === 'typing'
        ? `<div><span class="text-[#ccff00]">$</span> <span class="text-white">${escapeHtml(typingText)}</span>${cursor}</div>`
        : `<div><span class="text-[#ccff00]">$</span> ${cursor}</div>`;
    out.innerHTML = historyHtml + activeLine;
  };

  const tick = () => {
    const current = sequences[seqIdx % sequences.length];
    if (phase === 'typing') {
      charIdx += 1;
      renderTerminal(current.cmd.slice(0, charIdx));
      if (charIdx >= current.cmd.length) {
        lines.push({ text: `$ ${current.cmd}`, color: 'text-slate-300' });
        lines.push({ text: current.res, color: current.color });
        phase = 'pause';
        renderTerminal();
        timerId = setTimeout(() => {
          seqIdx += 1;
          charIdx = 0;
          phase = 'typing';
          tick();
        }, 1250);
      } else {
        timerId = setTimeout(tick, 28 + Math.random() * 28);
      }
    }
  };

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    lines.push({ text: `$ ${sequences[0].cmd}`, color: 'text-slate-300' });
    lines.push({ text: sequences[0].res, color: sequences[0].color });
    lines.push({ text: sequences[4].res, color: sequences[4].color });
    phase = 'pause';
    renderTerminal();
  } else {
    tick();
  }

  overclockBtn?.addEventListener('click', () => {
    matrixBoostUntil = performance.now() + 2400;
    if (card) {
      card.classList.remove('overclock-shake');
      void card.offsetWidth;
      card.classList.add('overclock-shake');
    }
    if (glitchTitle) {
      glitchTitle.classList.remove('is-glitching');
      void glitchTitle.offsetWidth;
      glitchTitle.classList.add('is-glitching');
    }
    lines.push({ text: '[⚡ OVERCLOCK] ROOT_ACCESS: 100% • MATRIX_TURBO ON', color: 'text-[#ccff00] font-bold' });
    renderTerminal(phase === 'typing' ? sequences[seqIdx % sequences.length].cmd.slice(0, charIdx) : '');
    if (timerId) {
      clearTimeout(timerId);
      charIdx = 0;
      phase = 'typing';
      seqIdx = (seqIdx + 1) % sequences.length;
      timerId = setTimeout(tick, 260);
    }
  });
}

function initHackerIntro() {
  const overlay = document.getElementById('hacker-intro-overlay');
  if (!overlay) return;

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    overlay.remove();
    return;
  }

  const stage = document.getElementById('intro-hacker-stage');
  if (stage && window.SynapseCartoons?.CARTOONS?.hackerCoder) {
    stage.innerHTML = window.SynapseCartoons.CARTOONS.hackerCoder;
  }

  const consoleEl = document.getElementById('intro-console-lines');
  const barEl = document.getElementById('intro-progress-bar');
  const pctEl = document.getElementById('intro-progress-pct');
  const statusEl = document.getElementById('intro-status-text');
  const skipBtn = document.getElementById('skip-intro-btn');
  const canvas = document.getElementById('intro-matrix-canvas');

  let unlocked = false;
  let rafId = null;

  if (canvas) {
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const chars = '01360SPRINT{}<>/[]#$@'.split('');
      const fontSize = 15;
      let cols = 0;
      let drops = [];
      const resize = () => {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
        cols = Math.max(1, Math.floor(canvas.width / fontSize));
        drops = Array.from({ length: cols }, () => Math.floor(Math.random() * -20));
      };
      resize();
      window.addEventListener('resize', resize);

      let last = 0;
      const drawIntroMatrix = (now) => {
        if (unlocked) return;
        if (now - last >= 36) {
          last = now;
          ctx.fillStyle = 'rgba(7, 11, 20, 0.18)';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.font = `700 ${fontSize}px "JetBrains Mono", monospace`;
          for (let i = 0; i < drops.length; i += 1) {
            const ch = chars[Math.floor(Math.random() * chars.length)];
            ctx.fillStyle = i % 6 === 0 ? '#ccff00' : '#22c55e';
            ctx.fillText(ch, i * fontSize, drops[i] * fontSize);
            if (drops[i] * fontSize > canvas.height && Math.random() > 0.96) {
              drops[i] = 0;
            }
            drops[i] += 1;
          }
        }
        rafId = requestAnimationFrame(drawIntroMatrix);
      };
      rafId = requestAnimationFrame(drawIntroMatrix);
    }
  }

  const logSteps = [
    { at: 12, text: '$ ssh root@360sprint.iilm.edu.in', cls: 'text-slate-300' },
    { at: 32, text: '[OK] Bypassing boredom_firewall... DONE', cls: 'text-emerald-400' },
    { at: 55, text: '[OK] Loading 14_competitions + 5_tracks.bin', cls: 'text-sky-400' },
    { at: 78, text: '[OK] Arming Build Full-Circle in 360 Minutes', cls: 'text-[#ccff00]' },
    { at: 96, text: '[BREACH COMPLETE] Welcome to 360° SPRINT!', cls: 'text-rose-400 font-bold' }
  ];

  let nextLog = 0;
  const totalMs = 2850;
  const start = performance.now();

  const unlock = () => {
    if (unlocked) return;
    unlocked = true;
    if (rafId) cancelAnimationFrame(rafId);
    overlay.classList.add('is-unlocking');
    const glitchTitle = document.getElementById('hero-glitch-title');
    if (glitchTitle) glitchTitle.classList.add('is-glitching');
    setTimeout(() => overlay.remove(), 650);
  };

  skipBtn?.addEventListener('click', unlock);
  const onEsc = (e) => {
    if (e.key === 'Escape') {
      document.removeEventListener('keydown', onEsc);
      unlock();
    }
  };
  document.addEventListener('keydown', onEsc);

  const stepProgress = (now) => {
    if (unlocked) return;
    const elapsed = now - start;
    const pct = Math.min(100, Math.round((elapsed / totalMs) * 100));
    if (barEl) barEl.style.width = `${pct}%`;
    if (pctEl) pctEl.textContent = `${pct}%`;

    while (nextLog < logSteps.length && pct >= logSteps[nextLog].at) {
      if (consoleEl) {
        const line = document.createElement('div');
        line.className = logSteps[nextLog].cls;
        line.textContent = logSteps[nextLog].text;
        consoleEl.appendChild(line);
      }
      nextLog += 1;
    }

    if (pct >= 100) {
      if (statusEl) {
        statusEl.textContent = 'ACCESS GRANTED — LAUNCHING 360° SPRINT...';
        statusEl.className = 'text-[#ccff00] font-bold';
      }
      setTimeout(unlock, 380);
      return;
    }

    requestAnimationFrame(stepProgress);
  };

  requestAnimationFrame(stepProgress);
}

function initCyberMode() {
  const btn = document.getElementById('cyber-mode-btn');
  if (!btn) return;
  const apply = (enabled) => {
    document.body.classList.toggle('cyber-mode', enabled);
    btn.textContent = enabled ? '☀ LIGHT' : '☾ CYBER';
    try {
      localStorage.setItem('synapse_cyber_mode', enabled ? '1' : '0');
    } catch {
      // ignore
    }
  };
  try {
    if (localStorage.getItem('synapse_cyber_mode') === '1') apply(true);
  } catch {
    // ignore
  }
  btn.addEventListener('click', () => {
    apply(!document.body.classList.contains('cyber-mode'));
  });
}

function initScrollHud() {
  const hudDots = Array.from(document.querySelectorAll('#section-hud [data-hud]'));
  const sectionIds = hudDots.map((d) => d.getAttribute('data-hud'));

  const update = () => {
    let activeId = sectionIds[0];
    for (const id of sectionIds) {
      const el = document.getElementById(id);
      if (el && el.getBoundingClientRect().top <= window.innerHeight * 0.42) {
        activeId = id;
      }
    }
    hudDots.forEach((dot) => {
      dot.classList.toggle('is-active', dot.getAttribute('data-hud') === activeId);
    });
  };

  window.addEventListener('scroll', update, { passive: true });
  update();
}

function initHoloTicketTilt() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  document.addEventListener('mousemove', (e) => {
    const ticket = e.target.closest?.('.holo-ticket');
    if (!ticket) return;
    const rect = ticket.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    ticket.style.transform = `perspective(900px) rotateX(${(-ny * 5).toFixed(2)}deg) rotateY(${(nx * 5).toFixed(2)}deg)`;
    ticket.style.setProperty('--holo-x', `${((nx + 0.5) * 100).toFixed(1)}%`);
    ticket.style.setProperty('--holo-y', `${((ny + 0.5) * 100).toFixed(1)}%`);
  });
  document.addEventListener('mouseout', (e) => {
    const ticket = e.target.closest?.('.holo-ticket');
    if (ticket && !ticket.contains(e.relatedTarget)) {
      ticket.style.transform = '';
    }
  });
}

function initCyberCursor() {
  const cursor = document.getElementById('cyber-cursor');
  if (!cursor || !window.matchMedia('(pointer: fine)').matches || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return;
  }
  document.body.classList.add('has-cyber-cursor');
  document.addEventListener('mousemove', (e) => {
    cursor.classList.remove('is-hidden');
    cursor.style.left = `${e.clientX}px`;
    cursor.style.top = `${e.clientY}px`;
    const interactive = e.target.closest?.('a, button, input, select, .event-card, .venue-zone-card');
    cursor.classList.toggle('is-hovering', Boolean(interactive));
  });
  document.addEventListener('mousedown', () => cursor.classList.add('is-clicking'));
  document.addEventListener('mouseup', () => cursor.classList.remove('is-clicking'));
  document.addEventListener('mouseleave', () => cursor.classList.add('is-hidden'));
}

function showStatusToast(message) {
  const toast = document.getElementById('pass-status-toast');
  if (!toast) return;
  toast.textContent = message;
  toast.classList.remove('hidden');
  clearTimeout(showStatusToast._timer);
  showStatusToast._timer = setTimeout(() => {
    toast.classList.add('hidden');
  }, 3400);
}

function handleLockedRound2Click(btn) {
  if (btn) {
    btn.classList.remove('overclock-shake');
    void btn.offsetWidth;
    btn.classList.add('overclock-shake');
  }
  showStatusToast('🔒 Round 2 Passes Locked — Clear Round 1 (Unstop) screening first!');
}

function handleRound1Register() {
  if (ROUND_1_REGISTER_URL) {
    window.open(ROUND_1_REGISTER_URL, '_blank', 'noopener,noreferrer');
    return;
  }
  showStatusToast('Round 1 Unstop registration link will be live shortly!');
}

document.addEventListener('DOMContentLoaded', async () => {
  if (window.SynapseCartoons) window.SynapseCartoons.mountCartoons();
  initCyberMode();
  initScrollHud();
  initHoloTicketTilt();
  initCyberCursor();
  initHackerIntro();
  initHeroMatrix();
  initHackerTerminal();
  initCountdown();
  observeReveals();
  await loadEvents();
  renderSchedule('sprint');

  const params = new URLSearchParams(window.location.search);
  const ticketParam = params.get('ticket');
  if (ticketParam) {
    try {
      const res = await fetch(`/api/ticket/${encodeURIComponent(ticketParam)}`);
      const data = await res.json();
      if (data.success && data.ticket) {
        renderTicketCard(data.ticket);
      }
    } catch {
      // ignore
    }
  }

  document.getElementById('open-register-nav')?.addEventListener('click', (e) => {
    if (ROUND_2_PASSES_LOCKED) return handleLockedRound2Click(e.currentTarget);
    openRegisterModal();
  });
  document.getElementById('hero-register-btn')?.addEventListener('click', (e) => {
    if (ROUND_2_PASSES_LOCKED) return handleLockedRound2Click(e.currentTarget);
    openRegisterModal();
  });
  document.getElementById('hackathon-register-btn')?.addEventListener('click', () => handleRound1Register());
  document.querySelectorAll('[data-round1-register]').forEach((btn) => {
    btn.addEventListener('click', () => handleRound1Register());
  });
  document.getElementById('close-register-modal')?.addEventListener('click', closeRegisterModal);
  document.getElementById('close-payment-modal')?.addEventListener('click', closePaymentModal);
  document.getElementById('reg-event-select')?.addEventListener('change', updateCalculatedFee);
  document.getElementById('reg-stay-nights')?.addEventListener('change', updateCalculatedFee);
  document.getElementById('reg-snack-bf')?.addEventListener('change', updateCalculatedFee);
  document.getElementById('reg-lunch-dinner')?.addEventListener('change', updateCalculatedFee);

  document.getElementById('open-lookup-btn')?.addEventListener('click', () => {
    document.getElementById('lookup-modal').classList.remove('hidden');
  });
  document.getElementById('close-lookup-modal')?.addEventListener('click', () => {
    document.getElementById('lookup-modal').classList.add('hidden');
  });

  // Keyboard Accessibility: Escape closes open modals (Checklist #10)
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeRegisterModal();
      closePaymentModal();
      document.getElementById('lookup-modal')?.classList.add('hidden');
    }
  });

  document.querySelectorAll('[data-book-hospitality]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const preset = btn.getAttribute('data-book-hospitality');
      openRegisterModal('hospitality-pass');
      const staySelect = document.getElementById('reg-stay-nights');
      const snackCb = document.getElementById('reg-snack-bf');
      const lunchCb = document.getElementById('reg-lunch-dinner');
      if (preset === '1-night' && staySelect) staySelect.value = '1';
      if (preset === 'snack' && snackCb) snackCb.checked = true;
      if (preset === 'lunch' && lunchCb) lunchCb.checked = true;
      updateCalculatedFee();
    });
  });

  document.getElementById('event-search')?.addEventListener('input', (e) => {
    searchTerm = e.target.value || '';
    renderEvents();
  });

  const positionTrackIndicator = (activeBtn) => {
    const bar = document.getElementById('track-filter-bar');
    const indicator = document.getElementById('track-pill-indicator');
    if (!bar || !indicator || !activeBtn) return;
    const barRect = bar.getBoundingClientRect();
    const btnRect = activeBtn.getBoundingClientRect();
    const offsetX = btnRect.left - barRect.left + bar.scrollLeft;
    const offsetY = btnRect.top - barRect.top;
    indicator.style.width = `${btnRect.width}px`;
    indicator.style.height = `${btnRect.height}px`;
    indicator.style.transform = `translate(${offsetX}px, ${offsetY}px)`;
    indicator.style.opacity = '1';
  };

  const initialTrackPill = document.querySelector('.track-pill.is-active');
  if (initialTrackPill) {
    requestAnimationFrame(() => positionTrackIndicator(initialTrackPill));
  }
  window.addEventListener('resize', () => {
    const current = document.querySelector('.track-pill.is-active');
    if (current) positionTrackIndicator(current);
  });

  document.querySelectorAll('.track-pill').forEach((pill) => {
    pill.addEventListener('click', () => {
      activeTrack = pill.getAttribute('data-track');
      document.querySelectorAll('.track-pill').forEach((p) => {
        p.classList.remove('is-active', 'text-slate-900');
        p.classList.add('text-slate-700');
      });
      pill.classList.remove('text-slate-700');
      pill.classList.add('is-active', 'text-slate-900');
      positionTrackIndicator(pill);
      renderEvents();
    });
  });

  document.querySelectorAll('.day-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      const day = tab.getAttribute('data-day');
      document.querySelectorAll('.day-tab').forEach((t) => {
        t.classList.remove('bg-[#ccff00]', 'font-bold');
        t.classList.add('bg-white', 'text-slate-900');
      });
      tab.classList.remove('bg-white');
      tab.classList.add('bg-[#ccff00]', 'text-slate-900', 'font-bold');
      renderSchedule(day);
    });
  });

  document.querySelectorAll('.pay-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      selectedPayMethod = tab.getAttribute('data-method');
      document.querySelectorAll('.pay-tab').forEach((t) => {
        t.classList.remove('bg-indigo-600', 'text-white', 'font-bold');
        t.classList.add('bg-white', 'text-slate-900');
      });
      tab.classList.remove('bg-white', 'text-slate-900');
      tab.classList.add('bg-indigo-600', 'text-white', 'font-bold');
      const desc = document.getElementById('pay-method-desc');
      if (selectedPayMethod === 'UPI') desc.textContent = 'Instant UPI Intent / VPA: synapse2027@iilm';
      if (selectedPayMethod === 'CARD') desc.textContent = 'Visa / Mastercard / RuPay Gateway Simulator';
      if (selectedPayMethod === 'NETBANKING') desc.textContent = 'IMPS / NEFT / NetBanking Portal Simulator';
    });
  });

  document.getElementById('register-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = document.getElementById('reg-error');
    const submitBtn = e.target.querySelector('button[type="submit"]');
    errBox.classList.add('hidden');
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.dataset.origText = submitBtn.textContent;
      submitBtn.textContent = 'PROCESSING...';
    }

    const fd = new FormData(e.target);
    const ev = allEvents.find((item) => item.id === fd.get('eventId'));
    const payload = {
      fullName: fd.get('fullName'),
      email: fd.get('email'),
      phone: fd.get('phone'),
      college: fd.get('college'),
      studentId: fd.get('studentId'),
      role: fd.get('role'),
      eventId: fd.get('eventId'),
      eventName: ev ? ev.name : '',
      track: ev ? ev.track : 'general',
      amount: ev ? ev.fee : 0,
      teamName: fd.get('teamName'),
      teamMembers: fd.get('teamMembers'),
      stayNights: Number.parseInt(fd.get('stayNights') || '0', 10) || 0,
      snackBreakfast: Boolean(fd.get('snackBreakfast')),
      lunchDinner: Boolean(fd.get('lunchDinner')),
      website: fd.get('website'),
      consentAccepted: Boolean(fd.get('consentAccepted'))
    };

    try {
      const res = await fetch('/api/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        errBox.textContent = data.error || 'Registration failed.';
        errBox.classList.remove('hidden');
        return;
      }
      closeRegisterModal();
      openPaymentModal(data);
    } catch {
      errBox.textContent = 'Network error while submitting registration.';
      errBox.classList.remove('hidden');
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = submitBtn.dataset.origText || 'PROCEED TO PAYMENT →';
      }
    }
  });

  document.getElementById('confirm-payment-btn')?.addEventListener('click', async (e) => {
    if (!pendingCheckout) return;
    const btn = e.currentTarget;
    const errBox = document.getElementById('pay-error');
    errBox.classList.add('hidden');
    const txRef = document.getElementById('pay-tx-ref')?.value || '';
    btn.disabled = true;
    btn.dataset.origText = btn.textContent;
    btn.textContent = 'CONFIRMING...';

    try {
      const res = await fetch('/api/payment/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ticketId: pendingCheckout.ticketId,
          paymentId: pendingCheckout.paymentId,
          paymentMethod: selectedPayMethod,
          transactionRef: txRef
        })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        errBox.textContent = data.error || 'Payment confirmation failed.';
        errBox.classList.remove('hidden');
        return;
      }
      closePaymentModal();
      if (window.SynapseCartoons) window.SynapseCartoons.launchConfetti();
      renderTicketCard(data.ticket, {
        emailSent: data.emailSent,
        emailPreviewUrl: data.emailPreviewUrl
      });
    } catch {
      errBox.textContent = 'Network error while confirming payment.';
      errBox.classList.remove('hidden');
    } finally {
      btn.disabled = false;
      btn.textContent = btn.dataset.origText || 'AUTHORIZE & GENERATE TICKET';
    }
  });

  document.getElementById('lookup-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = document.getElementById('lookup-error');
    errBox.classList.add('hidden');
    const ticketId = document.getElementById('lookup-ticket-input').value.trim().toUpperCase();
    try {
      const res = await fetch(`/api/ticket/${encodeURIComponent(ticketId)}`);
      const data = await res.json();
      if (!res.ok || !data.success) {
        errBox.textContent = data.error || 'Ticket not found.';
        errBox.classList.remove('hidden');
        return;
      }
      document.getElementById('lookup-modal').classList.add('hidden');
      renderTicketCard(data.ticket);
    } catch {
      errBox.textContent = 'Failed to fetch ticket.';
      errBox.classList.remove('hidden');
    }
  });
});
