# Turns the shots of record.cjs into extension/tour-*.webm and writes extension/tour-data.js.
# python scripts/tour/render.py            every clip in timeline.json
# Needs Pillow and ffmpeg (with libvpx-vp9) on the PATH.
import json,os,subprocess,sys
ROOT=os.path.abspath(os.path.join(os.path.dirname(__file__),'../..'));EXT=os.path.join(ROOT,'extension');os.chdir(os.path.join(ROOT,'tests/out/tour'))
CLIPS={'roster':('名簿を入れる','ファイルを入れるだけ'),'meet':('Meet に参加する','人数の表示と退出'),'check':('出欠を確認する','番号の順に3つ'),'copy':('コピーして報告する','出席者と欠席者')}
NAME={k:f'tour-{i}-{k}.webm' for i,k in enumerate(CLIPS,1)}
if len(sys.argv)<2:
    ids=[c['id'] for c in json.load(open('timeline.json',encoding='utf-8'))['clips']]
    jobs=[subprocess.Popen([sys.executable,os.path.abspath(__file__) if os.path.isabs(__file__) else os.path.join(ROOT,'scripts/tour/render.py'),k]) for k in ids]
    if any([j.wait() for j in jobs]):sys.exit(1)
    data=[{'file':NAME[k],'name':a,'about':b,**json.load(open(k+'.json',encoding='utf-8'))} for k,(a,b) in CLIPS.items()]
    with open(os.path.join(EXT,'tour-data.js'),'w',encoding='utf-8',newline='\n') as f:
        f.write('// Written by scripts/tour/render.py. cues: [second, caption]\nconst tourClips=[\n'+',\n'.join('  '+json.dumps(d,ensure_ascii=False) for d in data)+'\n];\n')
    sys.exit()
from PIL import Image,ImageDraw,ImageFont
FPS=30;OW,OH=1280,800
t=json.load(open('timeline.json',encoding='utf-8'));W,H=t['W'],t['H'];S=2
c=next(k for k in t['clips'] if k['id']==sys.argv[1])
K=OW/(W*S)
ff=subprocess.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{OW}x{OH}','-r',str(FPS),'-i','-','-an','-c:v','libvpx-vp9','-crf','34','-b:v','0','-row-mt','1','-threads','2','-cpu-used','2','-pix_fmt','yuv420p',os.path.join(EXT,NAME[c['id']])],stdin=subprocess.PIPE)
A=4
def arrow():
    im=Image.new('RGBA',(34*A,44*A));d=ImageDraw.Draw(im)
    p=[(4,3),(4,33),(11.5,26.5),(16.5,38),(22,35.5),(17,24.5),(27,24)]
    d.polygon([(x*A,y*A) for x,y in p],fill=(20,18,40,255));d.line([(x*A,y*A) for x,y in p+p[:2]],fill=(255,255,255,255),width=int(2.4*A),joint='curve')
    return im.resize((34,44),Image.LANCZOS)
CUR=arrow()
def card(name):
    f=ImageFont.truetype('C:/Windows/Fonts/BIZ-UDGothicB.ttc',18*2);w=int(f.getlength(name))+92
    im=Image.new('RGBA',(w,84));d=ImageDraw.Draw(im);d.rounded_rectangle((1,1,w-2,82),16,fill=(255,255,255,245),outline=(60,52,137,255),width=3)
    d.polygon([(20,18),(40,18),(52,30),(52,66),(20,66)],fill=(60,52,137,255));d.polygon([(40,18),(40,30),(52,30)],fill=(196,194,214,255));d.text((66,42),name,font=f,fill=(30,27,58,255),anchor='lm')
    return im.resize((w*3//4,63),Image.LANCZOS)
ease=lambda u:u*u*(3-2*u)
img=None;prev=None;fade=[0,1];pos=list(c['at']);cam=[W/2,H/2,1.0];click=99;fil=None;fp=None;held=False;cues=[];n=0;last=None
def frame():
    global click,n,last
    b=img
    if fade[0]<fade[1]:
        fade[0]+=1;b=Image.blend(prev,img,fade[0]/(fade[1]+1))
    cw,ch=W/cam[2],H/cam[2];x0=min(max(cam[0]-cw/2,0),W-cw);y0=min(max(cam[1]-ch/2,0),H-ch)
    key=(id(b),x0,y0,cw)
    if last and last[0]==key and b is img: o=last[1].copy()
    else:
        o=b.resize((OW,OH),Image.BILINEAR if cam[2]!=1 and cam[2]%1 else Image.LANCZOS,box=(x0*S,y0*S,(x0+cw)*S,(y0+ch)*S))
        if b is img:last=(key,o.copy())
    z=OW/cw;px,py=(pos[0]-x0)*z,(pos[1]-y0)*z
    if fil:
        fx,fy=((pos if held else fp)[0]-x0)*z,((pos if held else fp)[1]-y0)*z;o.paste(fil,(int(fx-fil.width/2 if not held else fx-fil.width*.35),int(fy-fil.height/2)),fil)
    if click<14:
        u=click/14;r=10+34*ease(u);v=Image.new('RGBA',(120*2,120*2));ImageDraw.Draw(v).ellipse((120-r*2,120-r*2,120+r*2,120+r*2),fill=(224,154,43,int(150*(1-u))),outline=(224,154,43,int(255*(1-u))),width=6)
        v=v.resize((120,120),Image.LANCZOS);o.paste(v,(int(px-60),int(py-60)),v);click+=1
    o.paste(CUR,(round(px-4),round(py-3)),CUR);ff.stdin.write(o.tobytes());n+=1
def run(ms,step=None):
    k=max(1,round(ms*FPS/1000))
    for i in range(k):
        if step:step(ease((i+1)/k))
        frame()
for o in c['ops']:
    k=o['op']
    if k=='img':
        im=Image.open(o['f']).convert('RGB').crop((0,0,W*S,H*S));prev,img=img or im,im;fade=[0,round(o['fade']*FPS/1000)] if prev is not im and o['fade'] else [1,1]
        for _ in range(fade[1] if fade[0]==0 else 0):frame()
    elif k=='hold':run(o['ms'])
    elif k=='say':cues.append([round(n/FPS,2),o['t']])
    elif k=='move':
        x,y=pos;run(o['ms'],lambda u:pos.__setitem__(slice(None),[x+(o['x']-x)*u,y+(o['y']-y)*u]))
    elif k=='cam' and not o['ms']:cam=[o['x'],o['y'],o['z']]
    elif k=='cam':
        a=cam[:];run(o['ms'],lambda u:cam.__setitem__(slice(None),[a[0]+(o['x']-a[0])*u,a[1]+(o['y']-a[1])*u,a[2]+(o['z']-a[2])*u]))
    elif k=='click':click=0;run(160)
    elif k=='file':fil=card(o['name']);fp=[o['x']-60,o['y']-20]
    elif k=='grab':held=True
    elif k=='drop':fil=None;click=0
run(400)
ff.stdin.close();ff.wait();json.dump({'sec':round(n/FPS,2),'cues':cues},open(c['id']+'.json','w',encoding='utf-8'),ensure_ascii=False)
print(c['id'],round(n/FPS,1),'s')
