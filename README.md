<div align="center">
  <img src="static/icons/logo.png" width="64" height="64" alt="OctoSINT logo">
  <h1>OctoSINT</h1>
  <p><strong>A local-first OSINT investigation workspace built around an interactive link graph.</strong></p>
  <p>Cases, entities, relationships, notes, and evidence stay in SQLite on your machine.</p>
</div>

![Python 3.10+](https://img.shields.io/badge/python-3.10%2B-3776AB?logo=python&logoColor=white)
![Django 5.2](https://img.shields.io/badge/django-5.2-092E20?logo=django&logoColor=white)
![License: MIT](https://img.shields.io/badge/license-MIT-2e6c91)
![Local-first](https://img.shields.io/badge/local--first-no%20cloud-2e6c91)

## Overview

OSINT investigations get messy fast. You end up with dozens of open tabs and notes scattered everywhere, with no easy way to see how a person, account, domain, or piece of evidence fits together.

OctoSINT removes that pain. It gives you a single local investigation board where you can add entities as nodes, connect them, attach notes, sources, and photos, then explore the case as an interactive graph. You can see what links to what at a glance, keep the bigger picture in view, search the board, rearrange it, and return to it without losing the thread.

> **Nothing leaves your machine.** Cases, accounts, notes, sources, and photos are stored in SQLite on your computer. The server listens on localhost only, makes no external requests, and bundles its fonts, icons, and graph engine for offline use. No cloud, no telemetry, no third-party APIs.

<details>
  <summary>Click to view screenshot</summary>
  <img src="./screenshots/login.png" alt="Login Page">
  <img src="./screenshots/workspace.png" alt="Workspace">
</details>

## Features

- **Case management** — create, open, rename, delete, export, and import cases. Imports always create a new case ( no overwrite ! ).
- **Interactive graph** — 37 node types and 11 relationship types; drag to create, connect, edit, move, search, and delete. Pan, zoom, fit, and switch layouts.
- **Conflict-safe saves** — cases use a revision counter, so a stale editor receives a conflict error instead of overwriting newer data.
- **Guardrails** — the client and server validate case size, with limits of 5,000 nodes and 20,000 edges.
- **Photo evidence** — attach up to 12 photos per node (8 MB each, 24 MB total) or use the single-image Photo node. Images are stored as data URLs inside case JSON, so exports carry their evidence.
- **Full-screen photo viewer** — zoom with the on-screen controls, mouse wheel, double-click, or `+`/`-`; drag to pan; switch images with the previous/next buttons or arrow keys.
- **Inline labels** — click a node label on the graph to rename it in place.
- **Node details** — custom fields, notes, tags, and source URLs for every node type; labels and notes for relationships.
- **Local accounts** — administrators manage users, reset passwords, and receive a deleted user's cases. Passwords require at least 8 characters.
- **Incognito mode** — a memory-only board that performs no database, filesystem, or local-storage writes. Export manually to keep the case.
- **Bilingual interface** — complete English and Arabic dictionaries with right-to-left layout.
- **Themes** — light and dark modes, persisted per browser in normal sessions.
- **Configurable shortcuts** — Select and Connect mode keys default to `C` and `V` and can be changed in Settings.

## Requirements

- Python 3.10 or newer
- Django 5.2.7, installed from `requirements.txt`


## Installation

From a local checkout of the repository:

```bash
cd octosint
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python3 server.py --start
```

On Windows, activate the environment with `.venv\Scripts\activate`.

Open <http://127.0.0.1:8787>. On first start, if no administrator exists, the CLI prompts for an admin username and password. Use `--port PORT` to listen on a different local port.

## CLI

Missing usernames and passwords are prompted for.

| Command | Purpose |
| --- | --- |
| `python3 server.py --start [--port PORT]` | Start the local web app |
| `python3 server.py --add-user [USERNAME] [--admin]` | Create an account |
| `python3 server.py --delete-user [USERNAME]` | Delete an account and transfer its cases |
| `python3 server.py --reset-password [USERNAME]` | Set a new password |
| `python3 server.py --list-users` | List local accounts |
| `python3 server.py --version` | Print the version |
| `python3 server.py --help` | Show usage |

When the server is ready, the CLI prints the local URL, process ID, database path, and access scope.

## Data and privacy

| Path | Contents |
| --- | --- |
| `data/octosint.db` | Cases, nodes, edges, accounts, and sessions |
| `data/secret.key` | Generated Django secret |
| `data/exports/` | JSON exports created from a normal session |

- `data/` contains your cases, accounts, and exports. Keep it private, do not share it, and do not edit or delete its files — you could corrupt your data. Back it up regularly.
- Set `OCTOSINT_DATA_DIR` to store data elsewhere. Set `OCTOSINT_SECRET_KEY` to supply a fixed Django secret instead of the generated key file.
- The server listens on `127.0.0.1` and `localhost` only. It uses CSRF protection, a restrictive Content Security Policy, local session cookies, login throttling, and password validation.
- The app has no telemetry and makes no third-party requests. Normal sessions store theme, language, and shortcut preferences in browser storage; nothing is sent off the machine.
- Incognito ignores stored preferences and writes nothing to the database, filesystem, or browser storage.

## Import and export

Cases export as JSON from the dashboard. The same format can be imported from the dashboard or loaded onto the current graph; in-graph imports remain unsaved until you save the case.

```json
{
  "format": "octosint.case",
  "version": 1,
  "case": {
    "title": "Operation Example",
    "description": "Optional summary"
  },
  "nodes": [
    {
      "id": "person-1",
      "type": "person",
      "label": "Jane Doe",
      "x": 100,
      "y": 80,
      "properties": { "fullName": "Jane Doe" },
      "notes": "",
      "tags": ["priority"],
      "sources": []
    }
  ],
  "edges": []
}
```

Node IDs only need to be unique within the file; the server remaps them on import. Unknown node types fall back to `custom`. Gallery images live in `properties.images` as data URLs; single-image nodes use `properties.image`.

Normal-session exports are written to `data/exports/` (or `$OCTOSINT_DATA_DIR/exports/`) and the app shows the full path. Incognito exports use the browser download flow because incognito performs no filesystem writes.

## Keyboard shortcuts

| Action | Key |
| --- | --- |
| Select mode | `C` |
| Connect mode | `V` |
| Close a dialog | `Escape` |
| Previous / next photo | `←` / `→` |
| Zoom photo in / out | `+` / `-` |
| Reset photo zoom | `0` |

Select and Connect shortcuts are single letters or numbers, must differ from each other, and apply immediately. They are ignored while typing in a form field or while a dialog is open. In normal sessions the choice is persisted in the browser; incognito sessions never write it to storage.

## Project layout

```text
core/                 Django app: models, API, views, middleware
octosint/             Django project and settings
templates/            Login and app shell templates
static/css/           Base, shell, graph, and component styles
static/js/            API client, graph engine, cases, settings, users, i18n
static/fonts/         Bundled fonts
static/icons/         UI sprite and node icons
static/vendor/        Cytoscape.js
.github/              CI and Dependabot configuration
server.py             CLI and local development server
manage.py             Django management entry point
data/                 Local database, secret, and exports (created at runtime)
```

## Development

Run the same checks as CI:

```bash
python3 manage.py check
python3 -m compileall -q core octosint server.py manage.py
python3 -m pip check
python3 server.py --version
```

CI tests Python 3.10 through 3.13 and checks frontend ES module syntax with Node 20:

```bash
for file in static/js/*.js; do
  node --input-type=module --check < "$file"
done
```

Frontend changes should also be exercised in a browser, including the console, both themes, English/Arabic layout, and incognito mode where relevant.

## License

Released under the [MIT License](LICENSE). Copyright (c) 2026 o-sec.
