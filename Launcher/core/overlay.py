"""Rebuild the local Quick Race overlay, then verify every byte by file hash."""
import hashlib,json,lzma,os,shutil,struct,uuid
from pathlib import Path
from contextlib import ExitStack

CORE=Path(__file__).resolve().parent
EXE='Need For Speed The Run.exe'
EXE_HASH='93f287a6655c80a5cfe445fc5a0816f466b42316ed9433b848a493bf6e90ff87'
def require(ok,why):
    if not ok:raise RuntimeError(why)

def sha(path):
    with path.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()

def plain(path):
    require(not path.is_symlink() and not path.is_junction(),'Link not supported: '+str(path))
    return path

def inventory(folder):
    require(plain(folder).is_dir(),'Missing directory: '+str(folder))
    result={}
    # Fail on unreadable directories and inspect links before descending.
    pending=[folder]
    while pending:
        for item in pending.pop().iterdir():
            if plain(item).is_dir():
                pending.append(item)
            else:
                require(item.is_file(),'Unexpected entry: '+str(item))
                result[item.relative_to(folder).as_posix()]=sha(item)
    return result

def check_tree(folder,expected):
    actual=inventory(folder)
    if actual!=expected:
        key=next(k for k in sorted(actual.keys()|expected.keys()) if actual.get(k)!=expected.get(k))
        raise RuntimeError(f'File differs from the supported build: {folder/key}')

def load_patch():
    info=json.loads((CORE/'release.json').read_text(encoding='utf8'))
    for name,value in info['files'].items():
        require(sha(CORE/name)==value,'Damaged package: '+name)
    data=lzma.decompress((CORE/'overlay.qrd').read_bytes())
    header=struct.unpack_from('<I',data)[0]
    meta=json.loads(data[4:4+header])
    require(0<meta['size']<500_000_000 and len(meta['layout'])==78,'Wrong overlay')
    for k in [*meta['sources'],*meta['stock'],*meta['layout']]:
        require(not Path(k).anchor and '..' not in Path(k).parts and ':' not in k,'Invalid file name')
    return meta,memoryview(data)[4+header:]

def check_game(game,meta):
    require(sha(game/EXE)==EXE_HASH,'Unsupported EXE. This release requires the tested PC build 1.1.0.0 / Patch 35.')
    check_tree(plain(game/'Update')/'Patch',meta['stock'])

def reconstruct(game,meta,delta,dest):
    total=meta['size']
    raw=bytearray(total)
    pos=0
    for name,(prefix,length,_) in meta['layout'].items():
        if not length:continue
        src=game/'Update/Patch'/name if name in meta['stock'] else game/name
        with src.open('rb') as f:seed=f.read(length)
        require(seed,'Empty reference: '+name)
        raw[pos:pos+length]=(seed*((length+len(seed)-1)//len(seed)))[:length]
        pos+=length
    require(pos==total,'Reference length')
    buf=memoryview(raw)
    pos=delta_at=0
    with ExitStack() as stack:
        files=[stack.enter_context((game/f).open('rb')) for f in meta['sources']]
        for src,off,size in meta['program']:
            require(0<size<=total-pos and off>=0,'Patch length')
            end=pos+size
            if src==-1:
                require(off+size<=pos,'Bad patch reference')
                buf[pos:end]=buf[off:off+size]
            elif src==-2:
                diff=delta[delta_at:delta_at+size]
                buf[pos:end]=bytes((a+b)&255 for a,b in zip(buf[pos:end],diff))
                delta_at+=size
            else:
                require(0<=src<len(files),'Patch source')
                f=files[src]
                f.seek(off)
                require(f.readinto(buf[pos:end])==size,'Truncated game data')
            pos=end
    require(pos==total and delta_at==len(delta) and hashlib.sha256(raw).hexdigest()==meta['target'],
            'Local data did not match. Check game files and Patch 35.')
    pos=0
    for name,(prefix,length,expected) in meta['layout'].items():
        dst=dest/name
        dst.parent.mkdir(parents=True,exist_ok=True)
        with dst.open('xb') as f:
            if prefix:
                src=game/'Update/Patch'/name
                require(src.stat().st_size==prefix,'Stock file changed')
                with src.open('rb') as original:shutil.copyfileobj(original,f)
            f.write(buf[pos:pos+length])
        pos+=length
        require(sha(dst)==expected,'Readback failed: '+name)

def prepare(game):
    meta,diff=load_patch()
    check_game(game,meta)
    hashes={k:v[2] for k,v in meta['layout'].items()}
    cache=plain(game/('QuickRace-cache-'+meta['target'][:12]))
    if cache.exists():check_tree(cache,hashes)
    else:
        print('Preparing Quick Race from local files. First run only...',flush=True)
        scratch=game/('QuickRace-build-'+uuid.uuid4().hex)
        scratch.mkdir()
        try:
            reconstruct(game,meta,diff,scratch)
            check_tree(scratch,hashes)
            scratch.rename(cache)
        finally:
            if scratch.exists():shutil.rmtree(scratch)
    return cache,hashes,meta['stock']
