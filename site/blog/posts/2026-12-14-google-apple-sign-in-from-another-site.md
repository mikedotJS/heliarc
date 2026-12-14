---
title: "Sign in with Google or Apple from any site in Heliarc"
description: "Heliarc 0.7.3 fixes Google's \"this browser may not be secure\" and Apple's failed sign-ins when you reach the sign-in page from another site in the same tab."
date: 2026-12-14T15:00:00+01:00
version: "0.7.3"
faq:
  - q: "Why did Google say Heliarc may not be secure?"
    a: "Google checks that a browser describing itself as Chrome really has what Chrome has. When you came to the Google sign-in page from another site in the same tab, Heliarc lost part of that description on the way. The page saw a Chrome with missing pieces, and Google refused it. Heliarc 0.7.3 keeps the full description on every site the tab visits."
  - q: "Why did Apple say it could not verify my identity in Heliarc?"
    a: "The Apple sign-in form on App Store Connect runs in a frame from another Apple address. When the tab arrived on App Store Connect from another site, that frame had the same missing pieces as the page around it. Heliarc 0.7.3 fixes the page and its frames together. If your password is right and Apple still refuses, try again a few minutes later: Apple slows down repeated attempts in every browser."
  - q: "Did Google sign-in work when I opened it directly?"
    a: "Yes. A Google sign-in page opened in a new tab was not affected. The problem appeared when a site sent you to Google in the same tab, as \"Sign in with Google\" buttons do on Railway, YouTube and many others."
  - q: "Do I need to change a setting?"
    a: "No. The fix works with the default setting \"Look like a plain Chrome\" in Settings, Privacy. Heliarc updates on its own, so restart it once 0.7.3 is downloaded."
  - q: "Does Heliarc send my Google or Apple password anywhere?"
    a: "No. The sign-in happens between the page and Google or Apple, as in Chrome. Heliarc only changes how it describes itself to the page, so that the site sees the browser it expects."
---
Signing in with Google or Apple should be the easy part of using a new browser. In Heliarc it could fail for no clear reason: Google showed "This browser or app may not be secure", and Apple's App Store Connect answered that it could not verify your identity, even with the right password. Heliarc 0.7.3 fixes the cause, which was the same for both.

## What went wrong

Heliarc is built on Chromium, the open source base of Chrome. Sites like Google and Apple look closely at the browser before they let you sign in. They check what it says about itself: its name, its version, and a few objects that every Chrome has in its pages. When something does not add up, they refuse the sign-in to protect your account.

Heliarc already describes itself as a plain Chrome, the same in the page, in its frames and in its background workers. That work is explained in [an earlier post about bot checks](/blog/one-consistent-chrome-hidden-device-names/). It covers the setting **Look like a plain Chrome** in **Settings**, under **Privacy**, which is on by default.

The gap was in one specific path. When a tab moved from one site to another, for example when you clicked **Sign in with Google** on a site and the tab went to accounts.google.com, the new page kept the right name and version but lost the Chrome objects. To Google, that looks like a browser pretending to be Chrome. It answered with the "may not be secure" page.

Opening Google's sign-in page in a new tab worked, because a fresh tab got the full description. That is why the problem seemed random: it depended on how you reached the page.

## What changed in 0.7.3

Heliarc now keeps its full description of itself on every page a tab visits, whatever site it came from, and in the frames of those pages too. Nothing to switch on: it applies to every tab as soon as you run 0.7.3.

A new automatic test opens a page, sends the tab to another site, and checks that the page there still looks like Chrome. It runs with the rest of Heliarc's tests before each release, so this path stays covered.

## Two real cases

**Railway with Google.** You open railway.com, click to sign in with Google, and pick your account. Before 0.7.3, Google stopped there with "This browser or app may not be secure". The tab had come from railway.com, so the Google page was missing part of Heliarc's description. Now the Google page sees the same complete Chrome as in a new tab.

**App Store Connect with Apple.** You work on a local project at localhost, then go to appstoreconnect.apple.com in the same tab and enter your Apple Account. The sign-in form there is a frame from idmsa.apple.com. Before 0.7.3, both the page and that frame were missing the Chrome objects, and the sign-in ended with "Échec de la validation de votre identité" (identity verification failed). Now both describe the same complete browser.

One limit: Apple slows down sign-ins after several failed attempts, in Chrome and Safari as well. If you tried many times today, wait a few minutes before trying again.

## If a sign-in still fails

Most sign-ins should now go through on the first try. If one does not, a few checks help find out why.

**Check your version.** Open **Settings** and look under **Keep Heliarc up to date**: it should say Heliarc 0.7.3 or later. The new version only runs after a restart.

**Check the setting.** In **Settings**, under **Privacy**, **Look like a plain Chrome** should be on. With it off, Heliarc tells sites it is an Electron app, and Google refuses those on purpose.

**Try a new tab.** Open the sign-in page of the service directly in a new tab and sign in there, then go back to the site that sent you. If that works and the button on the site does not, the site is doing something unusual, and a report helps us fix it.

**Tell us.** Heliarc is open source. Open an issue on GitHub with the address of the sign-in page and the message you saw. Leave out your email address and password.

## Who this is for

Anyone who signs in to sites with a Google or Apple account: developers on Railway, Render or App Store Connect, people who sign in to YouTube, and every site with a **Sign in with Google** or **Sign in with Apple** button.

If you use a password manager extension, it keeps working as before. See [how Heliarc runs Chrome extensions](/#extensions) and [its privacy protections](/#privacy).

## Also in Heliarc 0.7.3

This release is a single fix. Everything from [Heliarc 0.7.2](/blog/faster-startup/), including the faster launch and the sidebar shown at once, is unchanged.

## Get it

Heliarc is free and open source for Mac and Windows. It updates on its own: restart it once the update is downloaded. If you do not have it yet, [download Heliarc](/#download).

Full release notes: https://github.com/mikedotJS/heliarc/releases/tag/v0.7.3
