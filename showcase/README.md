# WorkWindow engineering case study

Open [index.html](index.html) from a checkout in any modern browser. The three selectable examples are static and work without an account or network access. The images come from the fictional workspace in the public screenshot gallery.

[Publishing workflow](../.github/workflows/showcase.yml) · [Application setup](../README.md) · [Integration contract](../INTEGRATIONS.md)

GitHub Pages uses GitHub Actions as its source. Only the default branch can deploy. The workflow stages the HTML, stylesheet and two named screenshots, with relative links that work under the repository subpath. The public app build and database settings are separate. To publish a new version, review the changes and merge to main. Use the manual workflow on main to republish.

Keep examples fictional. Do not add deployment credentials, private links, user exports, chat transcripts, analytics or operational logs.
