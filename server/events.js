'use strict';

const EVENTS = [
  {
    id: 'hospitality-pass',
    name: 'Accommodation & Food Arrangement',
    track: 'general',
    fee: 0,
    feeLabel: '₹400/night • ₹50 / ₹88 Meals',
    format: 'Hostel / Guesthouse & Mess',
    prize: 'On-Campus Stay & Catering',
    venue: 'IILM Hostel / Guesthouse & Café 3',
    reportingTime: '19 Jan 2027, 08:00 AM IST',
    gate: 'Main Gate — Campus Hospitality Desk',
    defaultRole: 'Attendee',
    summary: 'Book on-campus accommodation at ₹400/night along with Snack & Breakfast (₹50) and Lunch & Dinner (₹88) meal arrangements.'
  },
  {
    id: 'prompt-wars',
    name: 'Prompt Wars — Powered by Hack2Skill',
    track: 'software',
    fee: 350,
    feeLabel: '₹350 (1–2) | ₹300/head (3–4)',
    format: 'Solo / Duo / Squad (3–4)',
    prize: '₹10,000 + Hack2Skill Swag',
    venue: 'New Building Classes — Lab 01',
    reportingTime: '19 Jan 2027, 09:00 AM IST',
    gate: 'Main Gate — New Building Wing',
    defaultRole: 'Hacker',
    summary: 'AI-based creative competition where participants use prompt-writing skills to generate innovative outputs, judged on creativity, accuracy, and originality.'
  },
  {
    id: 'ctf-cyberstorm',
    name: 'Capture The Flag (CTF)',
    track: 'software',
    fee: 300,
    feeLabel: '₹300 (1–2) | ₹250/head (3–4)',
    format: 'Duo (1–2) / Squad (3–4)',
    prize: '₹10,000 + Goodies',
    venue: 'New Building Classes — Cyber Lab',
    reportingTime: '19 Jan 2027, 01:00 PM IST',
    gate: 'Main Gate — New Building Wing',
    defaultRole: 'Hacker',
    summary: 'Cybersecurity challenge in which participants solve technical puzzles, identify vulnerabilities, and crack security-related challenges to find hidden flags.'
  },
  {
    id: 'uiux-design',
    name: 'UI/UX Design Competition (PS 1)',
    track: 'cultural',
    fee: 299,
    feeLabel: '₹299 / team',
    format: 'Individual / Duo',
    prize: 'Goodies & Certificates',
    venue: 'New Building Classes — Studio 02',
    reportingTime: '19 Jan 2027, 01:00 PM IST',
    gate: 'Main Gate — New Building Wing',
    defaultRole: 'Attendee',
    summary: 'Parallel Session 1 (PS 1): Showcase creativity by designing user-friendly website or application interfaces, focusing on visual appeal, functionality, and UX.'
  },
  {
    id: 'tech-quiz',
    name: 'Tech Quiz (PS 2)',
    track: 'gaming',
    fee: 199,
    feeLabel: '₹199 / team',
    format: 'Duo (2)',
    prize: 'Goodies & Certificates',
    venue: 'Auditorium',
    reportingTime: '19 Jan 2027, 01:00 PM IST',
    gate: 'Main Gate — Auditorium',
    defaultRole: 'Attendee',
    summary: 'Parallel Session 2 (PS 2): Knowledge-based competition testing understanding of technology, computers, programming, AI, and current tech developments.'
  },
  {
    id: 'treasure-hunt',
    name: 'Tech Treasure Hunt',
    track: 'gaming',
    fee: 250,
    feeLabel: '₹250 / squad',
    format: 'Squad (3–4)',
    prize: '₹10,000 + Goodies',
    venue: 'Lawn Area & Campus Grounds',
    reportingTime: '19 Jan 2027, 06:00 PM IST',
    gate: 'Main Gate — Lawn Area',
    defaultRole: 'Attendee',
    summary: 'Team-based campus hunt where participants solve technical clues, riddles, and challenges to discover hidden locations and complete the hunt.'
  },
  {
    id: 'tech-debate',
    name: 'Tech Debate',
    track: 'cultural',
    fee: 150,
    feeLabel: '₹150 / participant',
    format: 'Individual / Duo',
    prize: 'Goodies & Certificates',
    venue: 'Auditorium',
    reportingTime: '19 Jan 2027, 06:00 PM IST',
    gate: 'Main Gate — Auditorium',
    defaultRole: 'Attendee',
    summary: 'Participants discuss and debate technology-related topics, presenting arguments, sharing perspectives, and demonstrating critical-thinking skills.'
  },
  {
    id: 'hackathon-6h',
    name: '6-Hour Hackathon — Software & Hardware',
    track: 'software',
    fee: 350,
    feeLabel: '₹350 / team',
    format: 'Squad (2–4)',
    prize: '₹20,000 (10K / 5K / 3K + 2K)',
    venue: 'New Building Classes & Auditorium',
    reportingTime: '20 Jan 2027, 09:00 AM IST',
    gate: 'Main Gate — New Building Wing',
    defaultRole: 'Hacker',
    summary: 'Six-hour innovation challenge developing practical software-based applications or hardware-based prototypes for real-world problems.'
  },
  {
    id: 'tech-expo',
    name: 'Tech Expo (Working Models & Prototypes)',
    track: 'robotics',
    fee: 350,
    feeLabel: '₹350 / booth',
    format: 'Team (2–4)',
    prize: 'Goodies & Certificates',
    venue: 'Lawn Area & Café 3 Plaza',
    reportingTime: '20 Jan 2027, 09:00 AM IST',
    gate: 'Main Gate — Lawn Area',
    defaultRole: 'Roboticist',
    summary: 'Exhibition where teams display innovative projects, working hardware/software models, and technological solutions to visitors and judges.'
  },
  {
    id: 'guess-the-gadget',
    name: 'Guess the Gadget',
    track: 'gaming',
    fee: 149,
    feeLabel: '₹149 / team',
    format: 'Individual / Duo',
    prize: 'Goodies & Certificates',
    venue: 'Café 3',
    reportingTime: '20 Jan 2027, 11:00 AM IST',
    gate: 'Main Gate — Café 3',
    defaultRole: 'Attendee',
    summary: 'Interactive technology-based guessing game where participants identify gadgets and electronic devices through images, clues, or features.'
  },
  {
    id: 'tech-workshops',
    name: 'Emerging Tech Workshops',
    track: 'software',
    fee: 150,
    feeLabel: '₹150 / student',
    format: 'Individual',
    prize: 'Goodies + Certificates',
    venue: 'Auditorium',
    reportingTime: '20 Jan 2027, 04:00 PM IST',
    gate: 'Main Gate — Auditorium',
    defaultRole: 'Attendee',
    summary: 'Interactive learning sessions conducted by industry experts introducing emerging technologies, practical applications, and hands-on skills.'
  },
  {
    id: 'innovation-pitching',
    name: 'Innovation Pitching',
    track: 'startup',
    fee: 350,
    feeLabel: '₹350 / team',
    format: 'Team (1–4)',
    prize: '₹15,000 + Certificates',
    venue: 'Auditorium',
    reportingTime: '20 Jan 2027, 04:30 PM IST',
    gate: 'Main Gate — Auditorium',
    defaultRole: 'Pitcher',
    summary: 'Hackathon and startup teams present their ideas, demonstrate solutions, and explain the problem addressed and potential impact before the judging panel.'
  },
  {
    id: 'logo-guessing',
    name: 'Logo Guessing Challenge',
    track: 'gaming',
    fee: 149,
    feeLabel: '₹149 / team',
    format: 'Individual / Duo',
    prize: 'Goodies & Certificates',
    venue: 'Café 3',
    reportingTime: '20 Jan 2027, 05:00 PM IST',
    gate: 'Main Gate — Café 3',
    defaultRole: 'Attendee',
    summary: 'Interactive quiz in which participants identify popular technology companies and brands through their logos, testing tech industry awareness.'
  },
  {
    id: 'jam-session',
    name: 'JAM Session (Just A Minute)',
    track: 'cultural',
    fee: 149,
    feeLabel: '₹149 / student',
    format: 'Individual',
    prize: 'Goodies & Certificates',
    venue: 'Auditorium',
    reportingTime: '20 Jan 2027, 06:00 PM IST',
    gate: 'Main Gate — Auditorium',
    defaultRole: 'Attendee',
    summary: 'Fun and interactive Just A Minute activity where participants speak on randomly assigned tech topics for a limited time, testing spontaneity and confidence.'
  }
];

const EVENT_MAP = new Map(EVENTS.map((e) => [e.id, e]));

function getEventById(eventId) {
  return EVENT_MAP.get(eventId) || null;
}

module.exports = { EVENTS, getEventById };
