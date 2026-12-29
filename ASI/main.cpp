#include "quickrace.hpp"
#include <cstdio>
#include <memory>

static_assert(sizeof(void*)==4);
extern "C" void qr_engine(char*,void (*)(char*));
namespace qr {
static LONG warned;
void report(const char*) {}
void error(const char* why){
    if(InterlockedExchange(&warned,1))return;
    report(why);
    MessageBoxA(nullptr,why,"Quick Race - close the game and check the installation",MB_OK|MB_ICONERROR|MB_SETFOREGROUND);
}
extern "C" void qr_message(const char* text,int failure){
    if(failure)error(text);else report(text);
}
static Path folder(){
    wchar_t path[1024];
    DWORD n=GetModuleFileNameW(nullptr,path,1024);
    require(n>0&&n<1024,"Cannot locate game.");
    return Path(path).parent_path();
}
static void supported(const Path& root){
    require(sum(bytes(root/L"Need For Speed The Run.exe",128*1024*1024))==build,
            "This version of Quick Race requires the tested 1.1.0.0 EXE.");
}
#ifndef QR_VERIFY
static DWORD WINAPI run(void* parameter){
    try {
        std::unique_ptr<Str> js(static_cast<Str*>(parameter));
        // Wait until the game has initialized its settings and graphics.
        Sleep(15000);
        for(int i=0;i<600;++i){
            if(*reinterpret_cast<void* volatile*>(0x2880420)&&
               *reinterpret_cast<void* volatile*>(0x28800c4)&&
               *reinterpret_cast<void* volatile*>(0x288c438)&&
               *reinterpret_cast<void* volatile*>(0x288aea4)&&
               *reinterpret_cast<void* volatile*>(0x2753f20))break;
            if(i==599)throw std::runtime_error("Game initialization timed out.");
            Sleep(100);
        }
        report("starting local player");
        Str head=R"JS((function(){
'use strict';
const gameSettings=ptr(0x2880420).readPointer();
const timers=[[0x20,600,0],[0x24,18,11],[0x28,25,44],[0x2c,20,45],[0x48,30,.25]];
const previousTimers=timers.map(([offset])=>gameSettings.add(offset).readFloat());
globalThis.send(['qr-settings',previousTimers]);
if(!timers.every(([,base,value],i)=>previousTimers[i]===base||previousTimers[i]===value))
    throw Error('Unsupported game timers: '+previousTimers);
for(const [offset,,value] of timers)gameSettings.add(offset).writeFloat(value);
)JS";
        head+="const send=()=>{};\n";
        js->insert(0,head);
        js->append("\nglobalThis.send(['qr-ready',timers.map(([k])=>gameSettings.add(k).readFloat())]);\n})();\n");
        char* code=_strdup(js->c_str());
        require(code!=nullptr,"Not enough memory to start Quick Race.");
        js.reset();
        qr_engine(code,[](char* p){free(p);});
    }catch(const std::exception& e){error(e.what());}
    return 0;
}

#pragma comment(linker,"/EXPORT:InitializeASI=_InitializeASI")
extern "C" void __cdecl InitializeASI(){
    static LONG once;
    if(InterlockedExchange(&once,1))return;
    if(GetModuleHandleW(nullptr)!=reinterpret_cast<HMODULE>(0x400000)||
       GetModuleHandleW(L"Need For Speed The Run.exe")!=GetModuleHandleW(nullptr))return;
    try {
        report("InitializeASI");
        const auto root=folder(),dir=root/L"Scripts/QuickRace";
        supported(root);
        Settings ini(dir);
        Package pack(dir,ini.random);
        auto cache=pack.prepare(root,dir);
        auto script=std::make_unique<Str>(assemble(pack,root,ini));
        pack.mount(root,cache);
        auto* arg=script.release();
        HANDLE worker=CreateThread(nullptr,0,run,arg,0,nullptr);
        if(!worker){delete arg;throw std::runtime_error("Cannot start Quick Race.");}
        CloseHandle(worker);
    }catch(const std::exception& e){error(e.what());}
}
#endif
}

#ifdef QR_VERIFY
int wmain(int argc,wchar_t** argv){
    using namespace qr;
    try{
        require(argc==3,"Expected game and private staging directory.");
        Path root=argv[1],dir=argv[2];
        supported(root);
        Settings ini(dir);Package pack(dir,ini.random);
        pack.prepare(root,dir);
        Str js=assemble(pack,root,ini);
        printf("PASS: %zu files, %zu bytes JS, %s\n",pack.items.size(),js.size(),sum(Bytes(js.begin(),js.end())).c_str());
        printf("%s\n%s\n",ini.tuning.c_str(),ini.music.c_str());
        return 0;
    }catch(const std::exception& e){fprintf(stderr,"FAIL: %s\n",e.what());return 1;}
}
#endif
