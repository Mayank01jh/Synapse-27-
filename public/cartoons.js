'use strict';

// Custom SVG Cartoons & Mascots designed for SYNAPSE '27 — VERVE Club, IILM University

const CARTOONS = {
  sprintLogoCircle: `
    <svg viewBox="0 0 100 100" class="w-10 h-10 sm:w-12 sm:h-12 shrink-0 select-none" aria-hidden="true">
      <defs>
        <linearGradient id="sprintLimeGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#d9ff33"/>
          <stop offset="100%" stop-color="#a3e635"/>
        </linearGradient>
      </defs>

      <!-- Crisp Outer Neo-Brutalist Disc -->
      <circle cx="50" cy="50" r="45" fill="#0f172a" stroke="#0f172a" stroke-width="2"/>

      <!-- Precision Rotating Clock Tick Dial -->
      <g class="logo-clock-ring">
        <circle cx="50" cy="50" r="39" fill="none" stroke="#334155" stroke-width="2.5" stroke-dasharray="1.5 4.6"/>
        <!-- Neon Sweep Arc + Clean Arrowhead -->
        <path d="M 50 11 A 39 39 0 1 1 17 70" fill="none" stroke="url(#sprintLimeGrad)" stroke-width="4.5" stroke-linecap="round"/>
        <polygon points="50,5 58,12 48,17" fill="#ccff00"/>
        <!-- Orbiting Neon Spark Dot -->
        <circle cx="17" cy="70" r="3.2" fill="#ccff00"/>
      </g>

      <!-- Counter-Rotating Inner Technical Ring -->
      <g class="logo-inner-arc">
        <circle cx="50" cy="50" r="30.5" fill="none" stroke="#ccff00" stroke-width="1.2" stroke-dasharray="10 6" opacity="0.75"/>
      </g>

      <!-- Inner Core -->
      <circle cx="50" cy="50" r="25" fill="#ffffff" stroke="#ccff00" stroke-width="2"/>
      <text x="50" y="53.5" text-anchor="middle" font-family="Space Grotesk, sans-serif" font-weight="700" font-size="14" letter-spacing="-0.5" fill="#0f172a">360°</text>
      <text x="50" y="64" text-anchor="middle" font-family="JetBrains Mono, monospace" font-weight="700" font-size="5.8" letter-spacing="1.2" fill="#2563eb">SPRINT</text>
    </svg>
  `,

  hackerCoder: `
    <svg viewBox="0 0 280 210" class="w-64 h-48 mx-auto select-none" aria-label="Animated Hacker Coding">
      <!-- Floating Cyber Sparks & Code Chips -->
      <g class="hacker-float-1 font-mono" font-family="JetBrains Mono, monospace" font-weight="bold" font-size="11">
        <rect x="18" y="34" width="44" height="20" rx="3" fill="#0f172a" stroke="#ccff00" stroke-width="2"/>
        <text x="40" y="48" text-anchor="middle" fill="#ccff00">&lt;/&gt;</text>
      </g>
      <g class="hacker-float-2 font-mono" font-family="JetBrains Mono, monospace" font-weight="bold" font-size="11">
        <rect x="216" y="28" width="48" height="20" rx="3" fill="#2563eb" stroke="#0f172a" stroke-width="2"/>
        <text x="240" y="42" text-anchor="middle" fill="#ffffff">0x27</text>
      </g>
      <g class="hacker-float-3 font-mono" font-family="JetBrains Mono, monospace" font-weight="bold" font-size="10">
        <rect x="220" y="96" width="46" height="18" rx="3" fill="#ef4444" stroke="#0f172a" stroke-width="2"/>
        <text x="243" y="108" text-anchor="middle" fill="#ffffff">ROOT</text>
      </g>
      <circle cx="34" cy="96" r="5" fill="#16a34a" stroke="#0f172a" stroke-width="2" class="live-dot"/>

      <!-- Dual Holographic Side Screens -->
      <rect x="34" y="64" width="42" height="54" rx="4" fill="#0f172a" stroke="#2563eb" stroke-width="2.5" opacity="0.92"/>
      <line x1="40" y1="74" x2="68" y2="74" stroke="#ccff00" stroke-width="2.5"/>
      <line x1="40" y1="82" x2="62" y2="82" stroke="#22c55e" stroke-width="2"/>
      <line x1="40" y1="90" x2="70" y2="90" stroke="#38bdf8" stroke-width="2"/>
      <line x1="40" y1="98" x2="56" y2="98" stroke="#ef4444" stroke-width="2"/>
      <line x1="40" y1="106" x2="66" y2="106" stroke="#ccff00" stroke-width="2"/>

      <rect x="204" y="58" width="42" height="54" rx="4" fill="#0f172a" stroke="#16a34a" stroke-width="2.5" opacity="0.92"/>
      <polyline points="210,96 218,86 226,91 236,72 242,76" fill="none" stroke="#ccff00" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
      <line x1="210" y1="68" x2="236" y2="68" stroke="#22c55e" stroke-width="2"/>

      <!-- Hoodie & Head -->
      <path d="M 88 134 C 88 84, 98 30, 140 30 C 182 30, 192 84, 192 134 Z" fill="#1e293b" stroke="#0f172a" stroke-width="4"/>
      <path d="M 102 122 C 102 82, 110 46, 140 46 C 170 46, 178 82, 178 122 Z" fill="#0f172a"/>

      <!-- Cyber Headphones -->
      <rect x="82" y="68" width="12" height="28" rx="4" fill="#ef4444" stroke="#0f172a" stroke-width="3"/>
      <rect x="186" y="68" width="12" height="28" rx="4" fill="#ef4444" stroke="#0f172a" stroke-width="3"/>

      <!-- Face Shadow & Neon Visor -->
      <rect x="112" y="68" width="56" height="22" rx="6" fill="#111827" stroke="#ccff00" stroke-width="2.5"/>
      <g class="hacker-visor-scan">
        <rect x="118" y="74" width="18" height="4" rx="1" fill="#ccff00"/>
        <rect x="140" y="74" width="22" height="4" rx="1" fill="#22c55e"/>
        <rect x="118" y="81" width="28" height="3" rx="1" fill="#38bdf8"/>
        <rect x="150" y="81" width="12" height="3" rx="1" fill="#ef4444"/>
      </g>

      <!-- Shoulders / Hoodie Torso -->
      <path d="M 68 176 Q 76 126 140 126 Q 204 126 212 176 Z" fill="#2563eb" stroke="#0f172a" stroke-width="4"/>
      <line x1="126" y1="128" x2="122" y2="152" stroke="#ccff00" stroke-width="3" stroke-linecap="round"/>
      <line x1="154" y1="128" x2="158" y2="152" stroke="#ccff00" stroke-width="3" stroke-linecap="round"/>

      <!-- Desk -->
      <rect x="44" y="176" width="192" height="12" rx="3" fill="#0f172a"/>

      <!-- Glowing Laptop / Cyberdeck -->
      <polygon points="84,176 94,142 186,142 196,176" fill="#1e293b" stroke="#0f172a" stroke-width="3.5"/>
      <rect x="98" y="146" width="84" height="24" rx="2" fill="#0f172a" stroke="#ccff00" stroke-width="1.8"/>
      <text x="140" y="162" text-anchor="middle" font-family="JetBrains Mono, monospace" font-weight="bold" font-size="11" fill="#ccff00" class="hacker-screen-pulse">360_SPRINT</text>

      <!-- Animated Typing Hands -->
      <g class="hacker-hand-left">
        <rect x="92" y="166" width="24" height="14" rx="6" fill="#f8fafc" stroke="#0f172a" stroke-width="3"/>
      </g>
      <g class="hacker-hand-right">
        <rect x="164" y="166" width="24" height="14" rx="6" fill="#f8fafc" stroke="#0f172a" stroke-width="3"/>
      </g>
    </svg>
  `,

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
      <text x="110" y="146" text-anchor="middle" font-family="JetBrains Mono, monospace" font-weight="bold" font-size="13" fill="#0f172a">360°</text>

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
  document.querySelectorAll('[data-sprint-logo]').forEach((slot) => {
    slot.innerHTML = CARTOONS.sprintLogoCircle;
  });

  const heroSlot = document.getElementById('cartoon-hero-mascot');
  if (heroSlot) heroSlot.innerHTML = CARTOONS.hackerCoder;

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
