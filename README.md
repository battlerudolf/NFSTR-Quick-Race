# NFSTR Quick Race

[**Download Quick Race**](https://github.com/battlerudolf/NFSTR-Quick-Race/releases/latest/download/NFSTR-Quick-Race.zip) · [Install](#install) · [Build](#build) · [Report an issue](https://github.com/battlerudolf/NFSTR-Quick-Race/issues)

A **Quick Race** mode for *Need for Speed: The Run* — a game that was never really designed to have one. Pick a car, line up against up to 11 opponents, and race across the United States without the scripted story sequences.

Want a quiet run through the mountains? Leave pursuits off. Want to dodge a roadblock while the mob shoots at you? You can do that too.

## Features

- **63 original multiplayer sessions and 78 routes**, playable offline.
- **Gauntlet** picks five different routes at random from across all sessions.
- **A full garage from the start.** Boss cars, NFS Edition cars and prize wheel rewards are available in Quick Race. No Autolog required.
- **Randomized opponents.** Rivals get cars from your tier, with randomized body kits and paint. Keep the pack together with **Compact** or give some of them a head start with **Spread**.
- **Four difficulty settings.** Easy is easy. On Extreme, you'll have to work for that win. Still too easy? Tune the opposition in `Settings.ini`.
- **Native menus** built around the Challenge Series carousel and parts of a hidden debug menu.

## Pursuits

Choose **Police** or **Mob** independently of race difficulty. I rebuilt the chases around the way they play out in the story, down to how a cop pulls in front of you and hits the brakes, or how a pair of Cayennes move up alongside you to open fire.

The roadblock system has over **1,000 locations**. Expect parked cars, moving interceptors, wide formations across divided roads and hybrids where a moving car tries to close the gap you were aiming for. Police vehicles depend on your car's tier. In Tier 4, the region also matters.

| Escalation | Police at the start | Mob at the start | What to expect |
|---|---:|---:|---|
| **Low** | 2 | 2 | No reinforcements, roadblocks or slingshot. |
| **Moderate** | 3 | 2 | Take out the two cars assigned to you at the start and a reserve pair can join. One roadblock can appear after 30% of the route. |
| **Intense** | 4 | 3 | Up to five pursuers. Reserves can join without a takedown, eliminated cars can be replaced, and roadblocks have a 30-second cooldown. |

On Moderate and Intense, the **slingshot** lets a pursuer that falls far behind rejoin the chase on a clear stretch of road behind you. Reinforcements arrive up ahead. Both need room, so traffic and the route you take can change where you meet them.

I put a lot of care into the little things: police chatter, takedown cameras, pursuit formations, the **BUSTED** and **WASTED** sequences, and fixes for some bugs Black Box left behind. I wanted it to feel like a mode that could have shipped with the game.

## Music tuner

Edit `Scripts\QuickRace\Music.ini` to choose between licensed songs and the original story score. Set `ScorePercent` to `0` for licensed music, `100` for the score, or anything in between for a mix. Switch **Rival1**, **Rival2**, **Regular**, **Epic** and **Dramatic** on or off individually. If you turn all five off, you'll get licensed songs only.

## Install

Tested on **Windows, PC 1.1.0.0, Patch 35**. The mod checks the game executable and patch files. It reads the game data and music from your own installation.

1. Close the game and back up `Documents\NFSTR`. The plugin uses your regular save. Disable any other Quick Race installation and any mod using `Update\Mods`.
2. Download [NFSTR-Quick-Race.zip](https://github.com/battlerudolf/NFSTR-Quick-Race/releases/latest/download/NFSTR-Quick-Race.zip). Copy `Scripts` into the folder containing `Need For Speed The Run.exe`. Merge the folders and keep `Win32Game.cfg`.
3. Already using the same [Ultimate ASI Loader (Win32)](https://github.com/ThirteenAG/Ultimate-ASI-Loader/releases/tag/v10.1.4)? Skip this step. Otherwise, copy the included `dinput8.dll` and `dinput8.ini` next to the game EXE. If you have a different loader, back it up first. Quick Race needs virtual path support.
4. Start the game normally and select **Quick Race**. Allow about 400 MB of free space for the first launch. Use the arrow keys and **Enter** to select a session. In the garage, **,** and **.** switch car tiers.

Restart the game after editing `Settings.ini` or `Music.ini` in `Scripts\QuickRace`.

**Uninstall:** Close the game. Remove `Scripts\NFSTRQuickRace.asi` and the `Scripts\QuickRace` folder, including its cache. Remove the two `dinput8` files only if you installed them for Quick Race and no other mods use them.

## Known issues

**Resets and retries.** The multiplayer routes have no checkpoints and use their own reset system. You can reset your car as many times as you want while racing. If the police catch you, the mob takes you out or you lose the race, you'll have to restart the current race. You won't have to replay earlier races in the session.

The game can still crash occasionally, particularly with five pursuers or on the results screen. If you can reproduce a crash, [open an issue](https://github.com/battlerudolf/NFSTR-Quick-Race/issues) with the route, car, number of opponents, pursuit settings and what happened just before it crashed. Strange AI behavior and suggestions are welcome too.

## Build

Both builds use the race logic in [`Launcher/runtime`](Launcher/runtime) and the tables and patch instructions in [`Launcher/data`](Launcher/data). Run these commands from the repository root on Windows with Python 3.12. The source tree includes the patch recipe; the game files are rebuilt locally.

### ASI plugin

Use an x86 MSVC tools prompt with the Windows SDK. Extract the [Frida GumJS Windows x86 kit](https://github.com/frida/frida/releases/download/17.32.1/frida-gumjs-devkit-17.32.1-windows-x86.tar.xz) and [zlib source](https://github.com/madler/zlib/archive/refs/tags/v1.3.2.zip). Point the two arguments at the folders containing `frida-gumjs.lib` and `zlib.h` respectively.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\ASI\build.ps1 -Gum C:\deps\gumjs -Zlib C:\deps\zlib-1.3.2
```

Copy `Scripts` and `dinput8.ini` from `ASI\build` as described above. The loader DLL is included in the release ZIP. Keep `NFSTRQuickRace.asi` and `QuickRace.dat` from the same build together.

### Python launcher

The launcher runs the same races without an ASI loader. It temporarily switches to a copy of your profile and restores the original when you exit. Progress from that session stays in the copy.

```powershell
python -m venv Launcher\.venv
.\Launcher\.venv\Scripts\python.exe -m pip install -r Launcher\requirements.txt
.\Launcher\.venv\Scripts\python.exe Launcher\build.py
.\Launcher\.venv\Scripts\python.exe Launcher\build\Core\play.py play "C:\Games\NFSTheRun"
```

Use your own game path. Leave the console open until `RESTORED` appears. After an interrupted session, close the game and run `play.py recover` with the same interpreter. The launcher keeps its settings in `Launcher\build` and session backups in `%LOCALAPPDATA%\NFSTR Quick Race`.

---

Thanks to [ThirteenAG](https://github.com/ThirteenAG/Ultimate-ASI-Loader) for Ultimate ASI Loader, and to the [Frida](https://frida.re/), [zlib](https://zlib.net/) and [psutil](https://github.com/giampaolo/psutil) projects. Third-party notices are in `LICENSES.txt` in the release ZIP. Development and testing assisted by OpenCode and GPT-6.3 Astra.

An unofficial offline mod for owners of *Need for Speed: The Run*. All game assets, music and trademarks belong to their respective owners.
