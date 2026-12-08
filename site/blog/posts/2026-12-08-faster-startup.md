---
title: "Heliarc opens in under a second again, even on a company Mac"
description: "Heliarc 0.7.2: the window and the sidebar show at once when you open Heliarc. On Macs with a company certificate, the launch went from about 10 seconds to under one."
date: 2026-12-08T20:00:00+01:00
version: "0.7.2"
faq:
  - q: "Why did Heliarc take about 10 seconds to open on my Mac?"
    a: "At launch, Heliarc read the certificates your Mac trusts, so that its own connections accept a company's private certificate authority. macOS checks each certificate, and when one points to a company server that cannot be reached, each check waits a few seconds. Heliarc waited for the whole read before opening its window. From 0.7.2 it reads them in the background."
  - q: "Why was the Heliarc window empty for a moment at launch?"
    a: "Heliarc showed its window, then waited for your extensions and the ad blocker before drawing anything in it. In 0.7.2 the sidebar, your folders and your tabs show at once. Only the page of the active tab waits, with a loading indicator on its tab."
  - q: "Do company certificates still work in Heliarc?"
    a: "Yes. Pages already used the certificates of your system. Heliarc's own connections, such as GitLab, GitHub and the filter lists, accept them too once they are loaded, a few seconds after launch."
---
Opening Heliarc could take a while. On some Macs nothing happened for about ten seconds, then an empty dark window appeared for another second or two. It looked like a crash. Heliarc 0.7.2 opens its window in under a second and shows your sidebar right away.

## What was slow

Two things, one after the other.

**Before the window.** Heliarc trusts the certificates your system trusts, including a company's private certificate authority, so that a self-hosted GitLab works in the sidebar. To do that it read every certificate in the macOS keychain at launch. macOS checks each one, and a company certificate can point to an internal server. When that server does not answer, macOS waits three seconds and tries again, three times. Heliarc waited for the end of that read before it did anything else. On the Mac where we measured it, the launch took 10 seconds.

Heliarc now reads those certificates in the background. The window opens without waiting, and company certificates are trusted as soon as the read is done.

**In the empty window.** Heliarc then loaded your extensions, such as Bitwarden or Proton Pass, and the ad blocker before it drew anything. The window stayed empty for one to two seconds. Now the sidebar, your folders and your tabs show at once. The page of the active tab still waits, so your extensions are ready when it loads, and its tab shows a loading indicator in the meantime.

## The numbers

On a Mac with a company certificate and three spaces with their extensions:

| | Before | Heliarc 0.7.2 |
|---|---|---|
| Window appears | about 10 s | 0.6 s |
| Sidebar appears | about 11.5 s | 0.6 s |
| Page starts loading | about 11.5 s | 2.4 s |

On a Mac without a company certificate, the change you notice is the sidebar, which is there as soon as the window opens.

## Try it

Heliarc is free and open source for Mac and Windows. It updates on its own; if you do not have it yet, [download Heliarc](/#download).

Full release notes: https://github.com/mikedotJS/heliarc/releases/tag/v0.7.2
