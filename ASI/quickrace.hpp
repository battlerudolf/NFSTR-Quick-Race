#pragma once
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <bcrypt.h>
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <filesystem>
#include <map>
#include <stdexcept>
#include <string>
#include <vector>

namespace qr {
namespace fs=std::filesystem;
using Path=fs::path;
using Bytes=std::vector<uint8_t>;
using Str=std::string;
using U=uint32_t;
using Hash=std::array<uint8_t,32>;
constexpr auto build="93f287a6655c80a5cfe445fc5a0816f466b42316ed9433b848a493bf6e90ff87";
inline void require(bool ok,const char* why){if(!ok)throw std::runtime_error(why);}
struct File {
    HANDLE h;
    explicit File(const Path& p,bool write=false):h(CreateFileW(p.c_str(),write?GENERIC_WRITE:GENERIC_READ,
        write?0:FILE_SHARE_READ,nullptr,write?CREATE_NEW:OPEN_EXISTING,FILE_ATTRIBUTE_NORMAL,nullptr)){
        require(h!=INVALID_HANDLE_VALUE,write?"Cannot create local data. Check write access and disk space.":"Cannot open a required game or mod file.");
    }
    ~File(){CloseHandle(h);}
    File(const File&)=delete;
    U size()const{
        LARGE_INTEGER n{};
        require(GetFileSizeEx(h,&n)&&n.QuadPart>=0&&n.QuadPart<0x80000000LL,"Invalid file size.");
        return U(n.QuadPart);
    }
    void read(void* data,U n,U off=0)const{
        LARGE_INTEGER pos{};pos.QuadPart=off;
        DWORD got=0;
        require(SetFilePointerEx(h,pos,nullptr,FILE_BEGIN)&&ReadFile(h,data,n,&got,nullptr)&&got==n,"Incomplete read.");
    }
    void write(const void* data,U n){
        DWORD done=0;
        require(WriteFile(h,data,n,&done,nullptr)&&done==n,"Cannot save local data.");
    }
};
inline Bytes bytes(const Path& p,U maximum=64*1024*1024){
    File in(p);
    const U len=in.size();
    require(len<=maximum,"Unexpected file length.");
    Bytes b(len);
    if(len)in.read(b.data(),len);
    return b;
}
inline Str hex(const uint8_t* d,size_t n){
    static const char digits[]="0123456789abcdef";
    Str s(n*2,'0');
    for(size_t i=0;i<n;++i){s[2*i]=digits[d[i]>>4];s[2*i+1]=digits[d[i]&15];}
    return s;
}
inline Hash sha(const Bytes& data){
    Hash result{};
    BCRYPT_ALG_HANDLE alg=nullptr;
    BCRYPT_HASH_HANDLE hash=nullptr;
    bool ok=BCryptOpenAlgorithmProvider(&alg,BCRYPT_SHA256_ALGORITHM,nullptr,0)>=0&&
        BCryptCreateHash(alg,&hash,nullptr,0,nullptr,0,0)>=0&&
        BCryptHashData(hash,const_cast<PUCHAR>(data.data()),ULONG(data.size()),0)>=0&&
        BCryptFinishHash(hash,result.data(),ULONG(result.size()),0)>=0;
    if(hash)BCryptDestroyHash(hash);
    if(alg)BCryptCloseAlgorithmProvider(alg,0);
    require(ok,"SHA-256 unavailable.");
    return result;
}
inline Str sum(const Bytes& data){Hash h=sha(data);return hex(h.data(),h.size());}
struct Item {
    Path name;
    U prefix,length;
    Hash expected,stock;
};
struct Package {
    std::vector<Item> items;
    std::vector<Path> sources;
    struct Run {int32_t source;U off,length;};
    std::vector<Run> program;
    Bytes changes;
    U total;
    Str roles,script;
    Package(const Path& dir,bool random);
    Path prepare(const Path& root,const Path& dir);
    void mount(const Path& root,const Path& cache);
};
struct Settings {
    Str tuning,music;
    bool random;
    explicit Settings(const Path& dir);
};
Str sample(const Path& root);
Str assemble(Package& package,const Path& root,const Settings& settings);
void report(const char* line);
void error(const char* reason);
void start_script(const char* text);
}
