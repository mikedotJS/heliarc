---
title: "Missions: hand your browser a long task, it finishes it"
description: "Heliarc 0.6.0 adds missions: Claude works in your browser on its own, with a plan, notes and proof, until the job is really done. Free for Mac and Windows."
date: 2026-12-02T18:00:00+01:00
version: "0.6.0"
faq:
  - q: "What is a mission in Heliarc?"
    a: "A mission is a long task you give to the assistant built into Heliarc. Claude writes a plan, works in your browser on its own, keeps notes of what it finds, checks each condition you agreed on, and ends with a report. You can follow it, pause it or add an instruction while it runs."
  - q: "How is a mission different from Ask Heliarc?"
    a: "Ask Heliarc is for quick requests and answers in a few steps. A mission is for work that takes many steps: comparing many options, filling a cart, collecting data from several pages. It has no small step limit, it keeps a plan and notes, and it cannot say done before every condition is checked."
  - q: "Does the mission pay or sign in for me?"
    a: "No. Even with Always accept on, it never pays, never confirms an order, never types a password, a card number or a code, and never deletes an account. When a step needs you, it stops and asks, and the payment stays for you to do."
  - q: "How much does a mission cost?"
    a: "It runs on your own Claude API key, with Claude Opus. You choose a spend limit before it starts (1, 3, 10 or 30 dollars) and the panel shows what it has spent so far. Our first test mission, a comparison of five GitHub projects, cost 56 cents."
  - q: "What happens if I close Heliarc during a mission?"
    a: "The plan, the notes and the journal are saved as it goes. When Heliarc starts again, the mission picks up where it stopped. It looks at the page first, so it does not do a step twice."
---
You ask an AI assistant to do a real errand in your browser, like a full grocery run at the lowest price, and it stops after three items and says "Done." Most browser assistants are built for quick requests: a few clicks, a short answer. Heliarc 0.6.0 adds missions, a way to hand Claude a long task that it works on by itself, with a plan, notes and proof, until the job is really done.

## What it does

A mission is a long task for the AI assistant built into Heliarc. You say what you want in one sentence. Heliarc turns it into a short list of conditions that say when the work is finished, and you can edit them. Then Claude works in your browser on its own:

- it writes a plan of a few steps and keeps it current as it goes
- it saves what it learns along the way: prices, options it compared, rules of the site
- it records the choices it makes for you, so you can change them
- it checks each condition on the page and writes down the proof it saw
- it ends with a report: the result, what is left for you, and what it could not do

It cannot say "done" while a condition is still open. Either it proves the condition on the page, or it explains in the report why it could not be met.

## How it works

### Start a mission

Missions use the same setting as Ask Heliarc. Open Settings, go to **AI assistants**, turn on **Ask Heliarc, in the command bar** and paste your **Claude API key**. Heliarc keeps the key encrypted by your system. Then:

1. Open the command bar and type what you want in a sentence.
2. Press ⌘↵ on Mac or Ctrl+↵ on Windows, or pick the row **Start a mission**.
3. The **New mission** panel opens on the right of the page. Under **What you want** is your sentence. Under **It's done when**, Heliarc lists the conditions it wrote. Edit them, remove one, or press **+ Add a condition**.
4. Under **How far it may go**, choose the **Time limit** (30 minutes, 1 hour, 3 hours or until done) and the **Spend limit**.
5. Press **Start mission**.

### Always accept

**Always accept** is on by default. Clicks, scripts and page changes run without asking you, so the mission does not wait for you at every step. Some limits stay whatever you choose: it never pays, never types a password, a card number or a code, and never deletes your accounts or your data. A click that would pay, place an order or delete an account is refused, and the journal says so.

Turn **Always accept** off and the mission asks you before each sensitive click or script, with **Allow** and **Deny**.

### Follow it, steer it, pause it

The panel shows the mission as it works: the **Plan** with the step under way, **What I've learned**, the choices listed under **Decided for you**, **Your conditions** with their proof, and the **Journal** of every action in plain words. A card in the sidebar shows its progress, so you can close the panel and come back.

You can type in **Add an instruction without stopping it…** at any time. The mission reads it at its next step and adjusts its plan. Next to a choice it made for you, **Change** starts that instruction for you. **Pause** stops everything until you resume, and **Stop** ends it while keeping what it found.

When the mission needs you, the panel says so and Heliarc sends a notification. That happens for a sign-in, a payment, or a question with no sensible default. You sign in yourself, press **I'm done, continue**, and it carries on.

### Built to last

A long task cannot live in one conversation with the model, because the conversation would grow until it breaks. A mission keeps its plan, its notes, its conditions and its journal outside the conversation and starts a fresh one from them every few dozen steps. That is also why it survives a restart: when Heliarc opens again, the mission picks up where it stopped, and it looks at the page first so it does not do anything twice.

When the time or spend limit is reached, the mission stops and tells you where it is. **Give it 30 min more** or **Give it $3 more** lets it carry on.

## A concrete scenario

We tested it with a research task: "Find the five most-starred open-source web browsers built on Electron on GitHub, with stars, latest release date and license, then rank them."

Heliarc wrote six conditions, including "Each browser shows its current number of GitHub stars" and "Stops before any sign-in, payment or form." Claude made a four-step plan, read the public GitHub API, and saved the candidates in its notes. It left out projects that were not general web browsers, or not open source, and wrote down why for each one. Then it checked each condition with proof, for example the star counts in order, and returned a ranked list with every release date and license.

It took two and a half minutes, 40 actions and 56 cents of Claude usage. No sign-in, no form sent.

## Who it is for

Missions are for anyone who has work in the browser that is long rather than hard: comparing prices or plans, building a shopping cart, collecting the same facts from many pages, or checking a list of links. If you use [Ask Heliarc](/#ai) for quick requests, missions take over when the request needs many steps. If you connect your own assistant over MCP, see [DevTools for AI assistants](/blog/devtools-for-ai-assistants-over-mcp/).

## Also in Heliarc 0.6.0

- **Heliarc headless**: a second Heliarc with no window and its own profile, for an AI assistant to work in while you keep using your browser. Start it from Settings under **AI assistants**, or from a terminal with `Heliarc --headless start`. Questions a site asks there (camera, location, "Leave this page?") are refused, and the assistant is told why.
- **Sidebar**: when your links outgrow the window, only the tabs and folders scroll. The cards and buttons at the bottom of the sidebar stay in place.
- **Ask Heliarc**: a click on an element without text now reads "Click on the page" instead of "Click an element".

Missions run on your own Claude key, and nothing leaves your computer except the requests to Claude. The Private space stays out of reach, as with every assistant feature in Heliarc ([privacy](/#privacy)).

[Download Heliarc](/#download) for Mac or Windows, free.

Release notes: https://github.com/mikedotJS/heliarc/releases/tag/v0.6.0
