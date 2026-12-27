# BSSEZ Programme Dashboard

A progress dashboard for a BSc Software Engineering Honours programme, with a side menu (a slide-out menu on phones), a Light and Dark theme and a frosted glass look: course tracker, a Study tab with suggested topics and practice tasks for every module, an AI/ML tab with a self-study plan, a weekly study timetable and a pace of 5 hours a week, assessments, final results, and certifications and free courses from Cisco, Anthropic Academy, NETGEAR and Lightware.

Unofficial student project. It is not published by or affiliated with the university. Built with the assistance of Claude (Anthropic).

## Files

- `index.html`, `styles.css`, `app.js`: the page
- `data.js`: the course list, tools, study topics, the AI/ML plan and the certification catalogue (edit this to change the content)

There is no build step and nothing to install. Keep the four files together in one folder.

## Put it online with GitHub Pages (free)

1. Create a GitHub account and a new public repository, for example `bssez-dashboard`.
2. In the repository choose Add file, then Upload files, and drop in the four site files. Commit them.
3. Open Settings, then Pages. Under Build and deployment, set Source to Deploy from a branch, pick the `main` branch and the `/ (root)` folder, and Save.
4. After a minute or two the site is live at `https://YOUR-USERNAME.github.io/bssez-dashboard/`.

The commit history on GitHub also shows how the project changed over time, which is useful evidence for a dissertation.

Quicker option for a test: drag the folder onto https://app.netlify.com/drop.

## How progress is saved

Outside Claude the page saves each visitor's progress in their own browser (local storage) and sends nothing anywhere. Progress stays on that device and browser, is not shared between devices, and is lost if the visitor clears site data. Nobody else can see it.

The theme follows the device (light or dark) until the visitor picks Light or Dark in the menu. That choice, and whether the side menu is collapsed to icons, are remembered in the same way, on that device only.

The frosted glass look (see-through cards and menu with a soft blur over colour glows) is all in `styles.css`. Browsers that cannot blur, and people whose device is set to more contrast or less transparency, get plain solid cards with the same layout.

The page loads its fonts from Google Fonts. Without a connection it falls back to the browser's default fonts.
