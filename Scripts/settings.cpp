#include "quickrace.hpp"
#include <charconv>
#include <clocale>

namespace qr {
static Str trim(const Str& s){
    auto a=s.find_first_not_of(" \r\t");
    if(a==Str::npos)return {};
    return s.substr(a,s.find_last_not_of(" \r\t")-a+1);
}
struct Ini {
    std::map<Str,Str> fields;
    std::vector<Str> sections;
    explicit Ini(const Path& file,bool music){
        const auto data=bytes(file,65536);
        require(!data.empty(),"Empty INI.");
        Str text(data.begin(),data.end());
        if(text.compare(0,3,"\xef\xbb\xbf")==0)text.erase(0,3);
        Str section=music?"":"Rivals";
        for(size_t start=0;start<text.size();){
            auto end=text.find('\n',start);
            Str line=text.substr(start,end-start);
            start=end==Str::npos?text.size():end+1;
            line=trim(line.substr(0,line.find(';')));
            if(line.empty())continue;
            if(line[0]=='['){
                require(line.back()==']',"Malformed INI section.");
                section=line.substr(1,line.size()-2);
                require(music?section=="Music":(section=="CheaterSlots"||section=="Rivals"),"Unknown INI section.");
                require(std::find(sections.begin(),sections.end(),section)==sections.end(),"Duplicate INI section.");
                sections.push_back(section);
                continue;
            }
            auto sep=line.find('=');
            require(sep!=Str::npos&&!section.empty(),"Expected an INI key=value.");
            auto key=section+"."+trim(line.substr(0,sep)),value=trim(line.substr(sep+1));
            require(fields.emplace(key,value).second,"Duplicate INI key.");
        }
    }
    Str take(const Str& key){
        auto it=fields.find(key);
        if(it==fields.end())throw std::runtime_error("Missing setting: "+key);
        Str value=it->second;fields.erase(it);return value;
    }
    int number(const Str& key,int max){
        Str s=take(key);
        int n=0;
        auto parse=std::from_chars(s.data(),s.data()+s.size(),n);
        if(s.empty()||s[0]=='-'||parse.ptr!=s.data()+s.size()||parse.ec!=std::errc{}||n<0||n>max||
           (max==1&&s.size()!=1))throw std::runtime_error("Invalid setting: "+key);
        return n;
    }
    Str real(const Str& key,bool gap=false){
        Str s=take("Rivals."+key);
        if(gap&&s=="auto")return "0";
        std::replace(s.begin(),s.end(),',','.');
        double d=0;
        auto parse=std::from_chars(s.data(),s.data()+s.size(),d);
        if(s.empty()||parse.ptr!=s.data()+s.size()||parse.ec!=std::errc{}||!std::isfinite(d)||
           d<(gap?-500:0)||d>(gap?500:200))throw std::runtime_error("Invalid setting: "+key);
        char digits[64];
        auto out=std::to_chars(digits,digits+sizeof(digits),d,std::chars_format::general);
        require(out.ec==std::errc{},"INI conversion failed.");
        Str value(digits,out.ptr);
        if(value.find_first_of(".eE")==Str::npos)value+=".0";
        return value;
    }
};
Settings::Settings(const Path& dir){
    Ini rivals(dir/L"Settings.ini",false),score(dir/L"Music.ini",true);
    Str mode=rivals.fields.count("Rivals.ShortcutUsage")?rivals.take("Rivals.ShortcutUsage"):"default";
    for(char& c:mode)if(c>='A'&&c<='Z')c+=32;
    require(mode=="default"||mode=="random","ShortcutUsage: expected default or random.");
    random=mode=="random";
    tuning="{\"CatchUpPercent\": "+rivals.real("CatchUpPercent")+
        ", \"DifficultyPercent\": "+rivals.real("DifficultyPercent")+
        ", \"TargetGap\": "+rivals.real("TargetGap",true)+
        ", \"ShortcutUsage\": \""+mode+"\", \"CheaterSlots\": {";
    const bool slots=std::find(rivals.sections.begin(),rivals.sections.end(),"CheaterSlots")!=rivals.sections.end();
    int i=0;
    for(Str key:{"Easy","Normal","Hard","Extreme"}){
        if(i)tuning+=", ";
        tuning+="\""+key+"\": "+std::to_string(slots?rivals.number("CheaterSlots."+key,11):(i+1)%4);
        ++i;
    }
    tuning+="}}";
    music=", \"percent\": "+std::to_string(score.number("Music.ScorePercent",100))+", \"enabled\": [";
    bool first=true;
    for(Str key:{"Rival1","Rival2","Regular","Epic","Dramatic"}){
        if(!score.number("Music."+key,1))continue;
        if(!first)music+=", ";
        music+="\""+key+"\"";first=false;
    }
    music+="]}";
    require(score.fields.empty()&&rivals.fields.empty(),"Unknown INI key.");
}

// Decode and mix the three mono XAS clips from the installed game.
static std::vector<int> decode(const File& file,U offset,const char* hash){
    Bytes data(22484);file.read(data.data(),U(data.size()),offset);
    require(sum(data)==hash,"The local audio bank does not match Patch 35.");
    std::vector<int> samples;
    constexpr int p[]={0,240,460,392},q[]={0,0,-208,-220};
    auto big=[&](size_t k){return U(data.at(k))<<24|U(data.at(k+1))<<16|U(data.at(k+2))<<8|data.at(k+3);};
    auto word=[&](size_t k){return int16_t(data.at(k)|(data.at(k+1)<<8));};
    size_t n=12;
    while(data.at(n)==0x44){
        const size_t end=n+(big(n)&0xffffff),count=big(n+4),start=samples.size();
        require(end>n+8&&end<=data.size()&&(end-n-8)%76==0,"Invalid audio frame.");
        for(size_t k=n+8;k<end;k+=76)for(int i=0;i<4;i++){
            int a=word(k+i*4),b=word(k+i*4+2),type=a&15,scale=1<<(20-(b&15));
            require(type<4,"Invalid XAS predictor.");
            samples.push_back(a&~15);samples.push_back(b&~15);
            for(size_t j=k+16+i;j<k+76;j+=4){
                for(int shift:{4,0}){
                    int code=(data[j]>>shift)&15;
                    int v=(samples.back()*p[type]+samples[samples.size()-2]*q[type]+((code^8)-8)*scale+128)>>8;
                    samples.push_back(std::clamp(v,-32768,32767));
                }
            }
        }
        require(count<=samples.size()-start,"Invalid XAS length.");
        samples.resize(start+count);n=end;
    }
    require(samples.size()==37704&&data.at(n)==0x45,"Unexpected game sample.");
    return samples;
}
Str sample(const Path& root){
    File f(root/L"Data/Win32/AudioSuperBundle.sb");
    auto a=decode(f,249761536,"2fa31ad0fbdcc9329acdbd62cf7af242328410cfce844a9228822d4aeeb745af");
    auto b=decode(f,249377136,"4f61f4feff436c87331eaebf5efc743b1919568ff1936d2b37fbecd410b3a34d");
    auto c=decode(f,249040208,"9b9246eb46518eff69084ea063776e8aa80829805d3fa0a5fea575faa6a47169");
    std::vector<double> mix;
    double peak=30000;
    for(size_t i=0;i<a.size();i++){
        double v=.21*a[i]+.59*b[i]+.57*c[i];
        mix.push_back(v);peak=std::max(peak,std::abs(v));
    }
    Str pcm="RIFF";
    auto put=[&](U x,int n=4){pcm.append(reinterpret_cast<const char*>(&x),n);};
    const U len=U(mix.size())*4/3;
    put(len*2+36);pcm+="WAVEfmt ";put(16);put(0x10001);put(48000);put(96000);put(0x100002);pcm+="data";put(len*2);
    for(U i=0;i<len;i++){
        U k=i*3/4,t=i*3%4;
        double v=(30000./peak)*((4-t)*mix[k]+t*mix[(k+1)%mix.size()])/4;
        put(uint16_t(int(std::nearbyint(v))),2);
    }
    return "\""+hex(reinterpret_cast<const uint8_t*>(pcm.data()),pcm.size())+"\"";
}
Str assemble(Package& package,const Path& root,const Settings& settings){
    Str js=std::move(package.script);
    auto set=[&](const Str& name,const Str& value){
        const auto token="@QR_"+name+"@";
        auto pos=js.find(token);
        require(pos!=Str::npos,"Invalid player template.");
        js.replace(pos,token.size(),value);
    };
    set("MUSIC","{\"roles\": "+package.roles+settings.music);
    set("TUNING",settings.tuning);
    set("AUDIO",sample(root));
    return js;
}
}
