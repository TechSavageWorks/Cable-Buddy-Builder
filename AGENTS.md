# Cable Buddy Builder standing instructions

Read first, in this order: this file, [DEVELOPMENT_HANDOFF.md](DEVELOPMENT_HANDOFF.md), then [docs/REPOSITORY_STANDARDS.md](docs/REPOSITORY_STANDARDS.md) (identical in every TechSavageWorks app repo; change it everywhere or nowhere).

## What this is
A Windows desktop app (Electron 44) that builds a print-ready Bambu Studio 3MF of the Cable Buddy v2 patch-panel labels: modules, number strips, loop end caps, the hinged case, and the 14 original v1 attachments. The user picks parts and fit tolerances; the engine builds every mesh locally and lays the parts out on named plates.

## Working with the owner
- The owner does not merge or release by hand. Push a `feat/` (or `fix/`, `docs/`, `chore/`) branch, open the PR, merge when CI is green, then tag and publish the signed release. Merge with `scripts/ship.sh merge <pr>` and release with `scripts/ship.sh release`: `.claude/settings.json` allows exactly these, so the owner is not asked each time (owner request, 2026-12-19). Do not widen that allow list.
- American spelling only, everywhere: UI text, docs, code names and comments (color, center, gray, fiber, normalize, labeled, canceled; never colour, centre, grey, fibre, normalise, labelled, cancelled). Owner rule, 2026-12-20. Keys owned by other programs keep their spelling (Bambu Studio's `filament_colour`). Old saved settings that used British names are still read.
- No emojis in anything written for the owner, including README tiles and status markers (owner rule; it overrides the emoji examples in the shared standard).
- Every code change bumps `version` in `package.json` and `package-lock.json` and adds `docs/releases/v<version>.md`. Documentation-only changes do not bump, tag or publish.
- Never auto-download or auto-restart an update. The banner's Download and Install and restart buttons are the only way in.

## Rules
- Never re-run checks that already passed on unchanged code. The release workflow reuses CI's result for the exact commit; record what was verified, at which commit, in DEVELOPMENT_HANDOFF.md.
- Releases must be signed: `scripts/sign-windows.cjs` (called by electron-builder when `CBB_SIGN=1`) and the release workflow both refuse anything whose Authenticode status is not `Valid`. See [docs/CODE_SIGNING.md](docs/CODE_SIGNING.md).
- Never sign again what is already signed (owner, 2026-12-30): unchanged files keep the signature from the latest release, and a release stops before signing when that fails (`scripts/reuse-signed.cjs`, docs/CODE_SIGNING.md).
- The window loads only from `app://cbb/` through the allowlist in `app/app-protocol.cjs`, under a strict CSP (no inline script or style). A new file type or folder the page needs goes into that allowlist and its test.
- The renderer has no Node access (`contextIsolation`, `sandbox`); desktop actions go through `app/preload.cjs` and IPC handlers that check the sender is the main window.
- Settings are `%APPDATA%\Cable Buddy Builder\settings.json`, written via a temporary file and a rename. An older version must never overwrite settings with a newer `schema`.
- Release asset names (`Cable_Buddy_Builder_<v>_Windows_x64.exe`, `update-manifest.json`), the app ID `com.techsavage3d.cablebuddybuilder` and the repository name are an update contract with installed copies. Do not rename them.
- One look for every window: dialogs use the in-app themed dialog, never native message boxes. A visible UI change updates the README screenshots in the same PR.

## Print design rules (from the Cable Buddy project)
- Never fill the space under a module tongue: it is the path for the Velcro strap. One exception, by the owner's choice: loop end cap M closes its strap opening (`STRAP_FILL` in `geometry.mjs`).
- No islands in any print orientation. Where a part needs support, model a thin snap-off support joined to the part (see `TongueSupportWall`).
- Every module, cap and adapter uses the same connector, so any end fits any other of the same design. v2 (which also fits v1) and v3 have different connectors.
- No magnets and no hinge hardware; the case hinge and clasps are printed.
- `parts/case` holds only our own re-modeled case. Never add third-party case files to this repository.

## Layout
- `app/` the Electron app: `main.cjs` (window, protocol, IPC, updater), `preload.cjs`, `app.mjs` (UI), `viewer.mjs` (three.js view, plates, thumbnails), `window-show.cjs` (when the window appears), `index.html`, `styles.css`, `update-*.cjs` and `update-install.ps1` (updater).
- `app/engine/` the build engine, also usable from Node: `params.mjs` (settings, limits, checks), `build.mjs` (what to build), `geometry.mjs` and `mesh.mjs` (manifold-3d), `text.mjs` (numbers from the bundled font), `layout.mjs` (plates), `bambu.mjs` (3MF writer, flush volumes), `stl.mjs` (STL writer), `case.mjs` (hinge and lock counts, spare strip slots, lid hold-down ribs, lid text), `assembly.mjs` (what the Assembled view shows at each end, and where), `accessories.mjs`, `worker.mjs`, `base/x1c-0.4-pla.json` (project settings).
- `app/engine/slide-v3.mjs` makes the v3 spring finger slides; `v3-parts.mjs` places the finished v3 parts in the Assembled view.
- `parts/` STL inputs in print position (`base`, `case`, `accessories`, and `v3` for the finished v3 parts) and the font with its license.
- `scripts/` layout check and its negative control, signing hook, update manifest, smoke test, `build-3mf.mjs` (CLI), `compare-reference.mjs`, `make-icon.py`, `make-splash.py` (writes `assets/splash.bmp`), `ship.sh` (merge a green PR, start the release).
- `tests/` `node --test` suites: engine, desktop, updater.
- `.github/workflows/` `ci.yml`, `release.yml`, `delete-merged-branches.yml` (shared).
- Root allowlist (enforced by `scripts/check-layout.cjs`): .claude (settings.json only), .github, .gitignore, .gitattributes, AGENTS.md, CLAUDE.md, DEVELOPMENT_HANDOFF.md, README.md, app, assets, docs, parts, scripts, tests, package.json, package-lock.json.

## Commands
```powershell
npm ci
npm start              # run from source
npm run check          # layout, negative control, all tests
npm run build:windows  # unsigned portable EXE in dist\
node scripts/build-3mf.mjs out.3mf [config.json]
```

## Gotchas
- Set `NODE_USE_SYSTEM_CA=0` before `node` or `npm` on the owner's PC; otherwise every start waits 60 to 120 s on the system certificate store.
- Never list `node_modules/...` in `build.files`. electron-builder already adds production dependencies; listing them again put files into `app.asar` twice, the packaged `package.json` came out corrupt and the app quit at start with exit code 1 and no message. Use only `!node_modules/...` exclusions. A desktop test guards this.
- Windows PowerShell started from PowerShell 7 (as the release steps do) inherits PowerShell 7's `PSModulePath` and cannot load `Get-AuthenticodeSignature`. `scripts/sign-windows.cjs` removes `PSModulePath` before its signature check; keep it that way.
- The portable EXE unpacks itself to `%TEMP%` on every start and deletes that folder when the app quits (electron-builder's `portable.nsi`; it cannot be kept). Its splash, `assets/splash.bmp`, covers the wait. `app/window-show.cjs` shows the window only once it has drawn, with a 10 s fallback; never show or maximize it earlier, or a busy PC shows an empty gray window. The smoke test requires `windowPainted` in the health receipt.
- Only one copy of the app runs per user (single-instance lock on the settings folder). A leftover `electron.exe` from a dev run makes the packaged app quit at once, and a stale copy holding the debug port makes CDP calls hang. Close every `electron.exe` before testing.
- To drive the app in tests, start Electron with `--remote-debugging-port` from a background shell; `CableBuddyApp.ready` and `CableBuddyApp.busy` on `window` say when it is idle.
- Do not run `bambu-studio.exe` (even `--help`) for checks while the owner has Bambu Studio open; it can disturb the open project. Check 3MF files structurally instead (`tests/engine.test.mjs`).
- Geometry runs in a module Web Worker; WebAssembly needs `'wasm-unsafe-eval'` in the CSP and the `app://` scheme must stay privileged (`standard`, `secure`, `supportFetchAPI`).
- Color changes do not rebuild geometry: the build key leaves the colors out, and the 3MF is rebuilt only if the colors differ when saving.
- Bambu's plate grid is 1.2 bed widths apart in rows of `columns(n)` plates (`bambu.mjs`); the viewer and the 3MF must agree.
