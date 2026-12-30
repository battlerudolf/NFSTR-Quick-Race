# NFSTR Quick Race

[**Download Quick Race**](https://github.com/battlerudolf/NFSTR-Quick-Race/releases/latest/download/NFSTR-Quick-Race.zip) · [Install](#install) · [Build](#build) · [Report an issue](https://github.com/battlerudolf/NFSTR-Quick-Race/issues)

A **“Quick Race”** mode for *Need for Speed: The Run* — a game that wasn't designed for such a thing at all. Its goal is to add replayability and fun.


## Features

- **Race across the entire United States**, free from scripted story sequences. The core of the mod is built upon the original **63 multiplayer sessions and 78 routes**.
- **“Gauntlet” mode.** Five different routes picked completely at random from across all sessions.
- **Randomized opponents** with randomly selected cars, body kits, and colors. Boss cars, NFS-ED cars, reward cars — no restrictions whatsoever. Opponent vehicles are automatically selected to match the tier of your car.
- **Up to 11 opponents.** Keep the pack together with **Compact** or give some of them a head start with **Spread**.
- **Adjustable difficulty.** Easy is easy. Extreme — you'll need to put in some real effort to win. Not enough of a challenge? Make your opponents even tougher by editing `Settings.ini`.
- **Everything is unlocked from the start** in Quick Race, including the reward cars from the prize wheel. The mod is completely untied from the Autolog trash.
- **A native UI** based on the Challenge Series carousel and, in part, on a hidden debug menu.
- **A pursuit system rebuilt from scratch**, featuring three levels of escalation. Police and the mob.

## Pursuit System

Based on the chases in story mode, this system uses its own scripts and helpers for NPCs to bring police and mafia pursuits to Quick Race, making races more challenging and adding an element of chaos. You can choose **Police** or **Mob** independently of race difficulty.

It includes a fully custom roadblock system with **over 1,000 positions** across all locations. Stationary roadblocks, mobile roadblocks, mega-blocks for wide roads, and mixed variants. Cop cars are selected based on your car's tier. Location also comes into play in **Tier 4 and 5**.

### Pursuit Escalation Levels

| Escalation | Police at the start | Mob at the start | What to expect |
|---|---:|---:|---|
| **Low** | 2 | 2 | No reinforcements, roadblocks or slingshot. |
| **Moderate** | 3 | 2 | Reinforcements can arrive once you take out the two pursuers initially assigned to you. One roadblock can appear at a random location after 30% of the route. |
| **Intense** | 4 | 3 | Up to **5 pursuers** in total. Reinforcements can arrive without a takedown. Roadblocks are triggered every 30 seconds, whenever possible. Eliminated pursuers can respawn. |

On Moderate and Intense, the **“slingshot” mechanic** lets a pursuer that falls far behind rejoin the chase on a clear stretch of road behind you. Reinforcements arrive up ahead. Both need room, so traffic and the route you take can change where you meet them.

## Music Tuner

You can customize the soundtrack during races to your liking, using only the music included in the game. You can choose licensed tracks, the story mode BGM (**Rival1**, **Rival2**, **Regular**, **Epic**, **Dramatic**), or both.

Filter the story mode music in `Scripts\QuickRace\Music.ini`. Set `ScorePercent` to `0` for licensed tracks, `100` for the score, or anything in between for a mix. You can switch each group on or off individually. If you turn all five off, you'll get licensed tracks only.

## Smol detail worth mentioning

Most of the systems have been recreated and ported with care and love. This includes NPC formations and tactics, mob shooting, the **WASTED/BUSTED** mechanics, cop radio chatter, cinematic cameras during pursuer takedowns, fixes for bugs left behind by Black Box, and much more.

I've strived to ensure the experience remains true to the base game. Nevertheless, keep in mind that the original game wasn't designed for this, and don't take things to heart.

## Install

Tested on **Windows, PC 1.1.0.0, Patch 35**. Quick Race reads the game data and music from your installation. It checks the patch files and the game code it uses. Compatibility with every modified executable is not guaranteed.

1. Close the game and back up `Documents\NFSTR`. The plugin uses your regular save. Disable any other Quick Race installation and any mod using `Update\Mods`.
2. Download [NFSTR-Quick-Race.zip](https://github.com/battlerudolf/NFSTR-Quick-Race/releases/latest/download/NFSTR-Quick-Race.zip). Copy `Scripts` into the folder containing `Need For Speed The Run.exe`. Merge the folders and keep `Win32Game.cfg`.
3. Already using Ultimate ASI Loader v10.1.4 (Win32)? Skip this step. Otherwise, download [Ultimate ASI Loader (Win32)](https://github.com/ThirteenAG/Ultimate-ASI-Loader/releases/download/v10.1.4/Ultimate-ASI-Loader.zip) separately. Place `dinput8.dll` from the loader ZIP and `dinput8.ini` from the Quick Race ZIP next to the game EXE. If you have a different loader, back it up first. Quick Race needs virtual path support.
4. Start the game normally and select **Quick Race**. Allow about 400 MB of free space for the first launch. Use the arrow keys and **Enter** to select a session. In the garage, **,** and **.** switch car tiers.

Restart the game after editing `Settings.ini` or `Music.ini` in `Scripts\QuickRace`.

**Uninstall:** Close the game. Remove `Scripts\NFSTRQuickRace.asi` and the `Scripts\QuickRace` folder, including its cache. Remove the two `dinput8` files only if you installed them for Quick Race and no other mods use them.

## Known issues

**Random crashes.** I've tried to make the mod as stable as possible, but the game can still crash at unpredictable moments, particularly with five pursuers or on the results screen.

**Compatibility with other mods** (especially cumulative ones) is not confirmed.

**Resets and retries.** The multiplayer routes have no checkpoints and use their own reset system. You can reset your car as many times as you want while racing. If the police catch you, the mob takes you out or you lose the race, you'll have to restart the current race. You won't have to replay earlier races in the session.

**[Please report any issues you find.](https://github.com/battlerudolf/NFSTR-Quick-Race/issues)** This includes everything: crashes in the same spots, strange AI behavior, and so on. Suggestions for improving the experience are also welcome.

If you can reproduce a crash, please include the route, car, number of opponents, pursuit settings, and what happened just before it crashed.

## Build

Both builds use the race logic in [`Launcher/runtime`](Launcher/runtime) and the tables and patch instructions in [`Launcher/data`](Launcher/data). Run these commands from the repository root on Windows with Python 3.12. The source tree includes the patch recipe; the game files are rebuilt locally.

### ASI plugin

Use an x86 MSVC tools prompt with the Windows SDK. Extract the [Frida GumJS Windows x86 kit](https://github.com/frida/frida/releases/download/17.32.1/frida-gumjs-devkit-17.32.1-windows-x86.tar.xz) and [zlib source](https://github.com/madler/zlib/archive/refs/tags/v1.3.2.zip). Point the two arguments at the folders containing `frida-gumjs.lib` and `zlib.h` respectively.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\ASI\build.ps1 -Gum C:\deps\gumjs -Zlib C:\deps\zlib-1.3.2
```

Follow the [installation steps](#install) using `Scripts` and `dinput8.ini` from `ASI\build`. Keep `NFSTRQuickRace.asi` and `QuickRace.dat` from the same build together.

### Python launcher

The launcher runs the same races without an ASI loader. It temporarily switches to a copy of your profile and restores the original when you exit. Progress from that session stays in the copy.

```powershell
python -m venv Launcher\.venv
.\Launcher\.venv\Scripts\python.exe -m pip install -r Launcher\requirements.txt
.\Launcher\.venv\Scripts\python.exe Launcher\build.py
.\Launcher\.venv\Scripts\python.exe Launcher\build\Core\play.py play "C:\Games\NFSTheRun"
```

Use your own game path. Leave the console open until `RESTORED` appears. After an interrupted session, close the game and run `play.py recover` with the same interpreter. The launcher keeps its settings in `Launcher\build` and session backups in `%LOCALAPPDATA%\NFSTR Quick Race`.

## Special Thanks

- **[denchik777](https://github.com/denchik777imaginarysecond/nfs-therun-frostbite2-tools)** — for *NFS The Run Explorer*, his work on Frostbite 2 archives, EBX editing, and more.
- **[mRally2](https://github.com/mRally2/The-Run-Tools-Research)** — for his mods and years of research on NFSTR.
- **[avunit1](https://github.com/avunit1/nfstr/tree/main/resources)** — for collecting and making valuable research materials and game data exports easily accessible.
- **[BadassBaboon](https://github.com/BadassBaboon/NFS-TheRun-DE)** — for the research and documentation behind *The Run Definitive Edition*.
- **[DogeDuck](https://github.com/DogeDuck/NFS-The-Run-LAN-Coop-Mode)** — for research into event logic, sublevels, and story mode scripting.
- **[NicknineTheEagle](https://github.com/NicknineTheEagle/Frostbite-Scripts)** — for his work on Frostbite file formats.

And, of course, **EA Black Box** for making this wonderful, occasionally infuriating game in the first place.

---

Credits to ThirteenAG for Ultimate ASI Loader. Development and testing assisted by GPT-6.3 Astra.

An unofficial offline mod for *Need for Speed: The Run*. All game assets, music and trademarks belong to their respective owners.
