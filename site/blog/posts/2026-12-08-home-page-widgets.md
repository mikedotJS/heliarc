---
title: "A Home page for empty tabs, with widgets you pick"
description: "Heliarc 0.7.0: an empty tab now shows the tabs you just closed, your running mission and widgets for blocked sites, trackers, downloads, reviews, music and folders. Plus Google sign-in fixed."
date: 2026-12-08T18:00:00+01:00
version: "0.7.0"
faq:
  - q: "What does a new tab show in Heliarc?"
    a: "The Home page of the space you are in. It has a field to search or ask, the mission that is running if there is one, the last tabs you closed in that space, and the widgets you picked. Before 0.7.0, an empty tab only showed the Heliarc logo and a few search shortcuts."
  - q: "How do I reopen a tab I just closed?"
    a: "Open an empty tab and click it in Pick up where you left off. It opens in place of the Home page. Cmd+Shift+T on Mac or Ctrl+Shift+T on Windows still reopens the last one. The list starts again when Heliarc restarts."
  - q: "Which widgets can I put on the Home page?"
    a: "Six: Focus (the sites you blocked and whether they are blocked now), Protection (ads and trackers blocked today, hour by hour), Downloads, Reviews (pull and merge requests waiting for you on GitHub or GitLab), Now playing (pause or mute the tab playing sound) and Folder (the links of a sidebar folder you choose)."
  - q: "How do I change the widgets?"
    a: "Click Customize next to Widgets. Drag a widget by its handle, or focus the handle and use the arrow keys. Each widget has a button to make it wide or half width and one to remove it. Add widgets lists the ones you do not have. Changes are saved as you make them, and Reset brings back the default set."
  - q: "Why did Sign in with Google do nothing in Heliarc?"
    a: "Google's button asked the browser for its built-in account picker, called FedCM. Heliarc said it had one but could not show it, so nothing happened. Heliarc 0.7.0 no longer offers FedCM, and Google opens its usual sign-in window instead."
---
An empty tab used to show the Heliarc logo and a line about bangs. In Heliarc 0.7.0 it shows the Home page of your space: the tabs you just closed, what Heliarc is doing for you, and a few widgets you choose. Most of the time you open an empty tab to go somewhere. Now it also tells you where you were.

## What changes

When no page is open in a tab, you see:

- the name of the space and today's date
- a field to type an address or a search, with an **Ask** button for the assistant
- the mission that is running, with its progress and an **Open** button
- **Pick up where you left off**, the last tabs you closed in this space
- your widgets

The page follows your system theme, light or dark, like the rest of Heliarc.

## Pick up where you left off

Close a few tabs, open an empty one, and they are there, newest first, with their site and how long ago you closed them. Click one and it opens in place of the Home page. The first one shows the shortcut that reopens it, Cmd+Shift+T on Mac and Ctrl+Shift+T on Windows.

Each space has its own list. Tabs from the Private space never show up. The list starts again when Heliarc restarts, as Cmd+Shift+T always has. **History** opens your full history.

## Widgets

Six widgets, built on things Heliarc already does:

- **Focus** lists the sites you blocked and says whether each one is blocked now, all day, until a time or paused. **Pause 5 min** opens the blocked sites for five minutes.
- **Protection** counts the ads and trackers blocked today, draws them hour by hour and names the site that triggered the most blocks. Sites you visit in the Private space count in the total but their names are not kept.
- **Downloads** shows the file being downloaded with its progress and a pause button, then the last ones with a button to show them in their folder.
- **Reviews** lists the pull requests and merge requests waiting for your review on GitHub or GitLab. It needs the code host integration from Settings.
- **Now playing** shows the tab playing music or a video, its position, and buttons to pause, mute or go to the tab.
- **Folder** shows the links of a sidebar folder you pick. Your reading list, a trip, a project: pick it from the list in the widget.

Focus, Protection and Downloads are there by default.

### Customize

Click **Customize** next to Widgets. The page becomes its own editor:

1. Drag a widget by its handle to move it. You can also focus the handle with Tab and use the arrow keys.
2. Use the size button to make a widget wide or half width. Two half-width widgets sit side by side.
3. Use the cross to remove a widget. It goes to **Add widgets** below, where **Add** brings it back.
4. In the Folder widget, change the folder from the list at its top.

Every change is saved at once. **Reset** brings back the default set and **Done** leaves the editor.

## Also in Heliarc 0.7.0

### Sign in with Google works again

On sites like Tripo, **Sign in with Google** did nothing. Google's button asks the browser for its own account picker, a feature called FedCM. Heliarc said it supported it but had no picker to show, so the request failed in silence. Heliarc no longer offers FedCM, and Google falls back to its usual sign-in window.

### Always allow scripts on a site

When the assistant wants to run a script on a page, Heliarc asks first. The question now has a third answer, **Always allow on this site**. The assistant then runs scripts there without asking. Clicks that send, pay, delete or publish still ask every time. To undo it, find **Assistant scripts** in the site permissions of Settings and set it to Block or Ask again.

### Cmd+W pressed fast no longer closes Heliarc

Pressing Cmd+W (Ctrl+W on Windows) quickly to close several tabs could close the whole window, and with it Heliarc. Between two tabs, no page had the keyboard for a moment, and the key went to the menu's Close Window. Cmd+W now always closes a tab. To close the window, use Cmd+Shift+W or Ctrl+Shift+W, as in Chrome.

## Who it is for

- Anyone who closes a tab and wants it back a minute later
- People who block distracting sites and want to see when the block ends
- Developers who keep an eye on their review queue
- People who listen to music in a tab they cannot find

For the rest of the sidebar, see [tabs and spaces](/#tabs). Missions are explained in [Missions: hand your browser a long task](/blog/ai-browser-agent-long-tasks-missions/).

## Try it

Heliarc is free and open source for Mac and Windows. It updates on its own; if you do not have it yet, [download Heliarc](/#download).

Full release notes: https://github.com/mikedotJS/heliarc/releases/tag/v0.7.0
