# SYNAPSE 2027 — Flagship Tech Fest Web & Registration Platform

> **Initiated by:** VERVE Club, IILM University, Gurugram  
> **Stack:** Node.js (Express) · MongoDB (Full Registrations, Payments, Check-ins, Audit Logs) · PostgreSQL (Minimal Roster: Name, Date, Contact, College/University) · Nodemailer · QRCode · Tailwind CSS

## Features

- **Cyber-Editorial Portal (`/`)**: Three.js 3D kinetic wireframe octagon hero, live telemetry, 17 filterable events across 5 tracks (Software, Robotics, Startup, Cultural, Gaming) + General Pass, 48-hour schedule, arenas, FAQs, and campus directions.
- **Registration & Payment Engine**: Student & squad registration (`POST /api/register`), simulated UPI / Card / NetBanking & Free Pass checkout (`POST /api/payment/confirm`) with idempotency.
- **Holographic QR Passes & Automated Email**: Generates `SYN27-XXXXXXXX` passes with embedded QR codes, printable pass view (`/#ticket`), and automated HTML emails via Nodemailer (Ethereal preview in dev, SMTP in prod).
- **Organizer Admin Dashboard (`/admin.html` or `/admin`)**: Live registration stats, revenue, track breakdown, search/filter, and CSV export.
- **Gate Check-in Scanner (`/verify.html` or `/verify`)**: Camera QR scanner + manual Ticket ID lookup with duplicate-entry prevention.
- **Security Hardening**: Helmet CSP/headers, multi-tier `express-rate-limit`, 16KB body cap, XSS angle-bracket sanitization, parameterized `node:sqlite` queries with WAL + foreign keys, and dotfile denial.

## Quick Start

```bash
cp .env.example .env
npm install
npm start
```

Open `http://127.0.0.1:3000` in your browser.

## Run Verification Suite

```bash
node test-suite.js
```
