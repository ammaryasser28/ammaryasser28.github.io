# Bn Yasser · From Zero to SOC Analyst

The source of **[bnyasser.com](https://bnyasser.com/)**: a free SOC learning platform by **Bn Yasser**, SOC Analyst & Cybersecurity Instructor. It takes aspiring analysts from zero to SOC analyst with a roadmap, study notes, hands-on labs and interview prep.

<p>
  <img alt="Notes" src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fbnyasser.com%2Fdiagrams%2Fmeta.json&query=%24.notes&label=notes&color=2747c9&style=flat-square">
  <img alt="Diagrams" src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fbnyasser.com%2Fdiagrams%2Fmeta.json&query=%24.diagrams&label=diagrams&color=6a55e0&style=flat-square">
  <img alt="Courses" src="https://img.shields.io/badge/courses-4-1c9466?style=flat-square">
</p>

The notes are written in Arabic (Egyptian dialect) with every technical term kept in English, and every note also has a full English version.

## Courses

| # | Course | Repo |
|:-:|---|---|
| 1 | Pre-Security | [Pre-Security](https://github.com/ammaryasser28/Pre-Security) |
| 2 | Introduction to Cybersecurity | [Introduction-To-Cyber-Security](https://github.com/ammaryasser28/Introduction-To-Cyber-Security) |
| 3 | Cybersecurity Essentials | [Cyber-Security-Essentials](https://github.com/ammaryasser28/Cyber-Security-Essentials) |
| 4 | SANS SEC450 | [SEC450](https://github.com/ammaryasser28/SEC450) |

## On the site

- Each course laid out as a map of its topics, in reading order
- Interactive, animated diagrams
- Search across every note, down to the section
- Arabic with English terms, or English only
- Reading progress, saved in the browser
- Hands-on labs, step by step with a screenshot of every result

The site updates itself: every change pushed to a course repo shows up on the site automatically.

## How the site is built

- **Each note has its own address**, `/notes/<course>/<note>/`. `tools/pages.mjs` writes a ready-made page there for every note, with the note's text, its own title and description, a link-preview image (`og/`), and structured data, so Google and LinkedIn see the note itself. It also writes `sitemap.xml`, `robots.txt` and `404.html`.
- **The notes index** (`data/manifest.json`) gives every note its address and its "updated" and "added" dates, from the course repos' history. The site reads only this file, never GitHub's API.
- **Scripts and styles** are edited in `assets/app.js`, `assets/visuals.js`, `assets/style.css` and `assets/v2.css`. `tools/assets.sh` minifies them into the `.min` files the pages load and stamps a new `?v=`.
- `.github/workflows/diagrams.yml` runs all of this on every push to the site and within ten minutes of every change to a course repo.

## Adding content

- **A write-up:** put the Markdown in `writeups/<slug>.md` and add it to `data/writeups.json`: `{"slug": "...", "title": "...", "date": "YYYY-MM-DD", "summary": "...", "tags": ["..."], "file": "writeups/<slug>.md"}`. The Write-ups page and its menu item appear with the first one.
- **A lab:** put the lab in `labs/<slug>/lab.md` (the conventions are at the top of `labs/deploy-wazuh-siem/lab.md`) and its screenshots in `labs/<slug>/img/` as WebP, then add it to `data/labs.json` with its category. `tools/labs.mjs` writes its page at `/labs/<slug>/`, its link preview and the Labs page; the workflow runs it on every push. A category shows on the Labs page once it has a lab.
- **A testimonial:** add `{ quote, name, role, url }` to `testimonials` in `ME` in `assets/app.js`. The section appears on the whoami page with the first one.
