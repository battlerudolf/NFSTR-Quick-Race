DEFAULT_SLOTS={'Easy':1,'Normal':2,'Hard':3,'Extreme':0}

def parse_settings(text):
    tuning={}
    slots={}
    section='Rivals'
    seen=set()
    for line in text.splitlines():
        line=line.split(';')[0].strip()
        if not line:
            continue
        if line.startswith('['):
            if line not in ('[Rivals]','[CheaterSlots]') or line in seen:
                raise ValueError('Unknown or repeated section: '+line)
            seen.add(line)
            section=line[1:-1]
            continue
        k,sep,v=line.partition('=')
        k,v=k.strip(),v.strip()
        if section=='CheaterSlots':
            if not sep or k not in DEFAULT_SLOTS or k in slots:
                raise ValueError('Bad CheaterSlots setting: '+line)
            if not v.isascii() or not v.isdecimal() or not 0<=int(v)<=11:
                raise ValueError('CheaterSlots.'+k+' must be an integer from 0 to 11')
            slots[k]=int(v)
            continue
        if not sep or k not in ('CatchUpPercent','DifficultyPercent','TargetGap','ShortcutUsage') or k in tuning:
            raise ValueError('Bad setting: '+line)
        if k=='ShortcutUsage':
            if v.lower() not in ('default','random'):
                raise ValueError('Rivals.ShortcutUsage must be default or random')
            tuning[k]=v.lower()
            continue
        gap=k=='TargetGap'
        x=0 if gap and v=='auto' else float(v.replace(',','.'))
        if not (-500<=x<=500 if gap else 0<=x<=200):
            raise ValueError('Out of range: '+line)
        tuning[k]=x
    tuning.setdefault('ShortcutUsage','default')
    if len(tuning)!=4:
        raise ValueError('Missing racer setting')
    if '[CheaterSlots]' in seen and slots.keys()!=DEFAULT_SLOTS.keys():
        raise ValueError('Missing CheaterSlots: '+', '.join(k for k in DEFAULT_SLOTS if k not in slots))
    tuning['CheaterSlots']=slots or DEFAULT_SLOTS.copy()
    return tuning
