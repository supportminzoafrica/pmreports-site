/* Starting plan for Minzo Health, built from:
   - "Minzo Health — Team reference document" (30 Nov 2026) — the source of truth where documents disagree
   - "Minzo Africa — Team Submissions Compilation" (24 Nov 2026) — proposals, owners, tools, data plan
   Owners and weeks are suggestions: reassign or re-date anything in the app. */
(function () {
  const team = [
    { id: 'm_pm',  name: 'Project coordinator', role: 'Project coordinator (PM)',          tz: 'Africa/Nairobi' },
    { id: 'm_ux',  name: 'UI/UX designer', role: 'UI/UX designer',                    tz: 'Africa/Lagos' },
    { id: 'm_ux2', name: 'Product designer', role: 'Product designer',                  tz: 'Africa/Lagos' },
    { id: 'm_fs1', name: 'Full-stack dev A', role: 'Full-stack developer',              tz: 'Africa/Lagos' },
    { id: 'm_fs2', name: 'Full-stack dev B', role: 'Full-stack developer',              tz: 'Africa/Lagos' },
    { id: 'm_ai',  name: 'AI engineer', role: 'AI engineer & full-stack developer', tz: 'Africa/Accra' }
  ];

  const repos = [
    { id: 'r_app', name: 'Minzo web app (Group 1 base)', url: '', kind: 'github', note: 'Next.js + Tailwind + Supabase + Leaflet/OSM' },
    { id: 'r_ai', name: 'Minzo AI service', url: '', kind: 'github', note: 'Python FastAPI + LangChain, pgvector' },
    { id: 'r_figma', name: 'Figma designs', url: '', kind: 'figma', note: 'Figma Pro' },
    { id: 'r_pm', name: 'PM Reports (this tool)', url: 'https://github.com/Issimonmutunga/pmreports', kind: 'github', note: 'Reports can be committed here' }
  ];

  const workstreams = [
    { id: 'ws_plan', name: 'Planning & coordination', color: '#4d5f8f', leads: ['m_pm'], ownerLabel: 'Project coordinator', repo: 'r_pm',
      desc: 'Confirmed requirements, task board, check-ins, risk log' },
    { id: 'ws_design', name: 'Design', color: '#a65a72', leads: ['m_ux', 'm_ux2'], ownerLabel: 'UI/UX designers', repo: 'r_figma',
      desc: 'Wireframes and Figma screens, brand kit' },
    { id: 'ws_data', name: 'Data', color: '#b5862f', leads: ['m_pm', 'team'], ownerLabel: 'Project coordinator or the whole team', repo: 'r_app',
      desc: 'Check the incoming dataset, clean it if needed, import script, completeness report' },
    { id: 'ws_dev', name: 'Back end & front end', color: '#3d7596', leads: ['m_fs1', 'm_fs2', 'm_ai'], ownerLabel: '2 full-stack developers + 1 full-stack/AI engineer', repo: 'r_app',
      desc: 'Database, accounts, views and roles, listings, search, reviews and ratings, messaging, admin, and all screens in section 13' },
    { id: 'ws_ai', name: 'AI features', color: '#73609a', leads: ['m_ai'], ownerLabel: 'Full-stack/AI engineer', repo: 'r_ai',
      desc: 'Liberian AI assistant and natural-language search with OpenAI' },
    { id: 'ws_qa', name: 'QA & launch', color: '#5b8a5f', leads: ['team', 'm_fs2'], ownerLabel: 'Whole team', repo: 'r_app',
      desc: 'Test checklist, security checks, deployment, demo' }
  ];

  const phases = [
    { id: 'mvp', name: 'MVP', when: 'In production within 2 months', desc: 'Everything in section 5 of the team reference' },
    { id: 'next', name: 'Next phase', when: 'The following 3 months', desc: 'Section 7, plus team proposals not in the MVP' },
    { id: 'later', name: 'Later stage', when: 'After the next phase', desc: 'Section 8, including expansion beyond health' }
  ];

  // Each row: [title, workstream, owner, week (from kickoff; 0 = no date), priority, notes]
  // Grouped as { phase, section, rows }.
  const S1 = 'Team reference §';
  const groups = [
    { phase: 'mvp', section: 'Kick-off & coordination', rows: [
      ['Confirm MVP requirements with Minzo leadership', 'ws_plan', 'm_pm', 1, 'high', 'Team reference §1–5 is the source of truth. Get sign-off on scope.'],
      ['Agree the stand-up schedule (Friday 8–10 pm EAT; Monday time by poll)', 'ws_plan', 'm_pm', 1, 'med', 'Monday option A: evening (same as Friday). Option B: morning, 9–11 am WAT (outside the AI engineer’s hours).'],
      ['Set up tool accounts (GitHub, Figma, Google Workspace, WhatsApp group)', 'ws_plan', 'm_pm', 1, 'med', 'Cheapest first: GitHub Free, Figma Starter/Pro for designers, Google free tier.'],
      ['Set up the task board and link the repositories', 'ws_plan', 'm_pm', 1, 'med', 'Add repo links in Settings → Repositories so tasks can link to issues and PRs.'],
      ['Get answers to the open questions (§16)', 'ws_plan', 'm_pm', 2, 'high', 'See Decisions → Open questions.'],
      ['Confirm success-measure targets with Minzo (§2)', 'ws_plan', 'm_pm', 2, 'med', 'Facilities listed, field completeness, map coordinates, search speed, review queue age.'],
      ['Confirm the sponsor and budget', 'ws_plan', 'm_pm', 2, 'high', ''],
      ['Run stand-ups and log check-ins', 'ws_plan', 'm_pm', 9, 'med', 'Short check-in at the start of each session, demo at the end.'],
      ['Keep the risk log up to date', 'ws_plan', 'm_pm', 9, 'med', ''],
      ['Agree a permanent name for the AI assistant', 'ws_plan', 'm_pm', 3, 'low', '“Ada” appears in the Group 3 (MinzoHD) demo; not confirmed.']
    ] },
    { phase: 'mvp', section: 'Design system & brand', rows: [
      ['Agree one brand token set (reconcile #0b4468, #163B65, #0F172A)', 'ws_design', 'm_ux', 1, 'high', 'Keep #59a678 green (or an emerald) as the Minzo Health accent; each future vertical gets its own accent.'],
      ['User flows and information architecture', 'ws_design', 'm_ux', 1, 'high', ''],
      ['Brand kit (logo, colours, typography)', 'ws_design', 'm_ux2', 2, 'med', 'Master brand Minzo Africa; sub-brand Minzo Health.'],
      ['Design system: colour and status tokens, type scale, spacing, breakpoints', 'ws_design', 'm_ux', 2, 'med', ''],
      ['Components: buttons, forms, search and filters, facility cards, badges', 'ws_design', 'm_ux', 3, 'med', 'Verification and emergency badges included.'],
      ['Mobile bottom navigation (Explore, Directory, Emergency, Saved, Account)', 'ws_design', 'm_ux', 2, 'med', 'Desktop adapts the same information architecture.'],
      ['Verification badges, tooltips and last-updated display', 'ws_design', 'm_ux', 3, 'med', 'Never imply identity verification equals clinical quality.'],
      ['Empty, loading, error, offline and permission-denied states', 'ws_design', 'm_ux', 4, 'med', ''],
      ['English and French layouts (room for longer French text)', 'ws_design', 'm_ux2', 5, 'med', ''],
      ['Light and dark mode with accessible contrast', 'ws_design', 'm_ux2', 5, 'low', ''],
      ['Research: how people find clinics today (validate §4.7 questions)', 'ws_design', 'm_ux', 2, 'low', 'Outside Monrovia especially; contact preferences; landmarks; devices and networks.']
    ] },
    { phase: 'mvp', section: 'Screens (section 13)', rows: [
      ['Wireframes for all 11 screens', 'ws_design', 'm_ux', 2, 'high', ''],
      ['Screen 1: Home page (search, autocomplete, voice, categories, nearby)', 'ws_design', 'm_ux2', 3, 'high', ''],
      ['Screen 2: Search results (filters, near me, emergency switch)', 'ws_design', 'm_ux', 3, 'high', ''],
      ['Screen 3: Facility or pharmacy profile', 'ws_design', 'm_ux', 3, 'high', 'Details, badge, rating, reviews, contact, directions, share, save.'],
      ['Screen 4: Practitioner profile (rate card, affiliated facility)', 'ws_design', 'm_ux2', 4, 'med', ''],
      ['Screen 5: Write a review (stars, text, anonymous option)', 'ws_design', 'm_ux2', 4, 'med', ''],
      ['Screen 6: Messages (inbox and conversation)', 'ws_design', 'm_ux2', 4, 'med', ''],
      ['Screen 7: AI assistant chat', 'ws_design', 'm_ux', 4, 'med', 'Source-aware answers, “contact staff” action, consent notices.'],
      ['Screen 8: Sign-up and login (choice of view, view switcher)', 'ws_design', 'm_ux2', 3, 'high', '“I’m looking for care” or “I own/manage a healthcare business”.'],
      ['Screen 9: Practitioner and business dashboards', 'ws_design', 'm_ux', 5, 'med', ''],
      ['Screen 10: Admin console (approval queue, reports, moderation)', 'ws_design', 'm_ux', 5, 'med', ''],
      ['Screen 11: User profile (details, saved providers)', 'ws_design', 'm_ux2', 5, 'low', ''],
      ['Facility claiming journey (eligibility, document checklist, upload states)', 'ws_design', 'm_ux', 4, 'med', 'From Group 3.'],
      ['About Minzo and How Minzo Works pages', 'ws_design', 'm_ux2', 5, 'low', 'Search for care → Explore details → Connect → Get care.'],
      ['Clickable prototype for review', 'ws_design', 'm_ux', 5, 'med', ''],
      ['Handoff annotations for developers', 'ws_design', 'm_ux', 5, 'med', ''],
      ['Design QA against the built product', 'ws_design', 'm_ux', 8, 'med', '']
    ] },
    { phase: 'mvp', section: 'Data', rows: [
      ['Get the Minzo dataset and Ministry of Health facility list', 'ws_data', 'm_pm', 1, 'high', 'Confirm the format and what MOH will provide (open question).'],
      ['Check the incoming dataset (fields, gaps, duplicates)', 'ws_data', 'm_pm', 2, 'high', 'Record what is missing rather than guessing.'],
      ['Pull open data (Healthsites/HDX, GRID3, UK list, Overture Places)', 'ws_data', 'm_ux2', 2, 'med', 'Record each source’s licence; OSM data is ODbL share-alike. Imported records are never shown as verified.'],
      ['Clean and de-duplicate facilities (match by name, type and distance)', 'ws_data', 'team', 3, 'med', ''],
      ['Standardise facility types, the 15 counties, towns and landmarks', 'ws_data', 'm_ux2', 3, 'med', ''],
      ['Geocode facilities without map coordinates', 'ws_data', 'm_fs1', 3, 'med', 'Target: 90% or more with coordinates.'],
      ['Write the import script (Unverified, with source and Minzo ID)', 'ws_data', 'm_fs1', 3, 'high', 'Store vertical, category, country and county from day one. Keep the Overture ID alongside the Minzo ID.'],
      ['Data completeness report by field', 'ws_data', 'm_pm', 4, 'high', 'Target: 90%+ of listings with name, address and phone.'],
      ['Confirm consent to publish staff names and phone numbers', 'ws_data', 'm_pm', 3, 'high', 'Check Liberia’s Data Protection Act with legal counsel.']
    ] },
    { phase: 'mvp', section: 'Platform foundation', rows: [
      ['Confirm the tech stack and how the AI service connects to the backend', 'ws_dev', 'm_fs1', 1, 'high', 'Group 1 is Next.js + Supabase; the AI service is FastAPI + LangChain; Group 3 shows Node/Express.'],
      ['Set up the repository, README and branch workflow', 'ws_dev', 'm_fs1', 1, 'med', 'Deliverable: source code in one repository with a README.'],
      ['Set up the VPS: Docker, PostgreSQL + PostGIS + pgvector, reverse proxy', 'ws_dev', 'm_fs2', 1, 'high', 'Check the VPS has enough memory for app, database and AI service.'],
      ['Get the Group 1 MVP running on the VPS', 'ws_dev', 'm_fs2', 2, 'high', ''],
      ['Database schema (users, businesses, practitioners, reviews, messages, audit log)', 'ws_dev', 'm_fs1', 2, 'high', 'See team reference §9 core data model.'],
      ['Private, encrypted file storage for documents and photos', 'ws_dev', 'm_fs1', 5, 'med', 'Private for documents, public for photos.']
    ] },
    { phase: 'mvp', section: 'Accounts & roles', rows: [
      ['Sign-up and login by email or phone, with verification and password reset', 'ws_dev', 'm_fs2', 3, 'high', 'Salted password hashes, session expiry, rate-limited login.'],
      ['Choose a view at sign-up and switch views without logging out', 'ws_dev', 'm_fs2', 4, 'high', 'Public user, practitioner, business. One account.'],
      ['Role checks enforced on the server for every action', 'ws_dev', 'm_fs2', 4, 'high', 'Switching views never grants another view’s rights.'],
      ['Account management (details, security, deactivate or delete)', 'ws_dev', 'm_fs2', 6, 'med', ''],
      ['Two-step verification for admins (offered to practitioners and businesses)', 'ws_dev', 'm_fs2', 6, 'med', '']
    ] },
    { phase: 'mvp', section: 'Search & discovery', rows: [
      ['Keyword search across facilities, practitioners and pharmacies', 'ws_dev', 'm_fs1', 3, 'high', 'Relevance-based default ranking: in Liberia, verified, open now, exact service, close by.'],
      ['Home page: search bar, popular categories, top-rated or nearby', 'ws_dev', 'm_fs1', 4, 'high', ''],
      ['Search autocomplete (names, services, places, misspellings)', 'ws_dev', 'm_fs1', 4, 'med', ''],
      ['Search scope (facilities, practitioners or both) and search by service', 'ws_dev', 'm_fs1', 4, 'med', 'Ultrasound, dental care, eye tests, maternity care, laboratory tests…'],
      ['Result cards with stars, review count, distance and badge', 'ws_dev', 'm_fs1', 4, 'med', ''],
      ['Near me with manual location entry as fallback', 'ws_dev', 'm_fs1', 5, 'high', ''],
      ['Filters: category, county → city/town, rating, distance, open now, verified', 'ws_dev', 'm_fs1', 5, 'med', 'County-to-city cascading selection from Group 4.'],
      ['Voice search (speech-to-text)', 'ws_dev', 'm_ai', 6, 'med', '']
    ] },
    { phase: 'mvp', section: 'Profiles & contact', rows: [
      ['Facility and pharmacy profile page', 'ws_dev', 'm_ai', 4, 'high', 'Type, services, hours, phones, website, owner, head nurse, doctors, badge, last-verified date, reviews.'],
      ['Tap-to-call, WhatsApp, directions and website buttons', 'ws_dev', 'm_fs2', 4, 'high', ''],
      ['Practitioner profile (rate card; personal contacts stay hidden)', 'ws_dev', 'm_ai', 5, 'med', ''],
      ['Show last-updated and last-verified dates on profiles', 'ws_dev', 'm_ai', 5, 'med', ''],
      ['Share a provider (location, contacts, services)', 'ws_dev', 'm_fs2', 5, 'low', ''],
      ['Facility affiliation (practitioner requests, facility approves, and the reverse)', 'ws_dev', 'm_ai', 6, 'med', ''],
      ['External booking link where a facility has one', 'ws_dev', 'm_ai', 6, 'low', ''],
      ['Saved providers', 'ws_dev', 'm_ai', 6, 'med', ''],
      ['Report wrong information (phone, address, services, hours)', 'ws_dev', 'm_ai', 6, 'med', 'Goes to the admin queue.'],
      ['Contact Minzo form', 'ws_dev', 'm_ai', 7, 'low', '']
    ] },
    { phase: 'mvp', section: 'Messaging', rows: [
      ['Confidential messaging: inbox and conversations', 'ws_dev', 'm_fs2', 5, 'high', 'Between public users, practitioners and businesses.'],
      ['Encrypt messages in transit and at rest; only the two parties can read them', 'ws_dev', 'm_fs2', 5, 'high', ''],
      ['Practitioners choose whether to accept messages', 'ws_dev', 'm_fs2', 6, 'med', 'Personal phone and email stay hidden.'],
      ['Email or SMS alerts for new messages', 'ws_dev', 'm_fs2', 6, 'med', 'SMS via Twilio or Orange (Africa’s Talking does not list Liberia).'],
      ['Block or report a sender; logged admin access to reported conversations', 'ws_dev', 'm_fs2', 7, 'med', '']
    ] },
    { phase: 'mvp', section: 'Reviews & ratings', rows: [
      ['Post a 1–5 star review with text', 'ws_dev', 'm_fs2', 5, 'high', 'Signed-in users; public accounts are approved automatically.'],
      ['Named or anonymous reviews (identity visible to admins only)', 'ws_dev', 'm_fs2', 5, 'high', ''],
      ['One active review per user per provider; edit or delete own review', 'ws_dev', 'm_fs2', 5, 'med', ''],
      ['Rating = average of the last 2 years, recalculated on every change', 'ws_dev', 'm_fs2', 6, 'high', 'Show “No recent reviews” instead of zero.'],
      ['Daily job to archive reviews older than 2 years', 'ws_dev', 'm_fs2', 7, 'med', 'Archive vs remove is an open question.'],
      ['Spam limits on reviews and messages', 'ws_dev', 'm_fs2', 7, 'med', '']
    ] },
    { phase: 'mvp', section: 'Practitioner & business tools', rows: [
      ['Practitioner registration with licence details and verification status', 'ws_dev', 'm_fs1', 6, 'high', ''],
      ['Facility and pharmacy registration with document and premises uploads', 'ws_dev', 'm_fs1', 6, 'high', 'Separate verification for identity, premises and services.'],
      ['Claim a pre-loaded listing instead of creating a duplicate', 'ws_dev', 'm_fs1', 6, 'high', ''],
      ['Business dashboard: profile, services, hours, photos, verification status', 'ws_dev', 'm_fs1', 7, 'med', '']
    ] },
    { phase: 'mvp', section: 'Admin console', rows: [
      ['Admin dashboard (users, facilities, practitioners, claims, reports)', 'ws_dev', 'm_fs1', 6, 'med', ''],
      ['Approval queue for claims, licences, documents and profile changes', 'ws_dev', 'm_fs1', 6, 'high', 'Target: registrations reviewed within 2 working days.'],
      ['Listing management, including bulk Excel import', 'ws_dev', 'm_fs1', 7, 'med', ''],
      ['Review moderation (every edit or deletion logged)', 'ws_dev', 'm_fs1', 7, 'med', ''],
      ['Resolve user reports of wrong information', 'ws_dev', 'm_fs1', 7, 'med', ''],
      ['Users and access: accounts, roles, badges, admin access', 'ws_dev', 'm_fs1', 7, 'med', ''],
      ['Audit history of every change, claim and admin action', 'ws_dev', 'm_fs1', 7, 'high', '']
    ] },
    { phase: 'mvp', section: 'Emergency search', rows: [
      ['Emergency switch inside search', 'ws_dev', 'm_ai', 6, 'high', ''],
      ['Emergency: ask for location (or manual entry) and a description', 'ws_dev', 'm_ai', 6, 'med', ''],
      ['Emergency results: nearby suitable facilities first, with direct calling', 'ws_dev', 'm_ai', 6, 'high', 'Never assume a facility can handle emergencies without a reliable source.'],
      ['Alert participating providers (with consent) and show accept/decline status', 'ws_dev', 'm_ai', 7, 'med', 'Which providers take part is an open question.']
    ] },
    { phase: 'mvp', section: 'General', rows: [
      ['English / French language switch on every page', 'ws_dev', 'm_ai', 5, 'high', ''],
      ['Loading, empty, error and permission-denied states', 'ws_dev', 'm_fs1', 7, 'med', ''],
      ['Light and dark mode', 'ws_dev', 'm_ai', 7, 'low', ''],
      ['Optimise images and keep pages light (test on slow 3G)', 'ws_dev', 'm_fs2', 8, 'med', '1.73M internet users in Liberia; most on mobile data.']
    ] },
    { phase: 'mvp', section: 'Liberian AI assistant', rows: [
      ['Set up OpenAI: server-side key, usage caps and spend alerts', 'ws_ai', 'm_ai', 2, 'high', ''],
      ['Connect the AI service to the backend with authorised tools', 'ws_ai', 'm_ai', 3, 'high', 'OpenAPI contract between the AI service and the API.'],
      ['Liberian assistant character and system prompt', 'ws_ai', 'm_ai', 4, 'med', 'Warm plain Liberian English; knows counties, towns and landmarks people use.'],
      ['Natural-language search over Minzo listings', 'ws_ai', 'm_ai', 5, 'high', 'e.g. “I need a woman doctor for my baby in Paynesville”.'],
      ['Safety: directory information only, never a diagnosis; emergencies → hotlines', 'ws_ai', 'm_ai', 5, 'high', 'Never invent availability or confirm legitimacy without evidence.'],
      ['Send OpenAI only what a request needs (never messages, documents, licences)', 'ws_ai', 'm_ai', 5, 'high', ''],
      ['Say clearly when information is missing; offer call or directions', 'ws_ai', 'm_ai', 6, 'med', ''],
      ['Personalisation with permission (county, saved providers, recent searches)', 'ws_ai', 'm_ai', 7, 'low', ''],
      ['Test the assistant with real Liberian requests and edge cases', 'ws_ai', 'm_ai', 8, 'high', 'Acceptance check 11: answers a plain-language request with real Minzo listings.']
    ] },
    { phase: 'mvp', section: 'Security & privacy', rows: [
      ['Harden the VPS: firewall, key-based SSH, updates, monitoring', 'ws_qa', 'm_fs2', 2, 'high', ''],
      ['Off-server daily backups, tested by restoring', 'ws_qa', 'm_fs2', 3, 'high', ''],
      ['HTTPS everywhere and the production domain', 'ws_qa', 'm_fs2', 7, 'high', 'Let’s Encrypt via Caddy or Nginx.'],
      ['Upload type and size checks; input validation against injection and XSS', 'ws_qa', 'm_fs2', 7, 'high', ''],
      ['Location used only with permission and not stored longer than needed', 'ws_qa', 'm_ai', 6, 'med', ''],
      ['Security review: role checks, private data, admin pages', 'ws_qa', 'm_fs2', 8, 'high', 'Acceptance check 14.']
    ] },
    { phase: 'mvp', section: 'QA & launch', rows: [
      ['Write the test checklist from the 14 acceptance checks', 'ws_qa', 'm_pm', 6, 'high', 'See Plan → Acceptance checklist.'],
      ['Test every acceptance check on a phone and a laptop', 'ws_qa', 'team', 8, 'high', ''],
      ['Check search speed: under 3 seconds for 95% of searches', 'ws_qa', 'm_fs1', 8, 'med', ''],
      ['Deploy to production on the VPS', 'ws_qa', 'm_fs2', 9, 'high', 'Deliverable 1: deployed web app with a public link.'],
      ['Write the admin quick-start guide', 'ws_qa', 'm_fs1', 9, 'med', 'Deliverable 5.'],
      ['Hand over Figma designs and brand kit', 'ws_qa', 'm_ux', 9, 'med', 'Deliverable 4.'],
      ['Launch demo and list of known gaps for the next phase', 'ws_qa', 'm_pm', 9, 'high', 'Deliverable 6.']
    ] },

    // ---------------------------------------------------------------- next phase
    { phase: 'next', section: 'Next phase features (§7)', rows: [
      ['Compare 2 or 3 facilities side by side', 'ws_dev', 'm_fs1', 0, 'med', 'Services, location, hours, ratings and verification.'],
      ['Offline access to saved facilities, contacts and emergency hotlines (PWA)', 'ws_dev', 'm_ai', 0, 'high', 'Workbox / service workers.'],
      ['Improved public enquiry forms with confirmation', 'ws_dev', 'm_fs2', 0, 'med', ''],
      ['Facility photo galleries', 'ws_dev', 'm_ai', 0, 'low', 'Genuine imagery; disclose sample images.'],
      ['Follow providers and get updates', 'ws_dev', 'm_fs2', 0, 'med', ''],
      ['Facility dashboard: activity, reviews, rating trend, messages, followers', 'ws_dev', 'm_fs1', 0, 'med', ''],
      ['Analytics for practitioners and facilities (visits, calls, direction clicks)', 'ws_dev', 'm_fs1', 0, 'med', 'PostHog free tier covers analytics, errors and feature flags.'],
      ['Business AI pilot: answers from an approved knowledge base, hands over to staff', 'ws_ai', 'm_ai', 0, 'high', 'Tenant-isolated retrieval; refuses unsupported answers.'],
      ['AI tools for admins: flag duplicates, suggest categories, read documents', 'ws_ai', 'm_ai', 0, 'med', 'AI helps, admins decide.'],
      ['Professionals directory with the full list of healthcare roles', 'ws_dev', 'm_fs1', 0, 'med', '']
    ] },
    { phase: 'next', section: 'Team proposals', rows: [
      ['Interactive map/list toggle with clustered pins', 'ws_dev', 'm_fs1', 0, 'med', 'Proposed by the UI/UX designer.'],
      ['On-duty pharmacies', 'ws_dev', 'm_ai', 0, 'med', 'Benchmark: DoctaMob.'],
      ['AI-assisted review screening (publish first, screen in background)', 'ws_ai', 'm_ai', 0, 'med', 'Outcomes: clear / policy violation / uncertain → admin.'],
      ['One-tap WhatsApp with a pre-filled message', 'ws_dev', 'm_fs2', 0, 'low', ''],
      ['Data gap-filling with the Ministry of Health, LMDC and NGOs', 'ws_data', 'm_pm', 0, 'high', 'Invite facilities to claim their listings.'],
      ['Field data collection in priority counties (offline ODK-style forms)', 'ws_data', 'm_pm', 0, 'med', 'Likely the most expensive work; start where users search most.']
    ] },

    // ---------------------------------------------------------------- later stage
    { phase: 'later', section: 'Later stage (§8)', rows: [
      ['Diaspora healthcare professionals by country or continent', 'ws_dev', '', 0, 'low', ''],
      ['Search by equipment (oxygen tank, defibrillator)', 'ws_dev', '', 0, 'low', ''],
      ['Medical tool supplier listings', 'ws_dev', '', 0, 'low', ''],
      ['Real-time chat between practitioners and patients', 'ws_dev', '', 0, 'low', ''],
      ['Minzo booking with commission (payments and advertising follow)', 'ws_dev', '', 0, 'low', ''],
      ['Real or fake check for doctors, facilities and products', 'ws_ai', '', 0, 'low', ''],
      ['Health insurance filter', 'ws_dev', '', 0, 'low', ''],
      ['Mobile money (MTN MoMo / Orange Money) merchant details', 'ws_dev', '', 0, 'low', ''],
      ['Ministry of Health / LMDC partner portal', 'ws_dev', '', 0, 'low', ''],
      ['Pharmacy stock and price finder', 'ws_dev', '', 0, 'low', ''],
      ['Platform ready for new services: per-service settings and feature flags', 'ws_dev', '', 0, 'low', 'Month 12 in the 2-year timeline.'],
      ['Second Minzo service (e.g. professional services with Request a Quote)', 'ws_plan', 'm_pm', 0, 'low', '']
    ] }
  ];

  const tasks = [];
  groups.forEach((g) => g.rows.forEach(([title, ws, owner, week, priority, notes]) => {
    tasks.push({ title, ws, owner, week, priority, notes, phase: g.phase, section: g.section });
  }));

  const checks = [
    'A visitor can search by keyword, with autocomplete, by voice and by near me, and find a facility',
    'A visitor can call a provider, open directions and open its website',
    'A user can register, verify the account, log in and switch views without logging out',
    'A user can post a star-and-text review, named or anonymous, and the rating updates immediately',
    'A review older than 2 years no longer counts and is archived or removed',
    'Every screen can be switched between English and French',
    'An anonymous reviewer’s name is hidden from the public and visible to an admin',
    'A user and a practitioner or business can exchange private messages that no one else can read',
    'A practitioner can register, submit a licence and link to a facility after approval',
    'A business can register, upload documents and wait for approval; an admin can approve it and switch its badge to Verified',
    'The AI assistant answers a plain-language request with real Minzo listings',
    'Emergency search shows nearby suitable facilities with direct calling',
    'A user can report wrong information and an admin can resolve it',
    'A visitor cannot reach admin pages, other users’ messages or private data'
  ];

  const questions = [
    'Which dataset is the starting point, in what format, and what will the Ministry of Health provide?',
    'Which partner regulatory institutions will verify registration documents and licences, and how?',
    'Which staff (owner, head nurse, doctor) are listed publicly, and is their consent needed first?',
    'Which providers will take part in emergency requests?',
    'Should reviews older than 2 years be archived or removed?',
    'Who is the sponsor, and what is the budget?',
    'What are the pricing points (paid listings, verification, booking commissions, advertising)?',
    'Monday stand-up: morning (9–11 am WAT) or evening (same as Friday)?',
    'Review freshness: the team plan says ratings drop reviews after 12 months, the reference says 2 years — which applies?'
  ];

  // [title, ws, likelihood 1-3, impact 1-3, owner, mitigation]
  const risks = [
    ['The dataset arrives late or is incomplete', 'ws_data', 2, 3, 'm_pm', 'Start from open data (Healthsites/HDX, GRID3) and import as Unverified; agree a delivery date with Minzo.'],
    ['Consent to publish staff names and phone numbers is not confirmed', 'ws_data', 2, 3, 'm_pm', 'Publish only facility contacts until legal counsel confirms the Data Protection Act position.'],
    ['AI assistant gives medical advice or invents availability', 'ws_ai', 2, 3, 'm_ai', 'Directory-only answers grounded in Minzo data; safety rules; test with real requests.'],
    ['Stack mismatch between Group 1 (Next.js + Supabase) and the FastAPI AI service', 'ws_dev', 2, 2, 'm_fs1', 'Agree one stack and an OpenAPI contract in week 1.'],
    ['The VPS lacks memory for the app, database and AI service together', 'ws_qa', 2, 2, 'm_fs2', 'Check capacity first; move the database to its own server only when traffic needs it.'],
    ['Imported open data is shown as verified or current', 'ws_data', 1, 3, 'm_fs1', 'Import everything as Unverified with source and date; show the badge legend.'],
    ['Scope creep from group-build features into the MVP', 'ws_plan', 3, 2, 'm_pm', 'Team reference is the source of truth; new ideas go to the Next phase.'],
    ['Little time-zone overlap across the team (GMT to EAT)', 'ws_plan', 2, 1, 'm_pm', 'Friday 8–10 pm EAT stand-up suits everyone; written check-ins in between.'],
    ['OpenAI costs exceed the budget', 'ws_ai', 1, 2, 'm_ai', 'Usage caps from day one; monitor spend weekly.'],
    ['Three different primary blues in circulation', 'ws_design', 2, 1, 'm_ux', 'Designers agree one token set before production tokens change.']
  ];

  const decisions = [
    ['The team reference (30 Nov 2026) is the single source of truth where documents disagree', ''],
    ['Build on the Group 1 MVP and add the best features of Groups 2, 3 and 4', 'Group 1: group1minzotechinterview.vercel.app'],
    ['MVP goes into production within 2 months', 'Development is continuous; unfinished items move to the next phase.'],
    ['Host everything on Minzo’s existing VPS', 'Web app, database and AI service.'],
    ['Friday stand-up, 8–10 pm EAT', 'All five members are available.'],
    ['Practitioner profiles are part of the MVP', 'Per the team reference (resolves the open decision in the team plan).'],
    ['Launch languages: English and French', '']
  ];

  // Suggestion phrases for the smart autocomplete. Everything typed into the app is added over time.
  const phrases = {
    task: [
      'Design the provider listing card', 'Design the search results page', 'Review designs with the team',
      'Hand off Figma screens to developers', 'Write database migrations', 'Seed the database with sample facilities',
      'Add password reset by email', 'Add role-based access control', 'Build the listing detail page',
      'Add filters to search results', 'Add pagination to search results', 'Calculate average rating per listing',
      'Send email notifications for new messages', 'Write API endpoints for listings', 'Connect the front end to the API',
      'Make all screens responsive on mobile', 'Fix layout bugs on small screens', 'Translate the screens into French',
      'Generate embeddings for listings', 'Handle OpenAI errors and timeouts', 'Log AI assistant conversations for review',
      'Remove duplicate facilities from the dataset', 'Standardise county and town names', 'Validate phone numbers',
      'Run the import script on staging', 'Run end-to-end tests on staging', 'Check for exposed API keys',
      'Deploy to staging', 'Set up error tracking', 'Rehearse the demo', 'Write the weekly status report',
      'Agree scope for the next sprint', 'Fix bugs from the test checklist', 'Add landmarks to facility addresses'
    ],
    done: [
      'Finished the wireframes', 'Finished the Figma screens', 'Shared designs for feedback', 'Completed the brand kit',
      'Set up the database', 'Merged the login feature', 'Search is working on staging', 'Reviews are live on staging',
      'Imported the dataset into staging', 'Cleaned the dataset', 'Wrote the completeness report', 'Deployed to staging',
      'AI assistant answers basic questions', 'Fixed bugs from testing', 'Reviewed pull requests', 'Held the stand-up',
      'Got the Group 1 app running on the VPS', 'Agreed the brand colours'
    ],
    next: [
      'Connect the front end to the API', 'Write tests for authentication', 'Run the import script on the full dataset',
      'Improve AI assistant answers', 'Prepare for the demo', 'Fix bugs from the test checklist', 'Review designs with developers',
      'Run security checks', 'Plan next week with the team', 'Finish the French translations'
    ],
    blocker: [
      'Waiting for the dataset from Minzo', 'Waiting for the Ministry of Health facility list', 'Waiting for design sign-off',
      'Waiting for OpenAI API access', 'Need clarification on requirements', 'VPS access not set up yet', 'Blocked by a failing build',
      'Waiting for a code review', 'Missing content for the screens', 'Unclear which stack to use', 'Waiting for VPS credentials',
      'Dataset has many missing fields', 'Waiting for an answer on an open question', 'Not enough time this week'
    ],
    risk: risks.map((r) => r[0]).concat([
      'Requirements change late in the project', 'Key developer becomes unavailable', 'Designs not ready in time for development',
      'Deployment fails close to launch', 'Poor connectivity for users in Liberia', 'Search returns irrelevant results', 'Not enough time for testing'
    ]),
    mitigation: risks.map((r) => r[5]).concat([
      'Freeze scope after sign-off and log change requests', 'Share knowledge through code reviews and documentation',
      'Start development on screens that are already approved', 'Deploy to staging early and rehearse the production deployment',
      'Keep pages light and test on slow 3G connections', 'Tune search with real queries and add filters as a fallback',
      'Reserve the final week for testing and bug fixes'
    ]),
    decision: decisions.map((d) => d[0]).concat(['Moved the feature to the next phase', 'Approved the wireframes', 'Approved the brand kit'])
  };
  const riskPairs = risks.map((r) => [r[0], r[5]]).concat([
    ['Requirements change late in the project', 'Freeze scope after sign-off and log change requests'],
    ['Key developer becomes unavailable', 'Share knowledge through code reviews and documentation'],
    ['Designs not ready in time for development', 'Start development on screens that are already approved'],
    ['Deployment fails close to launch', 'Deploy to staging early and rehearse the production deployment'],
    ['Poor connectivity for users in Liberia', 'Keep pages light and test on slow 3G connections'],
    ['Not enough time for testing', 'Reserve the final week for testing and bug fixes']
  ]);

  // Onboarding: a very short guide per role. Keyed by role (people who share a role share the guide).
  const summary = 'Minzo Health is a directory of health facilities, practitioners and pharmacies, with search, reviews, messaging and an AI assistant. The MVP goes into production about 9 weeks after the start date.';
  const onboarding = {
    'Project coordinator (PM)': {
      intro: 'You keep the plan moving: stand-ups, check-ins, risks, decisions and the weekly report. You are the first contact for anything that is blocked.',
      steps: ['Set the start date on Home', 'Link the repositories and Figma in Settings', 'Share the stand-up schedule with the team', 'Take the open questions to Minzo']
    },
    'UI/UX designer': {
      intro: 'You own how every screen looks and flows, from the brand tokens to the screens listed in section 13 of the team reference.',
      steps: ['Get edit access to the Figma file', 'Read sections 5 and 13 of the team reference', 'Agree the brand token set with the product designer', 'Show your first wireframes at the Friday stand-up']
    },
    'Product designer': {
      intro: 'You shape the user flows and the research behind them, and build the design system together with the UI/UX designer.',
      steps: ['Get edit access to the Figma file', 'Read sections 4 and 5 of the team reference', 'Walk through the acceptance checklist on the Plan page', 'Show your first flows at the Friday stand-up']
    },
    'Full-stack developer': {
      intro: 'You build the web app (Next.js, Tailwind, Supabase, Leaflet/OpenStreetMap): accounts, search, profiles, messaging, reviews and the admin console.',
      steps: ['Get access to the Minzo web app repository', 'Run the app locally from its README', 'Read the acceptance checklist on the Plan page', 'Agree with the other developers who owns which feature area']
    },
    'AI engineer & full-stack developer': {
      intro: 'You build the AI assistant and the AI service (Python, FastAPI, LangChain, pgvector), and help on the web app when needed.',
      steps: ['Get access to the AI service repository', 'Keep the OpenAI key on the server only, never in the browser', 'Read the AI risks in the risk log', 'Agree with the developers how the web app calls the AI service']
    }
  };

  window.PM_SEED = {
    kickoff: '2026-11-30', launch: '2027-01-29', team, repos, workstreams, phases, tasks, checks, questions, risks, decisions, phrases, riskPairs, summary, onboarding,
    sources: ['Minzo Health — Team reference (30 Nov 2026)', 'Minzo Africa — Team Submissions Compilation (24 Nov 2026)']
  };
})();
