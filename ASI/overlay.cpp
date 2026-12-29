#include "quickrace.hpp"
#include "data.h"
#include "zlib.h"
#include <memory>

namespace qr {
struct Reader {
    const uint8_t* ptr;
    U left;
    const uint8_t* take(U n){
        require(n<=left,"Invalid QuickRace.dat.");
        auto* p=ptr;ptr+=n;left-=n;return p;
    }
    template<typename T>T get(){
        T value;std::memcpy(&value,take(sizeof(T)),sizeof(T));return value;
    }
    Str string(){
        U n=get<U>();
        return Str(reinterpret_cast<const char*>(take(n)),n);
    }
    Path path(){
        Str s=string();
        require(!s.empty()&&s.size()<128&&s[0]!='\\'&&s.find_first_of("/:")==Str::npos&&s.find("..")==Str::npos,
                "Invalid relative path.");
        return Path(s);
    }
};

Package::Package(const Path& dir,bool random){
    Bytes packed=bytes(dir/L"QuickRace.dat",DAT_SIZE);
    require(packed.size()==DAT_SIZE&&sum(packed)==DAT_HASH,"Damaged or mismatched QuickRace.dat. Reinstall Quick Race.");
    Bytes raw(RAW_SIZE);uLongf size=RAW_SIZE;
    require(uncompress(raw.data(),&size,packed.data(),DAT_SIZE)==Z_OK&&size==RAW_SIZE,"Cannot open QuickRace.dat.");
    Reader in{raw.data(),RAW_SIZE};
    const U files=in.get<U>(),sourceCount=in.get<U>(),count=in.get<U>(),changeSize=in.get<U>();
    total=in.get<U>();
    require(files==78&&sourceCount==90&&count<100000&&total==266042730,"Unsupported data.");
    for(U i=0;i<files;i++){
        Item v;v.name=in.path();v.prefix=in.get<U>();v.length=in.get<U>();
        v.expected=in.get<Hash>();v.stock=in.get<Hash>();items.push_back(v);
    }
    for(U i=0;i<sourceCount;i++)sources.push_back(in.path());
    static_assert(sizeof(Run)==12);
    for(U i=0;i<count;i++)program.push_back(in.get<Run>());
    auto* p=in.take(changeSize);
    changes.assign(p,p+changeSize);
    roles=in.string();
    if(random)in.take(in.get<U>());
    script=in.string();
    if(!random)in.take(in.get<U>());
    require(!in.left,"Unexpected data trailer.");
}

static void plain(const Path& p){
    DWORD a=GetFileAttributesW(p.c_str());
    require(a==INVALID_FILE_ATTRIBUTES||!(a&FILE_ATTRIBUTE_REPARSE_POINT),"Cache must be a regular directory.");
}
static void verify(const std::vector<Item>& items,const Path& cache){
    for(const auto& item:items){
        auto file=cache/item.name;
        plain(file);
        require(sha(bytes(file))==item.expected,"Cache mismatch. Close the game and remove only Scripts\\QuickRace\\Cache-67737d8b.");
    }
}
Path Package::prepare(const Path& root,const Path& dir){
    const auto patch=root/L"Update"/L"Patch",cache=dir/L"Cache-67737d8b";
    require(!fs::exists(root/L"Update"/L"Mods"),"Another Update\\Mods is active. Close the other mod manager first.");
    for(const auto& item:items)if(item.stock!=Hash{})
        require(sha(bytes(patch/item.name))==item.stock,"Game patch mismatch. Quick Race requires Patch 35.");
    plain(cache);
    if(fs::exists(cache)){verify(items,cache);report("cache verified");return cache;}
    report("building cache");
    // All range references point into local game files or fully decoded bytes.
    // Release the large temporary allocation before game initialization.
    Bytes data(total);
    U pos=0;
    for(const auto& item:items){
        U n=item.length;
        if(!n)continue;
        require(n<=total-pos,"Invalid cache range.");
        File base((item.stock==Hash{}?root:patch)/item.name);
        const U span=std::min(base.size(),n);
        require(span!=0,"Empty reference file.");
        base.read(data.data()+pos,span);
        for(U used=span;used<n;){
            const U step=std::min(used,n-used);
            std::memcpy(data.data()+pos+used,data.data()+pos,step);used+=step;
        }
        pos+=n;
    }
    require(pos==total,"Cache size mismatch.");
    std::vector<std::unique_ptr<File>> refs;
    for(const auto& name:sources)refs.push_back(std::make_unique<File>(root/name));
    pos=0;U change=0;
    for(const auto& op:program){
        auto* to=data.data()+pos;
        require(op.length&&op.length<=total-pos,"Invalid command.");
        if(op.source==-1){
            require(op.off<=pos&&op.length<=pos-op.off,"Invalid prior range.");
            std::memcpy(to,data.data()+op.off,op.length);
        }else if(op.source==-2){
            require(op.length<=changes.size()-change,"Invalid delta range.");
            for(U j=0;j<op.length;j++)to[j]=uint8_t(to[j]+changes[change++]);
        }else{
            require(U(op.source)<refs.size(),"Invalid source range.");
            refs[op.source]->read(to,op.length,op.off);
        }
        pos+=op.length;
    }
    require(pos==total&&change==changes.size()&&sum(data)=="67737d8bb19cb3e5cf720a15aef3f1794c5088616de8ed1862a4f14c750bbabe",
            "Installed game data did not match Quick Race.");
    auto stage=dir/(L"Building-"+std::to_wstring(GetCurrentProcessId())+L"-"+std::to_wstring(GetTickCount64()));
    require(fs::create_directory(stage),"Cannot create the cache. Check folder permissions.");
    try {
        pos=0;
        for(const auto& item:items){
            auto path=stage/item.name;
            fs::create_directories(path.parent_path());
            File out(path,true);
            if(item.prefix){
                auto head=bytes(patch/item.name);
                require(head.size()==item.prefix,"Reference length changed.");
                out.write(head.data(),item.prefix);
            }
            if(item.length)out.write(data.data()+pos,item.length);
            pos+=item.length;
        }
        verify(items,stage);
        require(MoveFileExW(stage.c_str(),cache.c_str(),MOVEFILE_WRITE_THROUGH)!=0,"Cannot activate the finished cache.");
    }catch(...){
        std::error_code ec;fs::remove_all(stage,ec);throw;
    }
    report("cache built and verified");
    return cache;
}
void Package::mount(const Path& root,const Path& cache){
    using Add=bool(WINAPI*)(const wchar_t*,const wchar_t*,int);
    using Remove=void(WINAPI*)(const wchar_t*);
    auto loader=GetModuleHandleW(L"dinput8.dll");
    auto add=reinterpret_cast<Add>(GetProcAddress(loader,"AddVirtualPathForOverloadW"));
    auto remove=reinterpret_cast<Remove>(GetProcAddress(loader,"RemoveVirtualPathFromOverloadW"));
    require(add&&remove,"Use the supplied x86 Ultimate ASI Loader v10.1.4 (dinput8.dll).");
    const auto mods=root/L"Update"/L"Mods";
    size_t i=0;
    try{
        for(;i<items.size();i++){
            const auto& item=items[i];
            require(add((mods/item.name).c_str(),(cache/item.name).c_str(),0),"Another mod overrides Quick Race data.");
        }
        require(sha(bytes(mods/L"package.mft"))==sha(bytes(cache/L"package.mft")),"Quick Race is not visible to the game.");
    }catch(...){
        while(i)remove((mods/items[--i].name).c_str());
        throw;
    }
    report("mounted 78");
}
}
