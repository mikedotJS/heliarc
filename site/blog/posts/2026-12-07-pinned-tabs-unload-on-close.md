---
title: "Pinned tabs that stay pinned when you close them"
description: "Heliarc 0.6.1: closing a pinned tab unloads its page but keeps it in your sidebar, back on the page you pinned. Plus folder tools for the AI assistant."
date: 2026-12-07T18:00:00+01:00
version: "0.6.1"
faq:
  - q: "What happens when I close a pinned tab in Heliarc?"
    a: "The page is unloaded to free memory, and the tab stays in your pinned list, greyed out. It goes back to the page you pinned it on. Click it to load that page again. Before 0.6.1, closing a pinned tab removed it from the sidebar."
  - q: "How do I remove a pinned tab for good?"
    a: "Unpin it first, then close it. Right-click the tab and choose Unpin tab, or click the pin button on its row. Once it is a regular tab, closing it removes it, and Cmd+Shift+T or Ctrl+Shift+T can still bring it back."
  - q: "Does closing a pinned tab lose the page I was on?"
    a: "It sends the tab back to the page you pinned it on, the same way a pinned tab does after 10 minutes away. If you want to keep a page you reached inside a pinned tab, open it in a new tab or pin that page instead."
  - q: "Can the AI assistant organize my sidebar folders?"
    a: "Yes. Ask Heliarc, missions and external assistants connected over MCP can now list your folders, rename them and delete them. Deleting a folder keeps its tabs, pinned, and you can undo it from the sidebar."
  - q: "Why do some embedded apps work now with third-party cookies blocked?"
    a: "Some embedded content needs a cookie of its own to run, like the artifacts in Claude's web app. Heliarc now keeps partitioned cookies, which a site can only read inside the page that shows it, so they cannot follow you to other sites. Other third-party cookies are still blocked."
---
Pinned tabs are the pages you come back to every day: your mail, your calendar, a team chat, a dashboard. In most browsers, closing one by habit with Cmd+W removes it, and you have to find it and pin it again. Heliarc 0.6.1 changes that: closing a pinned tab only unloads it. It stays in your sidebar, ready for the next time.

## What changes

A pinned tab in Heliarc now works like a link in a sidebar folder:

- closing it frees the page and the memory it used
- the tab stays in the pinned list at the top of your sidebar, greyed out
- it goes back to the page you pinned it on
- clicking it loads that page again

This is how Arc treats pinned tabs, and it is what you would expect from something you chose to keep. The close button, Cmd+W on Mac, Ctrl+W on Windows and the **Close tab** item of the right-click menu all do the same thing.

The rest of this release gives the AI assistant tools for your sidebar folders, makes some embedded apps work with third-party cookies blocked, and lets you remove a mission from the sidebar.

## How it works

### Pin a tab

There are three ways to pin a tab:

1. Hover a tab in the sidebar and click its pin button.
2. Right-click the tab and choose **Pin tab**.
3. Drag the tab into the pinned list, above your folders.

When you pin a tab, Heliarc remembers the exact page it shows. That is the page the tab goes back to. If you browse elsewhere inside a pinned tab and leave it alone for 10 minutes, it returns to that page on its own. Right-click it and choose **Back to pinned page** to do it at once.

### Close a pinned tab

Close it any way you like. The page is unloaded, the tab stays in the pinned list and turns grey. If it was the tab in front, Heliarc shows the next tab of the same space, as it does when you close any tab.

Click the grey tab later and the pinned page loads again. Your sign-in is still there, because closing a tab never touches your cookies.

### Remove a pinned tab for good

Unpin it first: click the pin button on its row again, or right-click and choose **Unpin tab**. It becomes a regular tab in today's list, and closing it removes it. If you change your mind, Cmd+Shift+T or Ctrl+Shift+T reopens it, up to the last 25 closed tabs.

### In the Private space

Nothing changes there. Closing a tab in the Private space still removes it, so nothing from that space is kept.

## A concrete scenario

You keep four tabs pinned: your mail, your calendar, a project board and a music player. At the end of a long afternoon you clean up with a quick run of Cmd+W. Before, that removed your pinned tabs along with the rest, and the next morning you had to find and pin them again.

With 0.6.1, the regular tabs are gone and the four pinned tabs are still at the top of the sidebar, unloaded, each one back on its home page. The board you had scrolled deep into is on its start page again. In the morning you click your mail and it loads, already signed in.

## Also in Heliarc 0.6.1

### The assistant can organize your folders

The assistant built into Heliarc, and missions, can now see the folders of your sidebar. They can list them with the number of tabs in each, rename one, or delete one. Deleting a folder keeps its tabs open, pinned, and the sidebar offers **Undo** for a few seconds, as when you delete a folder yourself.

The assistant also sees which folder each tab is in. You can ask "rename my Trip folder to Lisbon 2027" or "delete the empty folders" in the command bar.

External assistants connected over MCP, like Claude Desktop or Claude Code, get the same two tools: `list_folders` and `organize_folder`. See [the AI features](/#ai) for how to connect one.

### Embedded apps that need their own cookie

With **Block third-party cookies** on, Heliarc removed every cookie an embedded frame tried to set. That stops trackers, but it also broke content that needs a cookie to run inside the page, like the artifacts in Claude's web app.

Heliarc now keeps partitioned cookies. A partitioned cookie is stored for one pair: the embedded site and the site that shows it. The same embed on another site gets a different, empty jar, so it cannot follow you from site to site. Chrome allows these cookies with third-party cookies blocked, and Heliarc now does the same. All other third-party cookies are still removed. More on this in [privacy](/#privacy).

### Remove a mission from the sidebar

The mission panel has a new **Remove from the sidebar** button. If the mission is still running, paused or waiting for you, Heliarc stops it first, so nothing keeps working where you cannot see it. Missions came in 0.6.0, see [Missions: hand your browser a long task](/blog/ai-browser-agent-long-tasks-missions/).

## Who it is for

- People who live in a few pinned tabs and close tabs by reflex
- Anyone coming from Arc, who expects pinned tabs to behave this way
- People who use the assistant to keep their sidebar tidy
- Anyone who keeps third-party cookies blocked and ran into an embed that would not load

If you use folders as saved links, pinned tabs now follow the same rule: [folder links that stay put](/blog/folder-links-stay-reopen-closed-tab/) explains it for folders. For the rest of the sidebar, see [tabs and spaces](/#tabs).

## Try it

Heliarc is free and open source for Mac and Windows. It updates on its own; if you do not have it yet, [download Heliarc](/#download).

Full release notes: https://github.com/mikedotJS/heliarc/releases/tag/v0.6.1
