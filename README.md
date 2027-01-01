# NFSTR Quick Race

[**Download Quick Race**](https://github.com/battlerudolf/NFSTR-Quick-Race/releases/latest/download/NFSTR-Quick-Race.zip) · [Install](#install) · [Build](#build) · [Report an issue](https://github.com/battlerudolf/NFSTR-Quick-Race/issues)

A **“Quick Race”** mode for *Need for Speed: The Run* — a game that wasn't designed for such a thing at all. Its goal is to add replayability and fun.


## Features

- **Race across the entire United States**, free from scripted story sequences. The core of the mod is built upon the original **63 multiplayer sessions and 78 routes**.
- **“Gauntlet” mode.** Five different routes picked completely at random from across all sessions.
- **Randomized opponents** with randomly selected cars, body kits, and colors. Boss cars, NFS-ED cars, reward cars — no restrictions whatsoever. Opponent vehicles are automatically selected to match the tier of your car.
- **Up to 11 opponents with customizable starting grid.** Keep the pack together with **Compact** or give some of them a head start with **Spread**.
- **Adjustable difficulty.** Easy is easy. Extreme — you'll need to put in some real effort to win. Not enough of a challenge? Make your opponents even tougher by editing `Settings.ini`.
- **Everything is unlocked from the start** in Quick Race, including the reward cars from the prize wheel. The mod is completely untied from the Autolog trash.
- **A native UI** based on the Challenge Series carousel and, in part, on a hidden debug menu.
- **A pursuit system rebuilt from scratch**, featuring three levels of escalation. Police and the mob.

## Pursuit System

Based on the chases in story mode, this system uses its own scripts and helpers for NPCs to bring police and mafia pursuits to Quick Race, making races more challenging and adding an element of chaos. You can choose **Police** or **Mob** independently of race difficulty.

It includes a fully custom roadblock system with **over 1,000 positions** across all locations. Stationary roadblocks, mobile roadblocks, mega-blocks for wide roads, and mixed variants. Cop cars are selected based on your car's tier. Locations also influence the choice of cop cars on Tier 4 and 5.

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

Most of the systems have been recreated and ported with care and love. This includes NPC formations and tactics, mob shooting, the WASTED/BUSTED mechanics, cop radio chatter, cinematic cameras during pursuer takedowns, fixes for bugs left behind by Black Box, and much more.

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

**Compatibility with languages other than English is not confirmed.** The mod has no other localizations besides English.

**Resets and retries.** The multiplayer routes have no checkpoints and use their own reset system. You can reset your car as many times as you want while racing. If the police catch you, the mob takes you out or you lose the race, you'll have to restart the current race. You won't have to replay earlier races in the session.

**[Please report any issues you find.](https://github.com/battlerudolf/NFSTR-Quick-Race/issues)** This includes everything: crashes in the same spots, strange AI behavior, and so on. Suggestions for improving the experience are also welcome.

If you can reproduce a crash, please include the route, car, number of opponents, pursuit settings, and what happened just before it crashed.

## Build

The steps below build the **32-bit ASI plugin** from source. They write to `build\` and do not install anything, download dependencies, start the game, or access your saves.

### What to review

| File | What it does |
|---|---|
| [Makefile](Makefile) | Lists every compiler and linker command and the files they use. |
| [Scripts/pack.py](Scripts/pack.py) | Combines the [race scripts](Scripts/runtime), [tables and patch recipe](Scripts/data) into `QuickRace.dat`. Generates `data.h` with the sizes and hashes the plugin checks. |
| [Scripts/main.cpp](Scripts/main.cpp) and [engine.c](Scripts/engine.c) | Start the plugin and run the JavaScript inside the game using GumJS. |
| [Scripts/overlay.cpp](Scripts/overlay.cpp) and [settings.cpp](Scripts/settings.cpp) | Rebuild and verify the cache from your game files, map it through the ASI loader, and read the two INI files. |

### Build on Windows

1. Install Visual Studio Build Tools with **Desktop development with C++** and a Windows SDK. Make sure `python` runs Python 3.12. Only the data packer uses Python, with the standard library only.
2. Extract these two dependencies under the repository root. Check the paths below to avoid an extra nested directory.

   | Dependency | Files to look for |
   |---|---|
   | [Frida GumJS 17.32.1, Windows x86](https://github.com/frida/frida/releases/download/17.32.1/frida-gumjs-devkit-17.32.1-windows-x86.tar.xz) | `deps\gumjs\frida-gumjs.h` and `deps\gumjs\frida-gumjs.lib` |
   | [zlib 1.3.2 source](https://github.com/madler/zlib/archive/refs/tags/v1.3.2.zip) | `deps\zlib-1.3.2\zlib.h` and the C sources alongside it |

3. Open **x86 Native Tools Command Prompt for VS** in the repository root. To preview the build commands without running them, type `nmake /N`. To build, run:

   ```cmd
   nmake
   ```

4. Open `build\package`. It contains `Scripts\NFSTRQuickRace.asi`, `Scripts\QuickRace\QuickRace.dat`, both INI files, `dinput8.ini`, and `LICENSES.txt`. Keep the ASI and DAT together. Follow [Install](#install) for the separate Win32 loader.

For a data-only review, `nmake pack` runs just the packer. `nmake verify` builds an optional `build\check.exe`. To test the cache without starting the game, copy `build\package\Scripts\QuickRace` to `build\test`, then run `build\check.exe "C:\Games\NFSTheRun" build\test` with your own game path. It reads the installation and creates a cache in `build\test`.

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
