<div align="center">

<img src="docs/images/logo.png" alt="Cable Buddy Builder logo" width="112">

<h1>Cable Buddy Builder</h1>

**Pick your Cable Buddy parts, set the fit, and save a Bambu Studio project with every plate laid out.**

[![Latest release](https://img.shields.io/github/v/release/TechSavageWorks/Cable-Buddy-Builder?label=latest%20release)](https://github.com/TechSavageWorks/Cable-Buddy-Builder/releases/latest)
![Platform](https://img.shields.io/badge/platform-Windows%2010%20%7C%2011%20x64-0078D6)
![Price](https://img.shields.io/badge/price-free-2ea44f)
![Code signed](https://img.shields.io/badge/code--signed-Azure%20Artifact%20Signing-5e43b7)

[Download](#download) · [Get started](#getting-started) · [Features](#features) · [Screenshots](#screenshots) · [Updates](#updates-and-settings) · [Development](#development)

<img src="docs/images/hero.png" alt="Cable Buddy Builder showing all eight print plates in a grid, with numbered plate thumbnails down the right side" width="900">

</div>

## Features

For anyone printing Cable Buddy patch-panel labels on a Bambu Lab printer who wants a ready-to-slice project instead of placing parts by hand.

<table>
<tr>
<td width="33%" valign="top"><h3>Every part</h3>Modules, number strips, loop end caps, the hinged case with your choice of hinges and locks, and all 14 original attachments.</td>
<td width="33%" valign="top"><h3>Your fit</h3>Print the strip fit test, then set the gap that fits your printer. Every strip and pocket follows.</td>
<td width="33%" valign="top"><h3>Numbered strips</h3>Odd and even either way round, in order or row by row; turned or flipped; in two colors or engraved.</td>
</tr>
<tr>
<td width="33%" valign="top"><h3>Plates like Bambu Studio</h3>A numbered plate list beside the 3D view, an All plates grid, and the printer's keep-clear corner shown on every plate.</td>
<td width="33%" valign="top"><h3>One 3MF or STLs</h3>A Bambu Studio project with named plates, filament colors and flush volumes, or every part as its own STL.</td>
<td width="33%" valign="top"><h3>Works offline</h3>Everything is built on your computer. Nothing is uploaded.</td>
</tr>
</table>

### Choose what to print
- **Modules:** 1 to 24, printed port side down (no supports) or port side up. Untick **Print modules** to leave them out; the count still sets how many number strips print, so strips can be printed on their own.
- **Number strips:** first number, an optional prefix such as `A`, four numbering orders named for the equipment that uses them (top odd and bottom even as on Cisco, Ubiquiti UniFi, HPE Aruba, Netgear and Juniper switches and vertical-numbered patch panels, top even and bottom odd as on MikroTik CRS326 switches, in order on each module, or the whole top row first as on standard 48-port patch panels), a separate turn for the top and bottom numbers (0, 90, 180 or 270 degrees), Flip strips for modules hung upside down, and a **Style** of 2 color, engraved or **Blank**. Blank prints both strips of every module with no numbers. **Extra blank strips** adds spares, and they print on their own too: untick **Print module strips** and set **Extra blank strips**.
- **Loop end caps** (in **Attachments**, with the other end caps): F and M caps with a tab and a 16 mm hole for hanging a chain of modules. On cap M the tab also closes the strap opening below the cap's outer wall: the loop does the hanging.
- **Case** with 1 to 6 lanes, 1 to 6 hinges and 0 to 6 locks. New cases start with 3 hinges and 2 locks. Builder prints one clasp per lock and keeps the counts in your existing settings. Match the counts on the base and lid.
- **Spare strip slots** can run on Auto or use a count from 1 to 4. Each slot holds two strips. Auto fits three 3.8 mm slots for the standard key snap. Choosing four widens the three-lane case from 118.2 to 121.8 mm. Use the matching base and lid.
- **Hold the parts down** adds ribs and pads inside the lid, leaving 0.5 mm above the parts. Removable lane dividers have notches to clear the ribs. Their spring fingers compress by 0.25 mm per side for grip.
- **Lid text:** your own words on the lid (**Lid text**, one line), **Engraved**, **2 color** (an inlay in its own color, the Numbers color unless you set **Lid text** under **Colors**) or **None**, at any **Lid text size**. CABLE BUDDY at size 12 is the original lettering.
- **Attachments:** the loop end caps, the original end caps and long end caps, link and extension adapters, the LC fiber adapter, SFP short and long modules, and the hanger adapters. **One of each** and **None** set them all at once.

### Set the fit
- **Strip fit test:** a small block and test strips with their gap printed on them, with the center key and its snap. Print it first: it is much quicker than a module.
- **Center key:** a dovetail key on the back of each strip slides down a channel in the pocket wall and holds the middle of the strip in, so it cannot bow out. Choose 0 to 3 keys and set their width, depth, length, gap and snap height under **Center key**; the fit test tries the key too.
- **Strip lock:** choose what holds each strip down under **Strip lock**. **Key snap** (the default) clicks a bump on the middle key over a lip near the bottom of the pocket. **Dovetail key** holds the strip by its dovetail keys alone: no snap bump and nothing at the pocket floor, so it slides down free and stays by the fit of its keys (needs at least one key). **Spring latch** sits in the center dovetail: the key holds the strip in, and a level spring beam across the back of its channel, held at both ends, carries a ridge that clicks into a notch in the key at mid-height; the beam lies in the print layers, so it bends without splitting them (needs a center key). Every lock is centered on the strip, so a strip still fits turned over or in the other pocket. The fit test carries the lock you pick.
- **Settings by group:** Strip fit, Center key, Strip lock, Snap, Numbers, Loop end caps, Printing and Pocket shape (advanced). Each setting has a slider, its default and a **Reset** button.
- **Checks as you type:** settings that cannot work together are named in the footer before you save.

### Print
- **Assembled view** in your colors. **Show** picks what to look at: the module chain, the case, the case hinge test, the strip fit test, every number strip, or any one attachment, so every part that can print can be looked at before it is printed. In the module chain, **Module** picks the RJ45 module, the SFP long module or the SFP and LC long module. **Tongue end** and **Slot end** fit any end cap, long end cap, SFP short part or hanger, or an adapter with a second module beyond it. The **Strips** and **Numbers** chips show or hide the number strips.
- **Move the parts.** In the case and hinge test, drag **Lid** to open and close the lid on its hinge, or click **Closed** to shut it. In the case, a clasp sits on each lock, hinged on the lid, and **Lid** works them too: dragging it up first swings the clasps open off the base pins, then opens the lid; dragging it back shuts the lid and snaps the clasps. In the module chain, drag **Ends out** to slide the end caps and other end parts off their joints, and **Strips out** to slide the strips out of their pockets; **Strips out** works in the strip fit test too.
- **Cross section.** Pick **Section** in the Assembled view to cut every part open: **Across (X)**, **Front to back (Y)** or **Level (Z)**. Drag **Cut** to move the cut through the parts, and click **Flip side** to keep the other half. The half nearer you is cut away. The cut faces are hatched in orange with a red outline where each part meets the cut, so you can see how the strips, keys, latches and joints sit inside, whatever the part colors.
- **Colors for every part:** a color for each group (modules and caps, strips, numbers, case, attachments, fit test) and, under **Each part**, for each kind of part on its own. Each different color is one filament in the 3MF, with flush volumes worked out for every pair.
- **Print plates view** with one plate per part group, in neat rows that share one left edge, centered on the bed and clear of the keep-clear corner and the prime tower.
- **Open in Bambu Studio** opens the project straight in Bambu Studio with no save dialog. The file is kept in `Documents\Cable Buddy Builder`, named after what is in it, and never overwrites an earlier one. If Bambu Studio is not in its usual place, the app asks you to find `bambu-studio.exe` once.
- **Save 3MF** saves the project where you choose, names the file after what is in it and offers **Open in Bambu Studio** and **Show in folder**.
- **Save STLs** writes each different part as its own STL, in print position, into a new folder inside the one you pick. Copies (4 modules) are one file; the list says how many to print. A 2 color strip gets one file for the strip and one for its numbers.

## Screenshots

<details open>
<summary><b>Assembled view</b></summary>
<br>
<img src="docs/images/assembled.png" alt="A Cable Buddy module with loop end caps and a white number strip reading 1 to 11 in the 3D view, with the Show, Module, Tongue end and Slot end pickers, the Strips and Numbers chips and the Ends out and Strips out sliders above it" width="900">
</details>

<details>
<summary><b>Cross section</b></summary>
<br>
<img src="docs/images/section.png" alt="The module chain cut open front to back with Section set to Front to back (Y): the half nearer the viewer is cut away and the cut walls are hatched in orange with a red outline" width="900">
</details>

<details>
<summary><b>The case with its lid open and the default rack</b></summary>
<br>
<img src="docs/images/case-open.png" alt="The 3-lane case in the Assembled view with its lid open on the hinge and a clasp hanging open from each of its two locks, with Show set to Case, the Lid slider at 110 degrees" width="900">
</details>

<details>
<summary><b>Four slots for eight spare strips</b></summary>

With six lanes and four full-size slots, Builder turns each single-color shell clockwise to clear the X1 bed’s front-left corner. Open the 3MF as a project. Keep both shells in their supplied positions, with no brim or added supports. The mounts come within 1 mm of a bed edge. Check the usable area on your printer before slicing.

<img src="docs/images/four-slots.png" alt="Four spare strip slots selected, with the matching 121.8 mm wide three-lane base and lid, two clasps and three hinges" width="900">
</details>

<details>
<summary><b>Colors for each group and each part</b></summary>
<br>
<img src="docs/images/colors.png" alt="The Colors card with the Case group set to blue and Each part open, beside the open case in the Assembled view drawn in blue with orange clasps" width="900">
</details>

<details>
<summary><b>One plate selected</b></summary>
<br>
<img src="docs/images/plate.png" alt="Plate 2 of 8, four modules port side down on a see-through bed, outlined in purple and picked in the plate list on the right" width="900">
</details>

<details>
<summary><b>All plates, dark theme</b></summary>
<br>
<img src="docs/images/plates-dark.png" alt="All eight print plates in a grid in the dark theme" width="900">
</details>

<details>
<summary><b>Attachments, dark theme</b></summary>
<br>
<img src="docs/images/attachments-dark.png" alt="The Attachments card listing loop end caps, end caps, adapters, SFP and LC parts and hanger adapters with a count for each" width="900">
</details>

## Download

**[Get the latest release](https://github.com/TechSavageWorks/Cable-Buddy-Builder/releases/latest)** · [All releases](https://github.com/TechSavageWorks/Cable-Buddy-Builder/releases)

| File | What it is |
| --- | --- |
| `Cable_Buddy_Builder_<version>_Windows_x64.exe` | The app. One signed portable file; no install needed. |
| `Cable_Buddy_Builder_<version>_Windows_x64.zip` | The same app as `Cable Buddy Builder.exe`, with a short read-me. |
| `SHA256SUMS.txt` | Checksums for the files above. |
| `update-manifest.json` | Used by the app's update check. You do not need to download it. |

Version 0.1 is a beta: every part comes from the tested Cable Buddy designs, but print a fit test before a full set.

## Requirements

- Windows 10 or 11, 64-bit.
- [Bambu Studio](https://bambulab.com/en/download/studio) to slice the saved project.
- A printer with a 256 by 256 mm bed. The project is set up for a Bambu Lab X1 Carbon with a 0.4 mm nozzle and PLA; Bambu Studio can switch the printer before you slice.
- An AMS or another way to load three filaments for the two-color strips (or choose **Engraved** strips for one color).

## Getting started

1. Download `Cable_Buddy_Builder_<version>_Windows_x64.exe` from the [latest release](https://github.com/TechSavageWorks/Cable-Buddy-Builder/releases/latest).
2. Double-click it. A **Starting** picture shows while it unpacks itself, usually for a few seconds, then the builder opens.
3. Under **What to print**, keep **Strip fit test** ticked and click **Open in Bambu Studio** (or **Save 3MF** to choose where it goes).
4. Open the file in Bambu Studio and print plate 1, **Strip fit test - print first**.
5. Slide each test strip into the test block. Pick the one that goes in with a light push and stays put; its gap is printed on it.
6. Open **Strip fit**, set **Strip end gap** to that number, and untick **Strip fit test**.
7. Choose your modules, strips, case and attachments, check **Print plates**, then click **Open in Bambu Studio** and print.

## How to use

- **Assembled** and **Print plates** switch the 3D view. In **Assembled**, **Show** picks any part that can print; drag **Lid** to unclasp and open the case, **Ends out** to slide the end parts off and **Strips out** to slide the strips out; **Section**, **Cut** and **Flip side** cut the view open. For the module chain, pick the **Module** and what goes on the **Tongue end** and **Slot end** at the top of the view, and use the **Strips** and **Numbers** chips; the view keeps its angle. Double-click to fit a longer chain. In **Print plates**, click a numbered thumbnail, click a plate in the view, or use the arrows beside the plate name. **All plates** shows the whole grid.
- **Colors** sets one color for each group: Modules and caps, Number strips, Numbers, Case, Attachments and Strip fit test. Case, Attachments and Strip fit test follow Modules and caps until you give them their own. Open **Each part** to color any kind of part on its own, such as the clasps or one attachment; **Reset** puts a part back to its group's color. Each different color becomes one filament slot in Bambu Studio, up to 16.
- A **2 colors** (or more) badge marks a plate whose parts use more than one filament; it keeps room for a prime tower.
- The **?** next to a setting explains it. The **?** at the top right opens the built-in guide.
- The sun and moon button switches between system, light and dark themes.

| Keys | What they do |
| --- | --- |
| Drag / right-drag / wheel | Turn, move and zoom the 3D view |
| Double-click or Home | Fit the view again (it otherwise stays where you leave it when you change a setting) |
| Arrow keys | Turn the view when it has focus |
| Page Up / Page Down | Previous or next plate |
| Ctrl+B | Open in Bambu Studio |
| Ctrl+S | Save 3MF |
| Ctrl+Shift+S | Save STLs |
| F1 | Open the guide |

<details>
<summary><b>Which way should the modules print?</b></summary>

**Port side down** prints flat on the bed with no supports; this is the default. **Port side up** puts the port openings on top for the cleanest face, with snap-off supports under the tongues. Loop end cap M and two adapters always print with a thin snap-off support under the tongue.
</details>

<details>
<summary><b>Carrying modules, attachments and spare strips in the case</b></summary>

Every attachment (end caps, long end caps, loop end caps, hangers, SFP short parts and the adapters) has the same 31 by 17 mm section as a module, so it stands in a lane the same way, port side up or down. Stand them in a lane with **Lane dividers** between them or at the ends of a row, so they cannot slide along it; with **Hold the parts down** on, the lid's ribs keep them and the modules from lifting out when the case is shut. Parts of an F and an M kind can also be joined by their connectors into one piece before they go in. Spare strips stand on edge in the slots along the front of the base, two to a slot. The LC fiber adapter is lower than the rest and is not held down.
</details>

<details>
<summary><b>Two-color or engraved strips</b></summary>

**2 color** prints white strips with black numbers inlaid, on their own plate with a prime tower. **Engraved** cuts the numbers into single-color strips, which print with the modules and need no filament changes. **Blank** prints the strips plain, with no numbers. Set the colors under **Colors**.
</details>

## Updates and settings

The app checks this repository's releases when it starts and every few minutes while open. When a newer version is out, a banner shows both version numbers and a one-line summary. Nothing downloads until you click **Download**, and nothing restarts until you click **Install and restart**. The app then closes, the **Starting** picture shows, and the new version opens; if it does not open within five minutes, the old version is put back. **Help > Check for updates** checks straight away.

| What | Where |
| --- | --- |
| Settings and your last choices | `%APPDATA%\Cable Buddy Builder\settings.json` |
| Window size and position | `%APPDATA%\Cable Buddy Builder\window-state.json` |
| Downloaded updates | `%APPDATA%\Cable Buddy Builder\updates` |
| Projects opened in Bambu Studio | `Documents\Cable Buddy Builder` |
| Where Bambu Studio is, if you found it yourself | `%APPDATA%\Cable Buddy Builder\bambu-studio.json` |
| Saved 3MF files | The folder you pick; the app remembers the last one |
| Saved STL files | A new folder, `Cable Buddy STLs - ...`, inside the folder you pick |
| What the Assembled view shows, its chips and sliders | Saved with your settings |
| Group and part colors | Saved with your settings |

## Troubleshooting

- **Open in Bambu Studio says Bambu Studio was not found:** click **Find Bambu Studio** and pick `bambu-studio.exe` (normally in `C:\Program Files\Bambu Studio`). The project is already in `Documents\Cable Buddy Builder`.
- **The footer lists a problem and Save 3MF is grayed out:** the named settings cannot work together. Change one of them or click **Reset** beside it.
- **Strips are too tight or too loose:** print the strip fit test again and change **Strip end gap** by 0.05 mm. A strip that bows out in the middle is too long: raise the gap, and keep **Keys per strip** at 1 or more. If a key is hard to slide in, raise **Key gap** by 0.05 mm. If the middle of a strip stops short and has to be pressed in from the front, lower **Key snap height**; if a strip slides up out of its pocket too easily, raise it by 0.1 mm.
- **Number strips do not stay down, or the snap is too hard to push in:** try another **Strip lock** in the fit test: **Dovetail key** holds by the keys alone, and **Spring latch** clicks in the center key channel. Raise **Latch catch** to hold harder.
- **Number strips jam on the way down or have to be pressed in from the front:** use 0.1.24 or later and reprint the modules; the snap bump now slides down free and only clicks at the bottom. Set **Key snap height** to 0.90 if your saved settings still have 0.70.
- **The case will not fit a plate.** Choose engraved or plain lettering to avoid reserving a prime tower for a second color. If a custom strip size still makes the case too wide, set **Spare strip slots** to **Auto**, choose fewer lanes or use **Save STLs** for a bed with more usable space.
- **Keyed strips do not fit the case's spare strip slots:** print the case again with this version; its slots are made for the strips your settings make. A case printed before 0.1.22 has 2.9 mm slots, too narrow for a strip with a center key.
- **Modules or attachments rattle or slide out of their lanes when the case is carried:** tick **Hold the parts down** and print the lid (and any lane dividers) again.
- **Bambu Studio asks about the printer or filaments:** keep the project's settings, or pick your own printer and filaments before slicing.
- **The app takes a while to open:** it unpacks itself every time it starts and shows a **Starting** picture meanwhile. On a busy PC that can take a minute or more. Wait for it; opening it again does not make it faster.
- **Windows SmartScreen warns about the download:** check that the publisher is James Paull. The app is signed; SmartScreen may still warn while the app is new.

## Development

Read [AGENTS.md](AGENTS.md) and [DEVELOPMENT_HANDOFF.md](DEVELOPMENT_HANDOFF.md) first. The app is Electron with a module-worker build engine (manifold-3d, opentype.js, fflate) and a three.js view.

```powershell
npm ci
npm start              # run the app from source
npm run check          # layout check, its negative control, and all tests
npm run build:windows  # unsigned portable EXE in dist\
npm run build:3mf -- out.3mf my-settings.json   # build a project without the window
```

Releases are built, signed and published by [`.github/workflows/release.yml`](.github/workflows/release.yml); see [docs/CODE_SIGNING.md](docs/CODE_SIGNING.md).
