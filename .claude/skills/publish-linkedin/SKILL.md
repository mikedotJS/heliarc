---
name: publish-linkedin
description: Writes the LinkedIn post (French, Michaël's voice) for a Heliarc release, gets the user's OK, then posts it from his own logged-in Heliarc over the Heliarc MCP (no LinkedIn API). Runs after publish-release. Triggers on "post linkedin", "publie sur linkedin", "le post linkedin de la release".
---

# LinkedIn post for a Heliarc release

Goes after `publish-release` (the blog post must be live). Posted on Michaël's personal profile, in French.

1. **Read first**: the user skill `linkedin-post` (its `rules.md` is the source of truth for how to write any LinkedIn post: hook, structure, voice, hashtags, media, first hour), then `guide.md` next to this file (Heliarc corpus and template only; where it disagrees, `linkedin-post` wins), and the release's blog post `site/blog/posts/<date>-<slug>.md` (facts only from there and the commits).
2. **Write** the post from the guide's "Gabarit Heliarc": hook in the first 2 lines, what it changes for the user (not the code), exact UI labels, link to `https://heliarc.weirdscience.dev/blog/<slug>/` in the body. Then run the `unslop` skill on it. No "—" or "–".
3. **Hand it to the admin**: add the draft to `scripts/linkedin/posts.json` (`{ id: "v<x.y.z>", version, title (French, short), blog, text, status: "draft", createdAt, image? }`). `image` is optional: a JPEG under 590 KB in `scripts/linkedin/media/` (path relative to `scripts/linkedin`), e.g. a screenshot of the feature; the user can also add, change or remove it in the admin. The admin attaches it after the text (a link typed after an image would replace it with its preview card), through LinkedIn's own file field caught before the system picker opens. Make sure the admin runs on the Mac (`curl -s 127.0.0.1:4791/api/posts` over `ssh mac-mike`; if not: `cd ~/Dev/re-helium/app/scripts/linkedin && npm ci && nohup node admin.js > /tmp/linkedin-admin.log 2>&1 &`, PATH needs /opt/homebrew/bin). Tell the user in one line: post waiting at http://127.0.0.1:4791. The user edits, rejects or clicks "Valider et publier"; the admin posts through Heliarc itself and keeps the history in `posts.json`. Never publish without that click. `LI_DRY=1` runs the whole path but deletes the LinkedIn draft instead of posting.
4. **Manual fallback / debugging** (what the admin does, through Heliarc MCP, his Heliarc logged in to LinkedIn, space "Home"). From the PC: tunnel `ssh -f -N -L 47831:127.0.0.1:47821 mac-mike`, token in the Mac's `~/Library/Application Support/Heliarc/mcp.json`, client `E:\tmp\hmcp\hmcp.js <tool> '<json>'`.
   - `open_tab` `https://www.linkedin.com/feed/` (space Home), `wait_for` text "Commencer un post", `click` text "Commencer un post".
   - `type` selector `dialog [role=textbox]`, value = the post (`\n` for line breaks; LinkedIn shows them right even though innerText doubles them).
   - `screenshot` selector `dialog`: check the text and the link preview card before going on.
   - `click` the dialog's "Publier" button. The user may be using the Mac: if a tool says "not in front", `switch_tab` and retry in the same command.
   - Abort path: close button "Ignorer", then "Supprimer" in the "Enregistrer ce post en tant que brouillon ?" dialog.
5. **Check** after the user published: the post shows under "Envoyés" with its link; open `https://www.linkedin.com/in/michael-romain/recent-activity/all/`, confirm the post is on top, reply in one line with its link.

Pace: one post per release, never a burst of actions. LinkedIn's terms forbid automation; low volume from his real session keeps the risk low.
