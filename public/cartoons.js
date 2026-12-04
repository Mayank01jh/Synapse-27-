'use strict';

// Custom SVG Cartoons & Mascots designed for SYNAPSE '27 — VERVE Club, IILM University

const CARTOONS = {
  synapBot: `
    <svg viewBox="0 0 220 200" class="w-44 h-40 mx-auto cartoon-float select-none" aria-label="SYNAP-BOT Mascot">
      <!-- Antenna -->
      <line x1="110" y1="36" x2="110" y2="14" stroke="#0f172a" stroke-width="4" stroke-linecap="round"/>
      <circle cx="110" cy="12" r="8" fill="#ef4444" stroke="#0f172a" stroke-width="3"/>
      <circle cx="110" cy="12" r="3" fill="#ccff00"/>

      <!-- Floating Sparks -->
      <polygon points="32,42 37,52 48,54 39,61 41,72 32,66 23,72 25,61 16,54 27,52" fill="#ccff00" stroke="#0f172a" stroke-width="2.5" class="cartoon-spin-slow"/>
      <circle cx="188" cy="48" r="7" fill="#2563eb" stroke="#0f172a" stroke-width="2.5"/>
      <rect x="176" y="132" width="14" height="14" rx="2" fill="#16a34a" stroke="#0f172a" stroke-width="2.5" transform="rotate(18 183 139)"/>

      <!-- Ears -->
      <rect x="44" y="64" width="14" height="28" rx="4" fill="#2563eb" stroke="#0f172a" stroke-width="3.5"/>
      <rect x="162" y="64" width="14" height="28" rx="4" fill="#2563eb" stroke="#0f172a" stroke-width="3.5"/>

      <!-- Head -->
      <rect x="56" y="36" width="108" height="74" rx="16" fill="#ffffff" stroke="#0f172a" stroke-width="4"/>
      <!-- Visor -->
      <rect x="68" y="50" width="84" height="34" rx="8" fill="#0f172a"/>
      <!-- Eyes -->
      <g class="cartoon-blink">
        <circle cx="92" cy="67" r="7" fill="#ccff00"/>
        <circle cx="128" cy="67" r="7" fill="#ccff00"/>
        <circle cx="94" cy="65" r="2.2" fill="#ffffff"/>
        <circle cx="130" cy="65" r="2.2" fill="#ffffff"/>
      </g>
      <!-- Smile -->
      <path d="M 94 95 Q 110 105 126 95" fill="none" stroke="#0f172a" stroke-width="3.5" stroke-linecap="round"/>

      <!-- Body -->
      <rect x="68" y="114" width="84" height="58" rx="12" fill="#ccff00" stroke="#0f172a" stroke-width="4"/>
      <!-- Chest Badge -->
      <rect x="86" y="128" width="48" height="26" rx="5" fill="#ffffff" stroke="#0f172a" stroke-width="3"/>
      <text x="110" y="146" text-anchor="middle" font-family="JetBrains Mono, monospace" font-weight="bold" font-size="13" fill="#0f172a">SYN27</text>

      <!-- Waving Left Arm -->
      <g class="cartoon-wave">
        <path d="M 68 128 Q 36 112 34 86" fill="none" stroke="#0f172a" stroke-width="5" stroke-linecap="round"/>
        <circle cx="34" cy="84" r="9" fill="#ef4444" stroke="#0f172a" stroke-width="3"/>
      </g>
      <!-- Right Arm holding lightning bolt -->
      <path d="M 152 128 Q 182 134 184 156" fill="none" stroke="#0f172a" stroke-width="5" stroke-linecap="round"/>
      <circle cx="184" cy="158" r="8" fill="#16a34a" stroke="#0f172a" stroke-width="3"/>

      <!-- Feet -->
      <rect x="78" y="172" width="22" height="14" rx="4" fill="#2563eb" stroke="#0f172a" stroke-width="3"/>
      <rect x="120" y="172" width="22" height="14" rx="4" fill="#ef4444" stroke="#0f172a" stroke-width="3"/>
    </svg>
  `,

  coderFox: `
    <svg viewBox="0 0 120 100" class="w-24 h-20 cartoon-wiggle" aria-label="Coder Character">
      <!-- Hood / Ears -->
      <polygon points="24,38 34,12 52,28" fill="#ef4444" stroke="#0f172a" stroke-width="3"/>
      <polygon points="96,38 86,12 68,28" fill="#ef4444" stroke="#0f172a" stroke-width="3"/>
      <circle cx="60" cy="48" r="28" fill="#ffffff" stroke="#0f172a" stroke-width="3.5"/>
      <!-- Glasses -->
      <rect x="38" y="38" width="18" height="13" rx="3" fill="#ccff00" stroke="#0f172a" stroke-width="2.5"/>
      <rect x="64" y="38" width="18" height="13" rx="3" fill="#2563eb" stroke="#0f172a" stroke-width="2.5"/>
      <line x1="56" y1="44" x2="64" y2="44" stroke="#0f172a" stroke-width="2.5"/>
      <!-- Laptop -->
      <rect x="30" y="68" width="60" height="22" rx="4" fill="#16a34a" stroke="#0f172a" stroke-width="3"/>
      <text x="60" y="83" text-anchor="middle" font-family="JetBrains Mono, monospace" font-weight="bold" font-size="11" fill="#ffffff">&lt;/&gt;</text>
    </svg>
  `,

  roboWheel: `
    <svg viewBox="0 0 120 100" class="w-24 h-20 cartoon-wiggle" aria-label="Hardware Bot">
      <line x1="60" y1="22" x2="60" y2="8" stroke="#0f172a" stroke-width="3"/>
      <circle cx="60" cy="8" r="5" fill="#ccff00" stroke="#0f172a" stroke-width="2.5"/>
      <rect x="28" y="22" width="64" height="44" rx="8" fill="#2563eb" stroke="#0f172a" stroke-width="3.5"/>
      <rect x="38" y="32" width="44" height="18" rx="4" fill="#0f172a"/>
      <circle cx="50" cy="41" r="4" fill="#ccff00"/>
      <circle cx="70" cy="41" r="4" fill="#ef4444"/>
      <!-- Wheels -->
      <circle cx="40" cy="76" r="11" fill="#16a34a" stroke="#0f172a" stroke-width="3"/>
      <circle cx="80" cy="76" r="11" fill="#16a34a" stroke="#0f172a" stroke-width="3"/>
      <circle cx="40" cy="76" r="4" fill="#ffffff"/>
      <circle cx="80" cy="76" r="4" fill="#ffffff"/>
    </svg>
  `,

  trophyMascot: `
    <svg viewBox="0 0 120 100" class="w-24 h-20 cartoon-wiggle" aria-label="Trophy Mascot">
      <path d="M 32 22 L 88 22 L 80 56 Q 60 70 40 56 Z" fill="#ccff00" stroke="#0f172a" stroke-width="3.5"/>
      <path d="M 32 28 Q 16 28 18 42 Q 20 50 35 48" fill="none" stroke="#0f172a" stroke-width="3"/>
      <path d="M 88 28 Q 104 28 102 42 Q 100 50 85 48" fill="none" stroke="#0f172a" stroke-width="3"/>
      <circle cx="52" cy="38" r="3.5" fill="#0f172a"/>
      <circle cx="68" cy="38" r="3.5" fill="#0f172a"/>
      <path d="M 53 47 Q 60 53 67 47" fill="none" stroke="#0f172a" stroke-width="2.5" stroke-linecap="round"/>
      <rect x="53" y="62" width="14" height="14" fill="#2563eb" stroke="#0f172a" stroke-width="3"/>
      <rect x="38" y="76" width="44" height="12" rx="3" fill="#ef4444" stroke="#0f172a" stroke-width="3"/>
    </svg>
  `
};

function mountCartoons() {
  const heroSlot = document.getElementById('cartoon-hero-mascot');
  if (heroSlot) heroSlot.innerHTML = CARTOONS.synapBot;

  const day1Slot = document.getElementById('cartoon-day1');
  if (day1Slot) day1Slot.innerHTML = CARTOONS.coderFox;

  const day2Slot = document.getElementById('cartoon-day2');
  if (day2Slot) day2Slot.innerHTML = CARTOONS.roboWheel;

  const trophySlot = document.getElementById('cartoon-trophy');
  if (trophySlot) trophySlot.innerHTML = CARTOONS.trophyMascot;
}

function launchConfetti() {
  const colors = ['#ccff00', '#2563eb', '#ef4444', '#16a34a'];
  const container = document.createElement('div');
  container.className = 'fixed inset-0 pointer-events-none z-50 overflow-hidden';
  document.body.appendChild(container);

  for (let i = 0; i < 42; i++) {
    const piece = document.createElement('div');
    piece.className = 'confetti-piece';
    piece.style.left = `${Math.random() * 100}%`;
    piece.style.backgroundColor = colors[i % colors.length];
    piece.style.animationDelay = `${Math.random() * 0.4}s`;
    piece.style.transform = `rotate(${Math.random() * 360}deg)`;
    container.appendChild(piece);
  }

  setTimeout(() => container.remove(), 2600);
}

window.SynapseCartoons = { CARTOONS, mountCartoons, launchConfetti };
