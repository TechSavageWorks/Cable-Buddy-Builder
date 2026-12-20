# Development handoff

## Current state
- **Version:** 0.1.16 (published 2026-12-20): Open in Bambu Studio (footer, Ctrl+B) writes the 3MF to `Documents\Cable Buddy Builder` (`openedProjectPath`, never overwrites) and starts Bambu Studio itself (`app/bambu-launch.cjs`: a program the user picked in `%APPDATA%\Cable Buddy Builder\bambu-studio.json`, then Program Files, Program Files (x86) and Local\Programs), else the .3mf file association; when neither works the themed dialog offers Find Bambu Studio. IPC `cbb:open-in-bambu` takes only ZIP bytes; `cbb:open-file` uses the same launcher. Not run against a real Bambu Studio here (no Windows); checked in a browser with a stand-in for the desktop layer. 0.1.15 (published 2026-12-20): the snap bump on the centre key has its own height, `KeyBump` (default 0.35). It was `DetentDepth + KeyGap - BumpClear` (1.05), but the key holds the strip within about 0.26 mm of the wall, so the bump could not ride over the channel back; the owner's strips slid in at the ends and the middle had to be pressed in from the front. Modules unchanged. The fit test block now has the snap groove in its key channels and the fit strips the key bump (owner asked for a test piece quicker than a module). 0.1.14 (published 2026-12-20): `strips.enabled` now covers only the numbered strips; `strips.blanks` print either way (`stripPlan`), the Blank strips stepper stays enabled, and the tick box reads Print numbered strips. 0.1.13 (published 2026-12-19): dovetail centre keys on the strip back slide down channels in the pocket wall (`KeyCount` 0-3 at x = CX + k*PITCH behind the walls between ports, `KeyWidth`, `KeyDepth`, `KeyLength`, `KeyGap`; `keyOffsets`, `stripKey`, `keyChannel` in `geometry.mjs`); with a centre key the snap bump and groove move onto the key and the channel back; key ends and channel end at 45 degrees. Behind the middle wall the module is hollow from about z -9.5 and 1 mm back, which is why `KeyLength` stops at 8.5. Parameters can set their own `unit` (`KeyCount` has none). 0.1.12 (published 2026-12-19): printed strips were squeezed by the pocket ends and bowed out (owner's photos); default `StripGap` 0.15 to 0.25 (max 0.60, fit test 0.20 to 0.35) and new `StripFootChamfer` 0.30, a 45 degree chamfer on the short edges of the face that prints on the bed (strip and fit strip). Saved settings keep a gap the owner set. 0.1.11 (published 2026-12-19): the vendor names in the Numbering list and its tip are corrected against vendor documents (see Port numbering sources below); MikroTik CRS326 moves to top even and bottom odd, vertical-numbered patch panels join top odd, and top row first names standard 48-port patch panels. 0.1.10 (published 2026-12-19): the top and bottom strips turn their numbers separately (`strips.turn` top, `strips.turnBottom` bottom; settings without `turnBottom` use `turn` for both); the Numbering list names the vendors that number their ports each way. 0.1.9 (published 2026-12-19): number strips get four numbering orders (`strips.numbering`: `oddEven`, `evenOdd`, `inOrder`, `rows`, the whole top row first), a turn for every number (`strips.turn`: 0, 90, 180, 270 clockwise) and Flip strips (`strips.flip`: the numbers run the other way and turn half round, for modules hung upside down); the Numbering list shows the first module's numbers for each choice. 0.1.8 (published 2026-12-19): number strips follow the Modules count even with Print modules unticked, so strips print on their own; a build with nothing to print clears the old plates from the view. 0.1.7 (published 2026-12-19): the Assembled view picks the main module (RJ45, SFP long, SFP and LC long) and the part on each end, including adapters with a second module (`app/engine/assembly.mjs`); loop end cap M closes its strap opening at the owner's request (`STRAP_FILL`). 0.1.6 (published 2026-12-19): Print modules and Print the case tick boxes (`modules.enabled`, `case.enabled`; old 0 modules or No case settings open unticked), loop end caps listed and plated with the attachments. 0.1.5 (published 2026-12-19): loop end cap M keeps the Velcro strap slot open (the loop tab and brace had covered it, leaving 0.3 mm); the Assembled view shows cap M without its snap-off support. 0.1.4 (published 2026-12-19): Show chips for each part in the Assembled view, plates in neat rows, Save STLs (one STL per distinct part into a new folder), and Hinges (1-5) and Locks (0-6) on the case with one clasp per lock. 0.1.3 (published 2026-12-18): the portable EXE shows a Starting splash while it unpacks; the window appears once it has drawn (10 s fallback) instead of as an empty grey box; updates wait up to 5 minutes for the new version's window. 0.1.2 (published 2026-12-18): the 3D view keeps each view's camera (Assembled, Print plates) when settings change; Home or double-click fits it again. Print beds are see-through and the selected plate has a border. 0.1.1 was the first published beta (released 2026-12-18). 0.1.0 was built but never published: its release run stopped at the signature check, and its tag was removed.
- **Repository and update feed:** `TechSavageWorks/Cable-Buddy-Builder` (public source and releases). The in-app updater reads `/releases/latest` and that release's `update-manifest.json`.
- **Branches:** only `main`. `feat/first-beta` (0.1.0), `fix/sign-check` (0.1.1), `fix/keep-view` (0.1.2, PR #4), `feat/clear-start` (0.1.3, PR #6), `feat/assembly-toggles` (0.1.4, PR #7) and `fix/loop-cap-strap-slot` (0.1.5, PR #10) and `feat/loop-caps-with-attachments` (0.1.6, PR #11) and `feat/assembly-attachments` (0.1.7, PR #12) and `fix/strips-without-modules` (0.1.8, PR #13) and `feat/strip-turn-and-order` (0.1.9, PR #14) and `chore/ship-allow-rule` (PR #15) and `feat/turn-per-side` (0.1.10, PR #16) and `fix/vendor-numbering` (0.1.11, PR #17) and `fix/strip-length` (0.1.12, PR #19) and `feat/strip-center-key` (0.1.13, PR #21) and `feat/blank-strips-alone` (0.1.14, PR #23) and `fix/key-bump` (0.1.15, PR #25) and `feat/open-in-bambu` (0.1.16, PR #27) were merged by fast-forwarding `main` to the tested commit (from PR #15 on with `scripts/ship.sh merge`, which `.claude/settings.json` allows without asking the owner), so each release reused that commit's CI result.
- **Platform:** Windows 10 and 11, x64, one portable EXE. Electron 44.4.5, electron-builder 26.15.3, Node 22 in CI.

## Commands
```powershell
$env:NODE_USE_SYSTEM_CA = '0'   # owner's PC only; avoids a 60-120 s wait on every node start
npm ci
npm start
npm run check          # layout check, negative control, engine + desktop + updater tests
npm run build:windows  # unsigned dist\Cable_Buddy_Builder_<v>_Windows_x64.exe
node scripts/build-3mf.mjs out.3mf [config.json]
node scripts/compare-reference.mjs "<Cable Buddy v2 folder>"   # compares engine parts with the verified v2 files
```

## Where things live
| What | Where |
| --- | --- |
| Settings | `%APPDATA%\Cable Buddy Builder\settings.json` (`schema` 1: `config`, `theme`, `lastFolder`, `shown`, `assembly`) |
| Window state | `%APPDATA%\Cable Buddy Builder\window-state.json` |
| Update downloads, helper logs | `%APPDATA%\Cable Buddy Builder\updates` |
| Bambu project settings | `app/engine/base/x1c-0.4-pla.json` (X1 Carbon, 0.4 mm nozzle, PLA; from the proven v2 print profile) |
| Saved STL files | `Cable Buddy STLs - ...` folder inside the folder picked; IPC `cbb:save-files` in `main.cjs`, checks in `desktop-policy.cjs` (`checkPartFiles`, `freshFolder`) |
| Part meshes | `parts/base`, `parts/case`, `parts/accessories` (STL in print position, z = 0, centred) |

## How a build works
1. The UI (`app/app.mjs`) keeps one config object and sends it to the worker (`app/engine/worker.mjs`).
2. A preview builds the assembled module and the first two strips. A full build (Print plates or Save 3MF) builds everything: modules and loop caps from `parts/base` with the tolerance settings applied, strips and numbers from `text.mjs`, the case from `parts/case`, attachments from `parts/accessories`.
3. The case's hinges and locks are rebuilt by `case.mjs`: each original unit is cut out of its 15 mm edge band, the gap filled with plain wall, and copies of the centre unit placed at evenly spaced positions (unit spacing 43.68 mm). At 5 hinges and 3 locks the original mesh is used unchanged.
4. `layout.mjs` packs each group onto 256 mm plates in rows that share one left edge (`gridPack`, falling back to shelf packing), clear of the keep-clear corner (18 x 28 mm plus 1.5 mm) and, for two-colour strips, the prime tower. `checkPlates` rejects overlaps and parts off the bed.
5. `bambu.mjs` writes the 3MF; `stl.mjs` writes binary STLs for Save STLs: one object per part group, named plates, three filaments (body, strip, numbers) and flush volumes from Bambu's own formula.

## Known limitations
- The 3MF has been checked structurally (files, settings keys, colours, flush matrix, closed meshes, gaps) and against a Bambu-sliced reference, but this build has not yet been opened and sliced in Bambu Studio on the owner's PC, and nothing from it has been test-printed.
- Only the X1 Carbon 0.4 mm PLA base settings ship. Other printers work by switching the printer in Bambu Studio; plates assume a 256 x 256 mm bed.
- The v1 attachments are fixed meshes: the tolerance settings change modules, strips and loop caps, not the attachments or the case.
- Cases with other hinge or lock counts than 5 and 3 are rebuilt by boolean surgery and checked for closed meshes, but none has been test-printed yet.
- No installer: the app is one portable EXE that updates itself in place.

## Verified
| Check | Result | Code |
| --- | --- | --- |
| `node --test tests/` (engine 11, desktop 8, updater 20 + 1 skipped off hosted Windows) | pass | working tree before the first commit, 2026-12-18 |
| Desktop tests after the signing fix (10, including a real signature read through PowerShell 7) | pass | 3fcaaef |
| Layout check and negative control (stray root file, over-long AGENTS.md) | pass | same |
| Full 3MF with every part and attachment (10 plates) checked against the proven profile | pass | same |
| Packaged portable EXE opens and reports ready (`scripts/windows-smoke.ps1`) | pass on hosted Windows | 5c14c9d, CI run 50373815780 |
| Azure sign-in (OIDC) and signing of `app/update-install.ps1` in the release workflow | pass | 5c14c9d, release run 50374566834 |
| Signature check inside the build hook (Windows PowerShell started from PowerShell 7) | failed on 5c14c9d; fixed and tested in 0.1.1 | `tests/desktop.test.cjs` |
| Signed release: James Paull signature on the app, `elevate.exe` and the portable EXE; packaged window smoke test; hosted copies byte-identical; EXE sha256 `93dd0b7a...f935` in the manifest and SHA256SUMS | pass | 3fcaaef, tag v0.1.1, release run 50381394340 |
| See-through beds and border highlight in Print plates, viewed from above and below (browser capture); README hero, plate and plates-dark recaptured | pass | c8aa338 (PR #4) |
| Camera kept after a settings change in both views and across tab switches; old code snapped back (browser run, pixel compare); `npm run check` 41 pass, 1 skipped off Windows | pass | c8aa338 (PR #4); CI run 50398579211 on main |
| 0.1.4 working tree: Show chips hide and show each part and persist across a reload (browser run); STL ZIP of 27 files with valid sizes; plates row test fails on the old `layout.mjs` and passes on the new one; same plate count or fewer on 16 configs with 0 `checkPlates` issues; case rebuild at defaults within 0.53 mm3 of the original on all 8 case parts; `npm run check` 46 pass | pass | `feat/assembly-toggles` before commit |
| After merging main (0.1.3) into PR #7: `npm run check` 49 pass, 1 skipped off Windows; hosted CI green | pass | 563ca8e, CI run 50415382180 |
| Signed release 0.1.4: built, signed and smoke-tested by the release workflow, started from `main` by workflow_dispatch (tag v0.1.4 created by the workflow); EXE sha256 `6b5df31a...c863` | pass | 563ca8e, tag v0.1.4, release run 50416432735 |
| Loop cap M strap path (x face-2.9 to face+0.9, y Y0 +-7.25, z -14 to -10.8) holds 0 mm3 of solid, was 162 mm3; cap still one piece; new engine test and settings checks fail on the old code; `npm run check` 50 pass, 1 skipped off Windows | pass | d0f3c08 (PR #10); CI run 50453211897 |
| Signed release 0.1.5: built, signed and smoke-tested by the release workflow, started from `main` by workflow_dispatch; EXE sha256 `1dc538dd...cdc9` | pass | d0f3c08, tag v0.1.5, release run 50453663873 |
| 0.1.6: tick boxes keep counts and sizes, old settings convert, a build with modules and case unticked gives only the Attachments plate; loop caps on the Attachments plate; `npm run check` 51 pass, 1 skipped off Windows; README screenshots recaptured | pass | f5638d5 (PR #11); CI run 50454194948 |
| Signed release 0.1.6: built, signed and smoke-tested by the release workflow, started from `main` by workflow_dispatch; EXE sha256 `63a73ebb...b336` | pass | f5638d5, tag v0.1.6, release run 50454809790 |
| 0.1.7: every Assembled view pose matches its joint (end parts against the base caps, overlap 0.85 to 1.00; SFP modules against the RJ45 module; second modules beyond adapters interlock without clashing; the extension offset of 121.7 mm is the best fit, 0.974); five end and module combinations drawn and fitted in the browser with no page errors; picks kept across a reload; `npm run check` 52 pass, 1 skipped off Windows | pass | 6391ff3 (PR #12); CI run 50455684072 |
| Loop cap M strap opening (x face to face+0.9, y Y0 +-7.25, z -14 to -10.8) fully solid in print and view, cap one piece, genus 3 to 1 (only the hanging hole left); `npm run check` 52 pass, 1 skipped | pass | 6391ff3 (PR #12); CI run 50455684072 |
| Signed release 0.1.7: built, signed and smoke-tested by the release workflow, started from `main` by workflow_dispatch; EXE sha256 `216bd5ee...568d` | pass | 6391ff3, tag v0.1.7, release run 50456200492 |
| 0.1.8: strips-only build gives one 2 colour strip plate with 2 strips per counted module; the new test and the updated tick box test fail on the old `build.mjs`; in the browser, strips only shows Plate 1 of 1 with the Modules count still editable, and nothing chosen shows No plates with the plate list hidden; `npm run check` 53 pass, 1 skipped off Windows | pass | 2686a90 (PR #13); CI run 50457221276 |
| Signed release 0.1.8: built, signed and smoke-tested by the release workflow, started from `main` by workflow_dispatch; EXE sha256 `90c0ab97...8ab9` | pass | 2686a90, tag v0.1.8, release run 50457794448 |
| 0.1.9: the four numbering orders give the expected labels for 2 modules; bad saved values fall back (oddEven, 0, not flipped); sideways AB11 labels fit inside the strip face with 0.5 mm to spare; a flipped strip puts the first label at the other end and has the same ink as a half turn; both new tests fail on the old `geometry.mjs` or `build.mjs`; in the browser, Top even, Turn 90 and Flip strips draw as expected in the Assembled view, the Numbering list follows the first number (from 0 it reads Top even, bottom odd: 0 2 4 / 1 3 5), no page errors; README screenshots retaken; `npm run check` 55 pass, 1 skipped off Windows | pass | d76d9dd (PR #14); CI run 50462020572 |
| Signed release 0.1.9: built, signed and smoke-tested by the release workflow, started from `main` by workflow_dispatch; EXE sha256 `da20186f...7a8d` | pass | d76d9dd, tag v0.1.9, release run 50463166756 |
| `scripts/ship.sh`: refuses a non-numeric PR and a closed PR (#14); `.claude/settings.json` parses and allows only `scripts/ship.sh merge *` and `scripts/ship.sh release`; layout check and its negative control pass with `.claude` allowed | pass | e576712 (PR #15) |
| 0.1.10: top turn 0 and bottom turn 90 give upright top numbers and taller sideways bottom ones; a 0.1.9 setting with only `turn` turns both strips; the new test fails on the old engine; in the browser the two turn rows and the vendor names in the Numbering list work with no page errors; `npm run check` 56 pass, 1 skipped off Windows; README screenshots retaken | pass | 213cfea (PR #16) |
| Signed release 0.1.10: built, signed and smoke-tested by the release workflow, started from `main` by workflow_dispatch; EXE sha256 `33b6e9ce...75c4` | pass | 213cfea, tag v0.1.10, release run 50465166152 |
| 0.1.11: in the browser the Numbering list reads Cisco, UniFi, HPE Aruba, Netgear, vertical-numbered patch panels and Juniper from 0 on top odd; MikroTik CRS326 on top even; standard 48-port patch panels on top row first; the tip matches, no page errors; `npm run check` 56 pass, 1 skipped off Windows; README screenshots retaken | pass | f54dcc1 (PR #17) |
| Signed release 0.1.11: built, signed and smoke-tested by the release workflow, started from `main` by workflow_dispatch; EXE sha256 `957478ca...0e1b` | pass | f54dcc1, tag v0.1.11, release run 50468355282 |
| 0.1.12: default strip is 0.61 mm shorter than its pocket along the back (was 0.51); the face ends are cut back by the chamfer and the back keeps its full length; the new test fails on the old engine; `npm run check` 57 pass, 1 skipped off Windows | pass | da0ad7d (PR #19) |
| Signed release 0.1.12: built, signed and smoke-tested by the release workflow, started from `main` by workflow_dispatch; EXE sha256 `440379d6...274e` | pass | da0ad7d, tag v0.1.12, release run 50475098366 |
| 0.1.13: keyed strip clears the module in both pockets (1 and 3 keys); the key alone pulled 0.5 mm out hits its channel (the 0.15 mm gap allows about 0.26 mm first); a cut through the key shows 1.2 mm of wall between the channel end and the hollow behind the middle wall; the new test fails on the old engine; the Centre key card shows in the browser with no page errors; `npm run check` 58 pass, 1 skipped off Windows | pass | d86305a (PR #21) |
| Signed release 0.1.13: built, signed and smoke-tested by the release workflow, started from `main` by workflow_dispatch; EXE sha256 `6983cb8a...9c85` | pass | d86305a, tag v0.1.13, release run 50502479205 |
| 0.1.14: blanks only (numbered strips off, 2 blanks) plan and plate hold only the two blanks; numbered off with no blanks gives no strips; the new test fails on the old engine; in the browser the Blank strips stepper stays enabled with the tick off and the summary reads 2 blank strips, no page errors; `npm run check` 59 pass, 1 skipped off Windows | pass | 82709fc (PR #23) |
| Signed release 0.1.14: built, signed and smoke-tested by the release workflow, started from `main` by workflow_dispatch; EXE sha256 `dc968a6e...6e73` | pass | 82709fc, tag v0.1.14, release run 50558224167 |
| 0.1.15: a keyed strip lifted 2, 3 and 5 mm and moved 0.22 mm out clears the module (the old 1.05 mm bump hit it by 1.85 mm3); seated and pulled up without moving out, the bump catches; the new test fails on the old engine; the fit strip at the default gap clears its pocket, slides past the bump and clicks into the groove (the click fails on the old engine); `npm run check` 61 pass, 1 skipped off Windows | pass | edef47a (PR #25) |
| Signed release 0.1.15: built, signed and smoke-tested by the release workflow, started from `main` by workflow_dispatch; EXE sha256 `06130357...52b0` | pass | edef47a, tag v0.1.15, release run 50569273420 |
| 0.1.16: launcher unit test (install paths, picked program first, a gone program skipped, fresh file names that cannot leave the folder, only ZIP bytes); in a browser with a stand-in desktop layer the button hands over the built 3MF (starts PK) and, when opening fails, shows Bambu Studio was not found with Find Bambu Studio; not tried against a real Bambu Studio; `npm run check` 62 pass, 1 skipped off Windows | pass | 033cd07 (PR #27) |
| Signed release 0.1.16: built, signed and smoke-tested by the release workflow, started from `main` by workflow_dispatch; EXE sha256 `fe2e7223...dd23` | pass | 033cd07, tag v0.1.16, release run 50573289521 |
| Signed release 0.1.2: built, signed and smoke-tested by the release workflow, started by hand from `main` because this cloud session's git proxy refused the tag push (the workflow created tag v0.1.2 on the built commit); EXE sha256 `9d578300...2112` | pass | c8aa338, tag v0.1.2, release run 50398710632 |
| Window shown only once drawn: a stand-in window with a fake clock stays hidden after the page loads, is shown when drawn, is maximized only then, is shown anyway 10 s after loading if it never draws, and stays hidden after closing; wiring, smoke and updater-wait checks; splash file check. The same three tests fail on 0.1.2's files (negative control). Desktop 13, updater 20 + 1 skipped off hosted Windows, layout check and its negative control | pass | 8a19867 (PR #6) |
| Locally built portable EXE shows the Starting splash, centred at 640 x 360, from 0.3 s after launch until unpacking ends (5.1 s on an idle PC); the window path was not run locally because the owner's copy held the one-copy lock | pass | same |
| Hosted CI on the PR: 44 tests pass, 1 skipped; packaged smoke test passes with the new `windowPainted` requirement (the window had drawn before it appeared) | pass | 8a19867, CI run 50412042734 |
| Signed release 0.1.3: James Paull signature on the app, `elevate.exe`, the portable EXE and `app/update-install.ps1`; packaged smoke test; downloaded EXE matches GitHub's digest, SHA256SUMS and the manifest (sha256 `65443ccc...2007`), signature Valid and timestamped | pass | 8a19867, tag v0.1.3, release run 50412695574 |

## Approvals on record (history, not standing permission)
- 2026-12-18: the owner asked for a Cable Buddy app of its own, in a new public repository, with code signing and full releases (push, PR, merge when green, tag and publish).
- 2026-12-18: the owner approved deleting the unpublished `v0.1.0` tag after 0.1.1 shipped (done).
- 2026-12-18: the owner approved making slow starts clearer (a Starting splash, the window shown only once drawn) as 0.1.3, after PR #5 merged.

## Releasing from a cloud session
- The session's git proxy refuses tag pushes (HTTP 403). Start the release workflow from `main` instead (`workflow_dispatch`); it creates the `v<version>` tag on the built commit and checks it.

## Layout and documentation exceptions
- No emojis in the README feature tiles or download link, by the owner's standing rule; the shared standard's emoji examples are not used.
- No `docs/agents/` rules yet; AGENTS.md is well under its size limit.

## Kept branches
- None.

## Port numbering sources

Checked 2026-12-19 from the port labels in each vendor's own drawing or product image (no forum posts). Used for the vendor names in the Numbering list.

| Equipment | Order | Source |
|---|---|---|
| Cisco Catalyst 9300 (and 2948G) | top odd, bottom even, from 1 | Catalyst 9300 hardware installation guide, Product overview, STACK LED figure; Catalyst 2948G guide |
| Ubiquiti UniFi USW-48-POE | top odd, bottom even, from 1 | dl.ubnt.com/qsg/USW-48-POE/USW-48-POE_EN.html, front callout image |
| Juniper EX2300-48 | top even, bottom odd, from 0 (`oddEven` with first number 0) | EX2300 hardware guide, figure 4 |
| HPE Aruba 2530-48G | top odd, bottom even, from 1 | 2530 installation and getting started guide (HPE c04623600), front panel figure |
| Netgear M4250-40G8F-PoE+ | top odd, bottom even, from 1 | M4250 hardware installation guide, figure 17 |
| MikroTik CRS326-24G-2S+RM | ether1 bottom, ether2 top (`evenOdd`) | MikroTik product image; ether1 is the PoE-in port, bottom left |
| Leviton 49255-Q48, Panduit CPP48HDWBLY | top row 1-24, bottom 25-48 (`rows`) | Leviton 49255-Q48 spec drawing; Panduit modular patch panel selection guide |
| Panduit CPP(A)48HDVNSWBL vertical numbering | top odd, bottom even, from 1 | Panduit selection guide: "Vertical number sequence mimics common switch port numbering" |

Not confirmed, so not named: Aruba 2930F and CX, Dell N-series, MikroTik CRS354, Netgear GS752TP, Leviton vertical-numbering panels (no drawing), Juniper EX3400 and EX4300.

