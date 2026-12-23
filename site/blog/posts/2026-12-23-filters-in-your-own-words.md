---
title: "Filter your feeds in your own words in Heliarc"
description: "Heliarc 0.8.0 adds experimental filters: write what you don't want to see on a site, preview what would be hidden, then turn it on."
date: 2026-12-23T12:00:00+01:00
version: "0.8.0"
faq:
  - q: "What do I need to use filters?"
    a: "Your own Jev key, from typesafe.ai. Jev is the service that judges each post. Heliarc keeps the key encrypted on your computer. A Claude key is optional: with one, Claude turns your sentence into a more precise definition."
  - q: "What is sent, and to whom?"
    a: "Nothing until you try a filter. Then Jev receives the text of the posts near your screen, and their picture if you allow it. With a Claude key, Claude receives only your sentence. Nothing is sent from the Private space, and no post from a private Instagram or X account."
  - q: "Which sites does it work on?"
    a: "Instagram, YouTube, X, Reddit, and other sites that show a list of articles or posts. Some home pages are only partly covered."
  - q: "What happened to the clickbait filter?"
    a: "It is now an ordinary filter called Clickbait and ragebait. If you had it turned on, it stays on for the same sites."
---
Sometimes you like a site but not some of what it shows you. Heliarc 0.8.0 lets you write, in your own words, what you no longer want to see there. This feature is **experimental**.

## How it works

Open the site, then click **Filter this site** at the bottom of the sidebar. Type a sentence, such as "politics" or "reaction videos". Heliarc marks on the page the posts that would go, before hiding anything.

If one is wrong, press **Keep this one**. You can also point at a post to hide it. The filter learns from both. Choose how strict it should be, then turn it on.

## Your privacy

Filters need your own Jev key, from typesafe.ai. Jev receives the text of the posts near your screen, and their picture if you allow it. Nothing is sent before you try a filter, and nothing from the Private space.

No post from a private Instagram or X account is sent. On other sites, Heliarc can't tell what is private, and says so: don't use a filter on your mail or work tools.

## What to expect

Filters can get it wrong, and some pages are only partly covered. If a site behaves badly, turn the filter off and [open an issue](https://github.com/mikedotJS/heliarc/issues).

## Get it

Heliarc is free and open source for Mac and Windows. It updates on its own: restart it once the update is downloaded. If you do not have it yet, [download Heliarc](/#download).

Full release notes: https://github.com/mikedotJS/heliarc/releases/tag/v0.8.0
