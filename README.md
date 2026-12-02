# workdash.life

The work dashboard. Two parts on one page:

1. A simple work dashboard that works now (`js/dash.js`): today's focus list, a focus timer, quick notes, work links, a plain-text daily summary, and backup / restore / erase. All state lives in the browser's localStorage under `workdash.v1`, always inside try/catch. Nothing is sent anywhere.
2. The connected work dashboard, clearly labeled Planned (mid to late 2027). That part is not built. The story comes from https://claudebomb.com. The personal dashboard is at https://personaldash.life.

App extras: `manifest.webmanifest`, `icons/`, `sw.js` (network first, cache only as an offline fallback). Light and dark follow the device setting.

Static site: `index.html`, `css/style.css`, `js/dash.js`, `js/app.js`, `js/hmr-dock.js`, `favicon.svg`. No build step, no external fonts or CDNs.

- Part of the HMR family of websites: https://hmrfamily.life
- Design picker (bottom left): three looks and a four-level rating, stored in the browser's localStorage. `?design=1` to `?design=3` picks a look.
- `js/hmr-dock.js` is the shared bottom dock (Design, Funsies, React). It is copied from hmrfamily.life and replaced when that file is upgraded.
- Deploy: any static host. `CNAME` is set to `workdash.life`.
- Content comes only from pages that already exist on the HMR source pages and https://claudebomb.com. Claims are labeled as established science, HMR's view, or open.
- Join us on Discord: https://discord.gg/gEnC8TpNc
