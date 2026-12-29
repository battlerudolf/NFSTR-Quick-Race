GROUPS=('Rival1','Rival2','Regular','Epic','Dramatic')

def parse(text):
    rows=[line.split(';')[0].strip() for line in text.splitlines()]
    rows=[x for x in rows if x]
    if not rows or rows[0]!='[Music]':
        raise ValueError('Expected [Music]')
    fields={}
    for row in rows[1:]:
        name,eq,value=row.partition('=')
        name=name.strip()
        if not eq or name not in ('ScorePercent',*GROUPS) or name in fields:
            raise ValueError('Unknown or repeated music setting: '+row)
        fields[name]=value.strip()
    chance=fields.get('ScorePercent','')
    if not chance.isascii() or not chance.isdecimal() or not 0<=int(chance)<=100:
        raise ValueError('Expected ScorePercent=0..100')
    for group in GROUPS:
        if fields.get(group) not in ('0','1'):
            raise ValueError('Expected '+group+'=0 or 1')
    return {'percent':int(chance),'enabled':[g for g in GROUPS if fields[g]=='1']}
