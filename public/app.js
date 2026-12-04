'use strict';

let allEvents = [];
let activeTrack = 'all';
let searchTerm = '';
let pendingCheckout = null;
let selectedPayMethod = 'UPI';

const SCHEDULE_DATA = {
  day1: [
    { time: '8:00 AM – 9:00 AM', stage: 'Main Gate & Auditorium', title: 'Registration, Event IDs, Lamp Lighting & Ganesh Vandana', tag: 'OPENING' },
    { time: '9:00 AM – 2:00 PM', stage: 'New Building Lab 01', title: 'Prompt Wars — Powered by Hack2Skill (Win ₹10K)', tag: 'AI' },
    { time: '2:00 PM – 3:00 PM', stage: 'Café 3 & Lawn', title: 'Lunch Break', tag: 'BREAK' },
    { time: '1:00 PM – 4:30 PM', stage: 'New Building Cyber Lab', title: 'Capture The Flag (CTF) Cybersecurity Challenge', tag: 'SECURITY' },
    { time: 'PS 1 • Parallel', stage: 'New Building Studio 02', title: 'UI/UX Design Competition (Goodies & Certificates)', tag: 'PS 1' },
    { time: 'PS 2 • Parallel', stage: 'Auditorium', title: 'Tech Quiz — Computers, Programming & AI (Goodies)', tag: 'PS 2' },
    { time: '6:00 PM – 7:30 PM', stage: 'Lawn & Auditorium', title: 'Treasure Hunt & Tech Debate', tag: 'EVENING' },
    { time: '7:30 PM onwards', stage: 'Auditorium', title: 'Day 1 Closing & Innovator Networking', tag: 'CLOSING' }
  ],
  day2: [
    { time: '8:00 AM – 9:00 AM', stage: 'Main Gate & Auditorium', title: 'Day 2 Registration & Welcome Briefing', tag: 'OPENING' },
    { time: '9:00 AM – 3:00 PM', stage: 'New Building & Auditorium', title: '6-Hour Hackathon — Software & Hardware (₹20K Pool)', tag: 'HACKATHON' },
    { time: '9:00 AM – 3:00 PM', stage: 'Lawn Area & Café 3', title: 'Tech Expo & Guess the Gadget', tag: 'EXPO' },
    { time: '3:00 PM – 4:00 PM', stage: 'Café 3', title: 'Break & Refreshments', tag: 'BREAK' },
    { time: '4:00 PM – 5:30 PM', stage: 'Auditorium & Café 3', title: 'Workshops (+ Goodies + Certificates), Innovation Pitching & Logo Guessing', tag: 'WORKSHOPS' },
    { time: '6:00 PM – 8:00 PM', stage: 'Auditorium', title: 'JAM Session, Prize Distribution & Closing Ceremony', tag: 'FINALE' }
  ]
};

function initCountdown() {
  const daysEl = document.getElementById('cd-days');
  const hoursEl = document.getElementById('cd-hours');
  const minsEl = document.getElementById('cd-mins');
  const secsEl = document.getElementById('cd-secs');
  if (!daysEl || !hoursEl || !minsEl || !secsEl) return;

  const target = new Date('2027-01-19T08:00:00+05:30').getTime();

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
    { key: 'software', title: 'AI, Cybersecurity & Hackathon', card: 'card-blue', badge: 'bg-[#2563eb] text-white border-slate-900', prize: 'text-[#2563eb]', btn: 'hover:bg-[#2563eb] hover:text-white' },
    { key: 'robotics', title: 'Hardware & Tech Expo', card: 'card-green', badge: 'bg-[#16a34a] text-white border-slate-900', prize: 'text-[#16a34a]', btn: 'hover:bg-[#16a34a] hover:text-white' },
    { key: 'startup', title: 'Innovation Pitching', card: 'card-red', badge: 'bg-[#ef4444] text-white border-slate-900', prize: 'text-[#ef4444]', btn: 'hover:bg-[#ef4444] hover:text-white' },
    { key: 'cultural', title: 'UI/UX, Debate & JAM', card: '', badge: 'bg-[#ccff00] text-slate-900 border-slate-900', prize: 'text-slate-900', btn: 'hover:bg-[#ccff00] hover:text-slate-900' },
    { key: 'gaming', title: 'Quiz, Gadgets & Treasure Hunt', card: 'card-blue', badge: 'bg-[#2563eb] text-white border-slate-900', prize: 'text-[#2563eb]', btn: 'hover:bg-[#2563eb] hover:text-white' }
  ];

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
              .map(
                (ev) => `
              <div class="brutal-card ${meta.card} p-6 flex flex-col justify-between">
                <div>
                  <div class="flex items-center justify-between gap-2 font-mono text-xs mb-3">
                    <span class="px-2 py-0.5 border font-bold uppercase ${meta.badge}">${escapeHtml(ev.track)}</span>
                    <span class="px-2 py-0.5 bg-slate-100 border border-slate-900 text-slate-900 font-bold">${escapeHtml(ev.feeLabel)}</span>
                  </div>
                  <h4 class="text-xl font-bold leading-snug text-slate-900">${escapeHtml(ev.name)}</h4>
                  <p class="text-sm text-slate-600 mt-2">${escapeHtml(ev.summary)}</p>
                  <div class="mt-4 pt-4 border-t border-slate-200 font-mono text-xs space-y-1 text-slate-700">
                    <div>FORMAT: <span class="text-slate-900 font-semibold">${escapeHtml(ev.format)}</span></div>
                    <div>PRIZE: <span class="${meta.prize} font-bold">${escapeHtml(ev.prize)}</span></div>
                    <div>VENUE: <span class="text-slate-900 font-semibold">${escapeHtml(ev.venue)}</span></div>
                  </div>
                </div>
                <button data-register-event="${escapeHtml(ev.id)}" class="mt-5 w-full brutal-btn-outline ${meta.btn} py-2.5 text-xs font-mono">
                  REGISTER FOR EVENT →
                </button>
              </div>
            `
              )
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
      return `
      <div class="p-4 bg-white border-2 border-slate-900 ${c.shadow} flex items-start justify-between gap-4">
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
        <div class="font-mono text-xs font-bold text-indigo-700 tracking-widest">SYNAPSE '27 // VERVE CLUB IILM UNIVERSITY</div>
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
      <span>Site by Mayank</span>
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

document.addEventListener('DOMContentLoaded', async () => {
  if (window.SynapseCartoons) window.SynapseCartoons.mountCartoons();
  initCountdown();
  observeReveals();
  await loadEvents();
  renderSchedule('day1');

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

  document.getElementById('open-register-nav')?.addEventListener('click', () => openRegisterModal());
  document.getElementById('hero-register-btn')?.addEventListener('click', () => openRegisterModal());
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

  document.querySelectorAll('.track-pill').forEach((pill) => {
    pill.addEventListener('click', () => {
      activeTrack = pill.getAttribute('data-track');
      document.querySelectorAll('.track-pill').forEach((p) => {
        p.classList.remove('bg-[#ccff00]', 'font-bold');
        p.classList.add('bg-white', 'text-slate-900');
      });
      pill.classList.remove('bg-white');
      pill.classList.add('bg-[#ccff00]', 'text-slate-900', 'font-bold');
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
    errBox.classList.add('hidden');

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
      lunchDinner: Boolean(fd.get('lunchDinner'))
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
    }
  });

  document.getElementById('confirm-payment-btn')?.addEventListener('click', async () => {
    if (!pendingCheckout) return;
    const errBox = document.getElementById('pay-error');
    errBox.classList.add('hidden');
    const txRef = document.getElementById('pay-tx-ref')?.value || '';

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
