"""Build a mono in-memory loop from this install's three Uzi layers."""
import hashlib

LAYERS = (
    (249761536, '2fa31ad0fbdcc9329acdbd62cf7af242328410cfce844a9228822d4aeeb745af'),
    (249377136, '4f61f4feff436c87331eaebf5efc743b1919568ff1936d2b37fbecd410b3a34d'),
    (249040208, '9b9246eb46518eff69084ea063776e8aa80829805d3fa0a5fea575faa6a47169'),
)

# Mono EA XAS. Predictor table: FFmpeg libavcodec/adpcm.c, ADPCM_EA_XAS.
def decode(buf):
    samples = []
    n = 12
    while buf[n] == 0x44:
        end = n + int.from_bytes(buf[n+1:n+4], 'big')
        count = int.from_bytes(buf[n+4:n+8], 'big')
        frame = []
        for start in range(n+8, end, 76):
            block = buf[start:start+76]
            for i in range(4):
                a = int.from_bytes(block[4*i:4*i+2], 'little', signed=True)
                b = int.from_bytes(block[4*i+2:4*i+4], 'little', signed=True)
                p,q = [(0,0),(240,0),(460,-208),(392,-220)][a&15]
                scale = 1 << (20-(b&15))
                frame.extend((a&~15,b&~15))
                for byte in block[16+i::4]:
                    for code in (byte>>4,byte&15):
                        x = (frame[-1]*p+frame[-2]*q+((code^8)-8)*scale+128)>>8
                        frame.append(max(-32768,min(32767,x)))
        samples.extend(frame[:count])
        n = end
    if len(samples) != 37704 or buf[n] != 0x45 or int.from_bytes(buf[6:8],'big') != 36000:
        raise ValueError('Unexpected Uzi format')
    return samples

def wave(game):
    layers = []
    with (game/'Data/Win32/AudioSuperBundle.sb').open('rb') as f:
        for offset,expected in LAYERS:
            f.seek(offset)
            data = f.read(22484)
            if hashlib.sha256(data).hexdigest() != expected:
                raise ValueError('Uzi sample mismatch')
            layers.append(decode(data))
    # Keep the metallic attack prominent over the engine; leave headroom.
    mono = [.21*b+.59*h+.57*m for b,h,m in zip(*layers)]
    gain = min(1.,30000/max(map(abs,mono)))
    pcm = bytearray()
    for i in range(len(mono)*4//3):
        j,r = divmod(i*3,4)
        value = round(gain*((4-r)*mono[j]+r*mono[(j+1)%len(mono)])/4)
        pcm.extend(value.to_bytes(2,'little',signed=True))
    def word(v):
        return v.to_bytes(4,'little')
    return (b'RIFF'+word(len(pcm)+36)+b'WAVEfmt '+word(16)+b'\x01\0\x01\0'+
            word(48000)+word(96000)+b'\x02\0\x10\0data'+word(len(pcm))+pcm)
