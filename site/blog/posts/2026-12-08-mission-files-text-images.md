---
title: "Give a mission your files: notes, tables and screenshots"
description: "Heliarc 0.7.1: attach text files and images when you start a mission. Claude reads them before it starts and keeps them until the task is done. Free browser for Mac and Windows."
date: 2026-12-08T19:00:00+01:00
version: "0.7.1"
faq:
  - q: "How do I attach a file to a mission in Heliarc?"
    a: "Type what you want in the command bar and press Cmd+Enter on Mac or Ctrl+Enter on Windows. In the New mission form, click Attach files, drop files on the form, or paste an image. Each file shows its name and size, with a cross to remove it before you start."
  - q: "Which files can a mission read?"
    a: "Text files of any kind (notes, Markdown, CSV, JSON, code, logs) up to 200 KB each, and PNG, JPEG, GIF or WebP images up to 5 MB each. Ten files at most. PDF, Word and other binary files are refused with a message that says why."
  - q: "Does Claude still have the files after an hour of work?"
    a: "Yes. A mission works in rounds and starts each round from what it keeps: its plan, its notes and its journal. The files are part of what it keeps, so Claude gets them again at the start of every round, and after Heliarc restarts."
  - q: "Do attached files cost more?"
    a: "They are sent with every round of the mission, so a large text file adds to the cost each time. Claude reuses what it has already read, which keeps the extra cost low, and the mission still stops at the spend limit you set."
---
A mission is a long task Heliarc carries out on its own, like filling a form, comparing offers or collecting prices. Often the details are already written somewhere: your notes, a table of names and dates, a screenshot of what you want. Until now you had to copy them into one sentence. In Heliarc 0.7.1 you attach the files when you start the mission.

## How to attach files

1. Type what you want in the command bar and press **Cmd+Enter** (Ctrl+Enter on Windows).
2. The **New mission** form opens. Under **What you want**, click **Attach files**, drop files on the form, or paste an image you copied.
3. Each file is listed with its name and size. Use the cross to remove one.
4. Check the conditions and limits as usual, then **Start mission**.

The files stay listed in the mission panel while it works and in its report.

## What Claude does with them

Claude reads the files before your request, so "fill the form with the numbers in my notes" means the notes you attached. A mission works in rounds, each one rebuilt from what it keeps, and the files are part of that. An hour in, or after Heliarc restarts, Claude still has them.

## Limits

- Text files up to 200 KB each: notes, Markdown, CSV, JSON, code, logs.
- PNG, JPEG, GIF and WebP images up to 5 MB each.
- Ten files per mission.

A file over the limit, or one that is not text or an image, such as a PDF or a Word document, is not added. The form says which one and why, and the files that passed stay attached.

The conditions in **It's done when** are written from your sentence, not from the files. If a file changes what "done" means, edit them before you start.

The files are sent to Claude in every round, so a big text file adds to the cost each time. Claude reuses what it has already read, which keeps that low, and the spend limit you pick still applies.

## Try it

Heliarc is free and open source for Mac and Windows. It updates on its own; if you do not have it yet, [download Heliarc](/#download). Missions are explained in [Missions: hand your browser a long task](/blog/ai-browser-agent-long-tasks-missions/).

Full release notes: https://github.com/mikedotJS/heliarc/releases/tag/v0.7.1
