# pm

A simple project management tool that **onboards your team and writes your status reports for you**.
It holds **several projects**: pick one from the **Project** menu at the top of the sidebar (on a phone, the menu is the project name at the top, and the pages are tabs along the bottom; **More** opens the rest). **Minzo Health** comes loaded as the first project (156 tasks, the acceptance checklist, risks, decisions, open questions and an onboarding guide for each role). Choose *＋ New project…* to start a blank project or a copy of the Minzo plan. You can change everything in the app.

It's one static web page with no server and no build step. Your project data stays in your browser.

## What's inside

| Page | What you do there |
|---|---|
| **Home** | Start date, phase progress, days to launch, what's due this week (tick ✓ to finish), what needs your attention, workstream health (🟢/🟡/🔴), the latest report. Type a task in the quick-add box and it's filed automatically. |
| **Plan** | Every task by phase (MVP · Next phase · Later stage) and feature area, a week-by-week chart from the kick-off date, the 14-item **acceptance checklist** and the deliverables. |
| **Task board** | Kanban board (To do → In progress → Blocked → Done). Tick ✓ on a card, drag cards, filter by phase, workstream, due date or person. |
| **Check-ins** | Capture each person's stand-up update in under a minute: *finished*, *next*, *blockers*. Tap their tasks to add them, and the board updates when you save. Shows each person's local time. |
| **Risks** | Risk log with a likelihood × impact heat map. |
| **Decisions** | **Open questions** waiting for an answer (recording an answer adds it to the decision log), plus the decision log. |
| **Reports** | Weekly status, workstream, team member, risk register and **plan & acceptance** reports. Copy as Markdown, download, print to PDF or save to GitHub. |
| **Team** | Names, roles, time zones. **Onboard** opens a person's onboarding. |
| **Onboarding** | A short welcome for each role: what the role does, their area, where the work lives, stand-ups, who to ask, and a 3–5 step checklist. Then give them a **first task**: **🎲 Pick at random** from not-started tasks that fit their role (their own tasks, or unassigned tasks in workstreams they lead, from the earliest weeks), or **I'll choose** one yourself. The task is assigned and moved to *In progress*. **Edit guide** changes the guide for everyone with that role. |
| **Settings** | Project name and description, dates, current phase, repositories, GitHub, backups, and your **projects** (open, add, delete). |

Press **Ctrl K** anywhere to search tasks, risks, decisions, questions and pages **by meaning**.

### Where the plan came from
The seed data in `js/seed.js` was built from two documents: *Minzo Health — Team reference (30 Nov 2026)* and *Minzo Africa — Team Submissions Compilation (24 Nov 2026)*.
Where they disagree, the team reference wins. Owners and week numbers are suggestions:

- The plan is laid out **week by week** (9 weeks to the MVP launch). Until you set a **start date**, tasks show *Week 1*, *Week 2*… with no dates, no overdue warnings and no automatic reports.
- **Set the start date** on Home, on the Plan page or in Settings, and everything is dated from it. Each task is due 4 days into its week (the Friday when you start on a Monday; weekend dates move back to Friday), and the launch date is the end of the last MVP week.
- **Change the start date any time** and everything moves with it. Dates you set by hand on a task, and a launch date you set yourself, shift by the same number of days. *Settings → Put hand-set dates back on the plan* undoes hand-set dates.
- In a task, pick a **plan week** (the date follows the start date) or a **fixed date**.
- Holidays are not taken into account.
- MVP tasks have owners. Next-phase and later-stage tasks are mostly unassigned on purpose.

### Plugs to repositories (GitHub)
- **Settings → Repositories & links** lists the Minzo web app, the AI service, Figma and this repo. Paste the real links once they exist. Each workstream has a default repository, and a task can override it.
- In a task, paste a **GitHub issue or PR link** (or `#12`). The card shows `#12 · open / closed / merged`.
- **Create a GitHub issue** from a task. Without a token, GitHub opens with the title and description filled in. With a token, it's created in one click and linked automatically. With a token you can also create issues for a whole feature area from the Plan page.
- **Import issues**: open issues are matched to existing tasks **by meaning**, so an issue called *"Build the star rating and text review form"* links to the task *"Post a 1–5 star review with text"*. Anything else becomes a new task, filed into the right workstream. You review the list before anything changes.
- **Sync** marks a task done when its issue closes or its PR merges (you can turn this off). It runs quietly at most every 30 minutes while the app is open.
- Public repositories work **without a token** (GitHub allows 60 requests an hour). For private repositories, add a **fine-grained personal access token** limited to the Minzo repos (*Issues: read and write*, *Pull requests: read*). It's stored only in this browser and is **never included in backups**.

### Automatic reports
Every week on your chosen day (Friday by default), a **Weekly status report** is generated and saved automatically.
It's built from the board, check-ins, risks, decisions and GitHub. It includes:

- a written summary, including a check on whether progress is keeping up with the timeline
- progress by workstream and by **feature area**
- what was completed (with links to the issues and PRs) and what's next
- blockers, with **recurring themes grouped by meaning**
- top risks, decisions, **open questions**, the **acceptance checklist**, deadlines and who hasn't checked in

Progress counts only tasks in the **current phase** (MVP by default), so next-phase ideas don't drag the numbers down.

### Smart autocomplete (sentence embeddings)
Text fields suggest phrases as you type. Suggestions combine **word matching** (instant) with **sentence-embedding similarity**,
so typing *"make it look nice on phones"* suggests *"Make all screens responsive on mobile"*.
The same embeddings also:

- **pick the workstream, feature area and owner** for a new task from its title
- **warn about duplicate** tasks and risks
- **match check-in lines to tasks** (*"finished checking the dataset"* → offers to mark *Check the incoming dataset* as done)
- **match GitHub issues to tasks** when importing
- power **Ctrl K** search
- **suggest mitigations** taken from similar risks
- **group recurring blockers** in reports

The model is [`all-MiniLM-L6-v2`](https://huggingface.co/Xenova/all-MiniLM-L6-v2), run with [transformers.js](https://github.com/huggingface/transformers.js) in a background Web Worker.
It downloads once (~23 MB) and is cached by the browser. **What you type is never sent to a server.**
Vectors are cached in IndexedDB, so suggestions are instant on later visits. If the model can't load (for example, offline on the first visit), the app falls back to word matching.

### ✨ Ask AI
Open it from the indigo **Ask AI** button in the sidebar, the floating button at the bottom right, **Home**, the **A** key, or **Ctrl K** (type a question and pick *Ask AI*).

- **Ask anything about the project.** Each question searches everything in it: tasks, the plan, risks, decisions, open questions, the acceptance checklist, check-ins, saved reports, the team, workstreams, onboarding guides and links. The search uses the same in-browser sentence embeddings as the smart suggestions, plus word matching. The best matches go to the model along with a snapshot of the project (dates, progress, this week's work, what's blocked or overdue, who has what).
- **Answers link to the items.** Click one to open the task, risk, report or page. *Based on N items* shows what it looked at.
- **Ask for changes:** for example *"add a task to set up staging in week 2 for dev A"*, *"mark T40 as started"*, *"log a risk that the client is slow to reply"*, *"record the answer to the dataset question"*, *"log Monday's check-in for the AI engineer"*, or *"make a weekly report"*. Each change shows as a card. **Nothing changes until you press Apply.**
- It answers only from the project's data and says so when something isn't recorded.

### Team sharing (one project file on GitHub)
By default a project lives only in your browser. **Settings → Team sharing** keeps it in a JSON file in a GitHub repository instead, so the whole team sees the same plan.

1. Create a **private** repository for the data (anyone who can see the repository can read the project) and give your team access to it.
2. Add a GitHub token in **Settings → GitHub**: a fine-grained token limited to that repository with *Contents: read and write*.
3. In **Team sharing**, type the repository (`owner/name`), keep or change the file name, and press **Start sharing**.
4. Press **Copy invite link** and send it to the team. The link opens the project in their browser as a project of its own; each person adds their own token.

How it behaves:

- Your changes are saved to the file a few seconds after you make them. Other people's changes arrive within about a minute, or straight away with **Sync now**. The sidebar shows *Shared · up to date*.
- Changes are merged item by item: two people can edit different tasks, or add tasks, check-ins and risks at the same time, and both keep their work. If two people change the very same field, the later save wins.
- Other people's changes wait while you have a form open or are typing, then appear when you finish.
- Offline, you keep working; changes are sent when you are back online.
- What you fold open, your view (Simple / Everything), and your tokens and API keys are yours alone and are never put in the file.
- Without a token you can open a project shared in a public repository, but not save to it.
- **Stop sharing in this browser** keeps your copy and leaves the file and everyone else untouched.

### AI writer (✨ buttons)
The ✨ buttons and Ask AI use a hosted AI model. [Groq](https://groq.com) is the default: it is very fast and has a free plan. You can choose another provider in **Settings → AI writer**: OpenAI, OpenRouter, Google Gemini, Mistral, DeepSeek, or **Custom** for any service with an OpenAI-compatible API (including one on your own computer, such as Ollama or LM Studio). Each provider keeps its own key, so you can switch back and forth.

- **Reports → ✨ AI summary** rewrites a report's summary in plain language. *Undo* puts the original back.
- **Onboarding → Edit guide → ✨ Draft with AI** writes the intro and first steps for a role.
- **Task → ✨ Suggest steps** breaks a task into small steps in its notes.
- **Check-ins → ✨ Sort with AI**: paste someone's whole update into any box, and it's sorted into *finished*, *next* and *blockers*, using their task titles where it can.

To turn it on, [create a Groq API key](https://console.groq.com/keys) (or a key from the provider you chose) and paste it into **Settings → AI writer**. The app checks it and lists the models your key can use. On Groq, **Llama 3.3 70B** is the default; GPT-OSS 120B and 20B and Llama 3.1 8B are other choices. **Test** sends a one-line request to check it works.

- Keys are stored **only in this browser**: never in projects, backups, or the published site. Everyone who uses the site adds their own key.
- Text is sent to the provider you chose **only when you press a ✨ button or ask a question**, and only what that button needs (for example the report, or the task and the project description). Everything else, including the smart suggestions, stays in your browser.
- On Groq, free-plan limits depend on the model ([your limits](https://console.groq.com/settings/limits)). If you hit one, the app says so and you can try again later.
- AI can get things wrong, so read what it writes.

**Keyboard:** `Ctrl K` search · `Tab` accepts a suggestion · `↑`/`↓` choose · `Esc` closes · `N` new task · `/` quick add.

## Run it

**Online:** https://supportminzoafrica.github.io/pmreports-site/

This repository is private, so the site is published from a separate public repo, `supportminzoafrica/pmreports-site`, which holds only the files of the latest commit (no history). After committing changes here, publish them with:

```powershell
.\deploy-site.ps1
```

The site updates a minute or two later.

**Locally:** any static server works, for example:

```powershell
python -m http.server 5517
```

Then open http://localhost:5517. Opening `index.html` directly from disk also works, but the embedding model then runs on the main thread.

## Your data

- Everything is saved in your browser (`localStorage`). Each browser or computer has its own copy. Each project is saved separately.
- To work on a project as a team, turn on **Team sharing** (below): the project is then kept in a file in a GitHub repository and everyone stays in step.
- Use **Settings → Export backup** regularly. A backup holds the project that's open; import it to move that project to another computer.
- If you used the first version, your check-ins, risks, decisions and reports are kept when the app upgrades to the full plan.
- The published site is **public** to anyone with the link. So the built-in plan names people by **role** ("UI/UX designer", "Full-stack dev A"…), not by name. Type the real names on the **Team** page: they're saved only in your browser and never published.
- Anything you commit to the repository, including reports saved to GitHub, is visible to people with access to the repo.

## Files

```
index.html            app shell
css/styles.css        styles (includes a print layout for PDF reports)
js/seed.js            the Minzo plan: team, repos, workstreams, phases, tasks, checklist, questions, risks, decisions, onboarding guides, phrases
js/github.js          GitHub plugs: parse links, fetch issue/PR status, create issues
js/embeddings.js      sentence embeddings: model loading, worker, IndexedDB cache
js/embed-worker.js    Web Worker that runs the embedding model
js/share.js           team sharing: reads, merges and saves the project file on GitHub
js/ai.js              AI writer: providers (Groq by default), keys and models, streaming requests
js/smart.js           autocomplete dropdown, ranking, classification, clustering
js/reports.js         report generation (Markdown)
deploy-site.ps1       publishes the latest commit to the public GitHub Pages repo
js/app.js             projects, pages, forms, board, plan, check-ins, risks, decisions, onboarding, GitHub sync and import, search, auto-reports
```
