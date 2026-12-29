"""Local offline launcher for the tested PC build. No external Python required."""
import ctypes,datetime,json,lzma,msvcrt,os,shutil,subprocess,sys,threading,time,uuid,zipfile
from pathlib import Path
import frida,psutil
from overlay import CORE,EXE,EXE_HASH,require,sha,inventory,check_tree,plain,prepare,load_patch
from tuning import parse_settings
from music_config import parse as parse_music
from burst import wave

HOME=CORE.parent
def known_folder(number):
    dest=ctypes.create_unicode_buffer(260)
    require(ctypes.windll.shell32.SHGetFolderPathW(None,number,None,0,dest)==0 and dest.value,
            'Windows user folders are unavailable')
    return Path(dest.value)

DATA=known_folder(28)/'NFSTR Quick Race'
PROFILE=known_folder(5)/'NFSTR'
HELD=PROFILE.with_name('NFSTR.QuickRace-original')
ACTIVE=DATA/'active.json'
OPTIONS=['-NfsGame.CarSelectTimer','0.25','-NfsGame.ActivityTimer','0',
         '-NfsGame.ResultsTimer','11','-NfsGame.RewardsTimer','44','-NfsGame.SessionSummaryTimer','45']

def quiet():
    require(not any((p.info['name'] or '').lower()==EXE.lower() for p in psutil.process_iter(['name'])),
            'Close The Run first.')

def location(value):
    hint=HOME/'GamePath.txt'
    if not value and hint.exists():value=hint.read_text(encoding='utf-8-sig').strip()
    if not value:
        for folder in (HOME,HOME.parent,Path.cwd()):
            if (folder/EXE).is_file():value=str(folder);break
    if not value:
        value=input('Folder containing Need For Speed The Run.exe: ').strip()
    require(bool(value),'No game path')
    folder=Path(value.strip('"')).expanduser().resolve()
    if folder.name.lower()==EXE.lower():folder=folder.parent
    require((folder/EXE).is_file() and sha(folder/EXE)==EXE_HASH,
            'Wrong folder or unsupported EXE. Check GamePath.txt and your version.')
    return folder

def assemble(game):
    tuning=parse_settings((HOME/'Settings.ini').read_text(encoding='utf-8-sig'))
    music=parse_music((HOME/'Music.ini').read_text(encoding='utf-8-sig'))
    payload=json.loads(lzma.decompress((CORE/'runtime.xz').read_bytes()))
    source=payload['templates'][tuning['ShortcutUsage']]
    fields={'TUNING':tuning,'MUSIC':{'roles':payload['roles'],**music},'AUDIO':wave(game).hex()}
    for k,value in fields.items():
        marker='@QR_'+k+'@'
        require(source.count(marker)==1,'Incomplete runtime: '+k)
        source=source.replace(marker,json.dumps(value))
    require('installFormationTail' not in source and 'lineTest=' not in source,'Unexpected test code')
    return source,tuning,music

def write_json(path,value):
    temp=path.with_suffix('.tmp-'+uuid.uuid4().hex)
    with temp.open('x',encoding='utf8') as f:
        json.dump(value,f,ensure_ascii=False,indent=2)
        f.flush();os.fsync(f.fileno())
    temp.replace(path)

def backup(profile,expected,file):
    with zipfile.ZipFile(file,'x',zipfile.ZIP_DEFLATED) as z:
        for name in expected:z.write(profile/name,name)
    with zipfile.ZipFile(file) as z:
        require(z.testzip() is None and set(z.namelist())==set(expected),'Backup readback failed')
        import hashlib
        for name,want in expected.items():
            require(hashlib.sha256(z.read(name)).hexdigest()==want,'Backup mismatch: '+name)

def stage(game,cache,hashes,stock,run):
    quiet()
    mods=game/'Update/Mods'
    require(not plain(mods).exists() and not plain(HELD).exists() and not ACTIVE.exists(),'Another overlay or unfinished session')
    require(plain(PROFILE).is_dir() and (PROFILE/'settings/PROF_SAVE_body').is_file(),
            'Run the unmodified game once to create Documents/NFSTR.')
    profile=inventory(PROFILE)
    require(not any(k.startswith(('lab-','.quickrace-')) for k in profile),'An isolated profile is still active')
    ticket='.quickrace-'+run.name
    scratch=PROFILE.with_name('NFSTR'+ticket)
    backup(PROFILE,profile,run/'original.zip')
    shutil.copytree(PROFILE,scratch)
    check_tree(scratch,profile)
    (scratch/ticket).write_text(run.name,encoding='ascii')
    quiet()
    check_tree(PROFILE,profile)
    write_json(ACTIVE,{'folder':str(game),'run':run.name,'profile':profile,'cache':cache.name,'files':hashes,'stock':stock})
    PROFILE.rename(HELD)
    scratch.rename(PROFILE)
    cache.rename(mods)
    check_tree(mods,hashes)

def restore():
    quiet()
    info=json.loads(ACTIVE.read_text(encoding='utf8'))
    game=Path(info['folder'])
    require(game.is_absolute() and (game/EXE).is_file(),'Check the game folder in the recovery journal')
    name=info['run']
    require(len(name)==22 and name.isdecimal(),'Invalid recovery ticket')
    require(info['cache'].startswith('QuickRace-cache-') and Path(info['cache']).name==info['cache'],'Invalid cache')
    run=DATA/name
    ticket='.quickrace-'+name
    scratch=PROFILE.with_name('NFSTR'+ticket)
    plain(run)
    plain(game/'Update')
    if plain(HELD).exists():
        check_tree(HELD,info['profile'])
        if plain(PROFILE).exists():
            require((PROFILE/ticket).is_file() and (PROFILE/ticket).read_text(encoding='ascii')==name and not scratch.exists(),
                    'Unrecognized live profile; original kept separately.')
            PROFILE.rename(scratch)
        HELD.rename(PROFILE)
    check_tree(PROFILE,info['profile'])
    mods=plain(game/'Update/Mods')
    cache=plain(game/info['cache'])
    if mods.exists():
        require(not cache.exists(),'Both the cache and Mods exist; inspect manually')
        check_tree(mods,info['files'])
        mods.rename(cache)
    check_tree(cache,info['files'])
    check_tree(game/'Update/Patch',info['stock'])
    if plain(scratch).exists():
        marker=scratch/ticket
        require(plain(marker).read_text(encoding='ascii')==name,'Wrong temporary profile')
        tempFiles=inventory(scratch)
        saved=run/'session.zip'
        if saved.exists():saved=run/('session-'+uuid.uuid4().hex+'.zip')
        backup(scratch,tempFiles,saved)
        check_tree(scratch,tempFiles)
        # A partial cleanup must never prevent recovery on the next launch.
        ACTIVE.rename(run/'restored.json')
        try:shutil.rmtree(scratch)
        except OSError:print('Temporary session copy retained:',scratch,flush=True)
    else:
        ACTIVE.rename(run/'restored.json')
    print('RESTORED: original profile and Patch verified. No Mods active.',flush=True)

def play(game,source,run):
    proc=subprocess.Popen([str(game/EXE),*OPTIONS],cwd=game,stdin=subprocess.DEVNULL,
                          stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    session=None
    try:
        child=psutil.Process(proc.pid)
        born=child.create_time()
        write_json(run/'process.json',{'pid':proc.pid,'start':born})
        print('The Run started. Wait for QUICK RACE READY before opening Quick Race.',flush=True)
        try:proc.wait(timeout=max(0,15-(time.time()-born)))
        except subprocess.TimeoutExpired:pass
        require(proc.poll() is None and child.is_running() and Path(child.exe()).resolve()==(game/EXE).resolve()
                and abs(child.create_time()-born)<.05 and ACTIVE.exists(),'The Run exited or changed before setup')
        ready=threading.Event()
        session=frida.attach(proc.pid)
        failed=threading.Event()
        with (run/'native.log').open('x',encoding='utf8') as log:
            def message(msg,data):
                item=msg.get('payload',msg)
                if log.closed:return
                if log.tell()<24*1024*1024:
                    now=datetime.datetime.now().strftime('%H:%M:%S.%f')[:-3]
                    print(now,item,file=log,flush=True)
                if msg.get('type')=='error':
                    failed.set()
                    print('Quick Race script error. Exit the game and check native.log.',flush=True)
                if item=='ready':ready.set()
            agent=session.create_script(source+"\nsend('ready');")
            agent.on('message',message)
            agent.load()
            require(ready.wait(8) and not failed.is_set(),'Helper could not start')
            print('QUICK RACE READY. Leave this window open until the game exits.',flush=True)
            code=proc.wait()
            print('Game exit: 0x%08x'%(code&0xffffffff),flush=True)
            require(not failed.is_set(),'Runtime error. See native.log')
            return code
    finally:
        if proc.poll() is None:
            print('Please close the game. Waiting to restore your original profile.',flush=True)
            proc.wait()
        if session is not None and not session.is_detached:session.detach()

def main(args):
    command=args[0] if args else 'play'
    require(command in ('play','verify','recover','remove-cache'),'Invalid command')
    plain(DATA).mkdir(parents=True,exist_ok=True)
    with (DATA/'lock').open('a+b') as lock:
        lock.seek(0)
        try:msvcrt.locking(lock.fileno(),msvcrt.LK_NBLCK,1)
        except OSError:raise RuntimeError('Another Quick Race launcher is running.')
        quiet()
        if ACTIVE.exists():restore()
        if command=='recover':
            require(not HELD.exists(),'Check held profile: '+str(HELD))
            print('No pending recovery.');return 0
        game=location(args[1] if len(args)>1 else None)
        require(not (game/'Update/Mods').exists() and not HELD.exists(),'Close other mod managers first')
        if command=='remove-cache':
            meta,_=load_patch()
            cache=plain(game/('QuickRace-cache-'+meta['target'][:12]))
            if cache.exists():
                check_tree(cache,{k:v[2] for k,v in meta['layout'].items()})
                shutil.rmtree(cache)
            print('Generated cache removed. Your profile and archives are unchanged.')
            return 0
        cache,hashes,stock=prepare(game)
        source,tuning,music=assemble(game)
        import hashlib
        print('Overlay verified: 78 files. Runtime:',hashlib.sha256(source.encode()).hexdigest(),flush=True)
        print('Rivals:',tuning,'\nMusic:',music,flush=True)
        if command=='verify':return 0
        run=DATA/datetime.datetime.now().strftime('%Y%m%d%H%M%S%f00')
        run.mkdir()
        print('Session:',run,flush=True)
        try:
            stage(game,cache,hashes,stock,run)
            return play(game,source,run)
        finally:
            if ACTIVE.exists():restore()

if __name__=='__main__':
    try:sys.exit(main(sys.argv[1:]))
    except (Exception,KeyboardInterrupt) as e:
        print('Quick Race stopped:',str(e) or type(e).__name__,flush=True)
        if ACTIVE.exists():print('Close The Run, then use Recover.cmd. Journal:',ACTIVE,flush=True)
        sys.exit(1)
