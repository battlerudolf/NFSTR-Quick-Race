# Run from the repository root in an x86 Native Tools Command Prompt.
# All targets write under build\. No installation or downloads.
!IFNDEF PYTHON
PYTHON=python
!ENDIF
!IFNDEF GUM
GUM=deps\gumjs
!ENDIF
!IFNDEF ZLIB
ZLIB=deps\zlib-1.3.2
!ENDIF

CFLAGS=/nologo /O2 /MT /Gy /utf-8 /D_WIN32_WINNT=0x0601 /D_CRT_SECURE_NO_WARNINGS /I"$(ZLIB)" /Ibuild
CPPFLAGS=/std:c++17 /EHsc /W3 /fp:strict
LINKFLAGS=/NOLOGO /MACHINE:X86 /OPT:REF /OPT:ICF /INCREMENTAL:NO /DYNAMICBASE /NXCOMPAT /BREPRO
LIBS=kernel32.lib user32.lib advapi32.lib bcrypt.lib shell32.lib ole32.lib oleaut32.lib uuid.lib dbghelp.lib gdi32.lib
ZFILES="$(ZLIB)\adler32.c" "$(ZLIB)\crc32.c" "$(ZLIB)\inffast.c" "$(ZLIB)\inflate.c" "$(ZLIB)\inftrees.c" "$(ZLIB)\uncompr.c" "$(ZLIB)\zutil.c"
CPPFILES=Scripts\main.cpp Scripts\overlay.cpp Scripts\settings.cpp
ZOBJECTS=build\obj\adler32.obj build\obj\crc32.obj build\obj\inffast.obj build\obj\inflate.obj build\obj\inftrees.obj build\obj\uncompr.obj build\obj\zutil.obj
PLUGIN=build\package\Scripts\NFSTRQuickRace.asi

all: plugin

pack:
	"$(PYTHON)" -I -B Scripts\pack.py

zlib: pack
	if not exist build\obj mkdir build\obj
	cl $(CFLAGS) /c /W0 /Fobuild\obj\ $(ZFILES)

plugin: zlib
	cl $(CFLAGS) /I"$(GUM)" /c /W0 /Fobuild\obj\ Scripts\engine.c
	cl $(CFLAGS) $(CPPFLAGS) /c /Fobuild\obj\ $(CPPFILES)
	link $(LINKFLAGS) /DLL /LIBPATH:"$(GUM)" /IMPLIB:build\obj\NFSTRQuickRace.lib /OUT:$(PLUGIN) \
	    build\obj\adler32.obj build\obj\crc32.obj build\obj\engine.obj build\obj\inffast.obj \
	    build\obj\inflate.obj build\obj\inftrees.obj build\obj\main.obj build\obj\overlay.obj \
	    build\obj\settings.obj build\obj\uncompr.obj build\obj\zutil.obj $(LIBS)

verify: zlib
	if not exist build\verify mkdir build\verify
	cl $(CFLAGS) $(CPPFLAGS) /DQR_VERIFY /c /Fobuild\verify\ $(CPPFILES)
	link $(LINKFLAGS) /OUT:build\check.exe $(ZOBJECTS) build\verify\main.obj build\verify\overlay.obj build\verify\settings.obj $(LIBS)
