"""Poster concepts, 1200 x 630. Keep faces and titles inside x 95-1105, y 55-575: the portfolio tile crops to that.

Usage: COVER_FONTS=FONTFOLDER python3 tools/art/covers.py FOLDER, then: inkscape --export-type=png --export-width=1200 FOLDER/*.svg
Needs uharfbuzz and fonttools. Install Fascinate Inline, Limelight and Yanone Kaffeesatz (bold). FONTFOLDER holds latin.ttf (Yanone Kaffeesatz,
Latin and Cyrillic) and Noto Sans extra bold as greek, arabic, deva, hebrew, thai, geor, armn, ethi, taml, beng, jp, kr and tc .ttf.
"""
import sys, math, random
sys.dont_write_bytecode=True
import agents as A
A.halo=lambda c:''
OUT=sys.argv[1].rstrip('/')+'/'
random.seed(4)
W,H=1200,630
DEFS='''<defs>
<linearGradient id="gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3c4"/><stop offset=".42" stop-color="#f6c544"/><stop offset=".55" stop-color="#b8790f"/><stop offset=".72" stop-color="#f0b52e"/><stop offset="1" stop-color="#ffe9a3"/></linearGradient>
<linearGradient id="goldh" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#a86a0c"/><stop offset=".3" stop-color="#ffe08a"/><stop offset=".5" stop-color="#f6c544"/><stop offset=".75" stop-color="#fff3c4"/><stop offset="1" stop-color="#a86a0c"/></linearGradient>
<radialGradient id="vig" cx=".5" cy=".45" r=".72"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".78"/></radialGradient>
<linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#050302" stop-opacity="0"/><stop offset=".55" stop-color="#050302" stop-opacity=".88"/><stop offset="1" stop-color="#050302"/></linearGradient>
<filter id="b4" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="4"/></filter><filter id="b12" x="-80%" y="-80%" width="260%" height="260%"><feGaussianBlur stdDeviation="12"/></filter><filter id="b30" x="-80%" y="-80%" width="260%" height="260%"><feGaussianBlur stdDeviation="30"/></filter>
<filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="3"/><feColorMatrix values="0 0 0 0 .5  0 0 0 0 .5  0 0 0 0 .5  .9 .9 0 0 -.78"/></filter>
%s</defs>'''
def rect(x,y,w,h,f,m=''): return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="{f}" {m}/>'
def g(s,m): return f'<g {m}>{s}</g>'
def rays(cx,cy,r,n,fill,off=0,op=1,a0=0,a1=360,taper=.5):
    st=(a1-a0)/n; out=''
    for i in range(n):
        a=math.radians(a0+off+i*st); b=math.radians(a0+off+(i+taper)*st)
        out+=f'M{cx} {cy}L{cx+r*math.cos(a):.1f} {cy+r*math.sin(a):.1f}L{cx+r*math.cos(b):.1f} {cy+r*math.sin(b):.1f}z'
    return f'<path d="{out}" fill="{fill}" opacity="{op}"/>'
def fig(draw,c,cx,top,s,flip=False,glow=None,shade=0):
    """An agent with rim light, its own cast shadow, and a gradient falling into the dark."""
    body=draw(c); t=f'translate({cx} {top}) scale({-s if flip else s} {s}) translate(-60 0)'
    out=''
    if glow: out+=g(g(body,'filter="url(#sil-%s)"'%glow[0]),f'transform="{t}" opacity="{glow[1]}"')
    return out+g(body,f'transform="{t}"')
def sil(id,color,blur): # a blurred silhouette in one colour, for rim light and shadows
    r,gg,b=[int(color[i:i+2],16)/255 for i in (1,3,5)]
    return f'<filter id="sil-{id}" x="-40%" y="-40%" width="180%" height="180%"><feColorMatrix values="0 0 0 0 {r:.3f} 0 0 0 0 {gg:.3f} 0 0 0 0 {b:.3f} 0 0 0 1 0"/><feGaussianBlur stdDeviation="{blur}"/></filter>'
SILS=sil('gold','#ffc93c',1.6)+sil('black','#000000',4)+sil('red','#ff6a5a',2)+sil('blue','#69a8ff',2)
def text(x,y,size,s,font='Fascinate Inline',fill='url(#gold)',sp=0,anchor='middle',m=''):
    return f'<text x="{x}" y="{y}" font-size="{size}" font-family="{font}" text-anchor="{anchor}" letter-spacing="{sp}" fill="{fill}" {m}>{s}</text>'
def title(x,y,size,s,font='Fascinate Inline',sp=0,anchor='middle',depth=6,fill='url(#gold)',edge='#5a3404'):
    out=text(x,y+depth+6,size,s,font,'#000',sp,anchor,'opacity=".75" filter="url(#b4)"')
    for d in range(depth,0,-1): out+=text(x,y+d,size,s,font,edge if d<depth else '#2a1702',sp,anchor)
    return out+text(x,y,size,s,font,fill,sp,anchor)
def deco_rule(cx,y,w,color='url(#goldh)'):
    return rect(cx-w/2,y,w,2.5,color)+rect(cx-w/2+30,y+6,w-60,1.2,color)+f'<path d="M{cx} {y-7}L{cx+11} {y+3.500}L{cx} {y+14}L{cx-11} {y+3.500}z" fill="#f6c544" stroke="#140d03" stroke-width="2"/>'
def frame(m=16,color='url(#goldh)'):
    out=''
    for d,w in ((m,2.6),(m+7,1)):
        k=26
        out+=f'<path d="M{d+k} {d}H{W-d-k}V{d+k/2}H{W-d-k/2}V{d+k}H{W-d}V{H-d-k}H{W-d-k/2}V{H-d-k/2}H{W-d-k}V{H-d}H{d+k}V{H-d-k/2}H{d+k/2}V{H-d-k}H{d}V{d+k}H{d+k/2}V{d+k/2}H{d+k}z" fill="none" stroke="#f0bd45" stroke-width="{w}"/>'
    return out
GRAIN='<rect width="1200" height="630" filter="url(#grain)" opacity=".22"/>'
def save(name,body,defs=''):
    open(OUT+name+'.svg','w').write(f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">{DEFS.replace("%s</defs>",SILS+defs+"</defs>")}{body}</svg>')
def glow_eyes(cx,top,s):
    e=''.join(f'<ellipse cx="{cx+k*7.500*s}" cy="{top+52*s}" rx="{8*s}" ry="{4*s}" fill="#ffb21a" filter="url(#b12)" opacity=".85"/>' for k in(-1,1)); return e
NIGHT=dict(A.NIGHT,coat='#2c2717',hat='#332d1b',hat2='#17130a')
SUB='A WORD GAME OF SPIES IN 3,000 LANGUAGES'
def small(x,y,s,size=17,fill='#f3ddb0',sp=5,anchor='middle'): return text(x,y,size,s,'Limelight',fill,sp,anchor)

# 1 ---------- the line-up
def lineup():
    d='''<radialGradient id="r" cx="1" cy=".45" r="1"><stop offset="0" stop-color="#ff5a45"/><stop offset=".45" stop-color="#b3141d"/><stop offset="1" stop-color="#3d0409"/></radialGradient>
    <radialGradient id="bl" cx="0" cy=".45" r="1"><stop offset="0" stop-color="#5b9dff"/><stop offset=".45" stop-color="#1a4fae"/><stop offset="1" stop-color="#061433"/></radialGradient>'''
    b=rect(0,0,600,H,'url(#r)')+rect(600,0,600,H,'url(#bl)')
    b+=rays(600,230,900,22,'#000',op=.16)+rays(600,230,900,44,'#ffd76a',off=2,op=.10,taper=.12)
    b+=f'<circle cx="600" cy="230" r="215" fill="#ffcf57" opacity=".55" filter="url(#b30)"/>'
    for r,w in ((262,2),(250,6),(236,1.5)): b+=f'<circle cx="600" cy="238" r="{r}" fill="none" stroke="#f6c544" stroke-width="{w}"/>'
    b+=fig(A.assassin,NIGHT,600,4,5.1,glow=('black',.8))+glow_eyes(600,4,5.1)+g(''.join(A.p(q,'#ffd34d') for q in ()),'')
    b+=fig(A.red_cloche,A.RED,190,128,3.25,glow=('black',.7))+fig(A.blue_bob,A.BLUE,1010,128,3.25,flip=True,glow=('black',.7))
    b+=fig(A.red_fedora,A.RED,385,186,3.5,glow=('black',.85))+fig(A.blue_bowler,A.BLUE,815,186,3.5,flip=True,glow=('black',.85))
    b+=rect(0,330,W,300,'url(#fade)')+rect(0,0,W,H,'url(#vig)','opacity=".7"')
    b+=title(600,528,98,'Codenames',sp=2)+title(600,574,34,'WORLD EXPO','Limelight',sp=17,depth=3)
    save('1-the-lineup',b+GRAIN+frame(),d)

# 2 ---------- the fair, plain and with five ways to show the languages
import os, uharfbuzz as hb
from fontTools.pens.recordingPen import RecordingPen
FONTS=os.environ['COVER_FONTS']
_f={}
def font(k):
    if k not in _f: _f[k]=hb.Font(hb.Face(hb.Blob.from_file_path(f'{FONTS}/{k}.ttf')))
    return _f[k]
def outline(s,k):
    """The word as closed polygons, shaped properly, y down, starting at 0,0. Returns polygons, width, height."""
    f=font(k);buf=hb.Buffer();buf.add_str(s);buf.guess_segment_properties();hb.shape(f,buf);x=0;out=[]
    for i,q in zip(buf.glyph_infos,buf.glyph_positions):
        pen=RecordingPen();f.draw_glyph_with_pen(i.codepoint,pen);cur=[];ox,oy=x+q.x_offset,q.y_offset
        for op,a in pen.value:
            a=[(u+ox,-(v+oy)) for u,v in a] if a else []
            if op=='moveTo': cur=[a[0]]
            elif op in('lineTo','qCurveTo','curveTo'):
                pts=[cur[-1]]+a;n=8
                for t in range(1,n+1):
                    t/=n;w=pts
                    while len(w)>1: w=[(m[0]+(o[0]-m[0])*t,m[1]+(o[1]-m[1])*t) for m,o in zip(w,w[1:])]
                    cur.append(w[0])
            elif op in('closePath','endPath') and cur: out.append(cur+[cur[0]]);cur=[]
        x+=q.x_advance
    xs=[u for c in out for u,_ in c];ys=[v for c in out for _,v in c];x0,y0=min(xs),min(ys)
    return [[(u-x0,v-y0) for u,v in c] for c in out],max(xs)-x0,max(ys)-y0
def path(polys,fn,fill,m=''):
    return '<path d="'+''.join('M'+'L'.join('%.1f %.1f'%fn(u,v) for u,v in c)+'z' for c in polys)+f'" fill="{fill}" {m}/>'
def fit(word,cx,cy,w,h,fill,m=''):
    """A word centred in a box, as big as it will go."""
    P,pw,ph=outline(*word);k=min(w/pw,h/ph)
    return path(P,lambda u,v:(cx+(u-pw/2)*k,cy+(v-ph/2)*k),fill,m)
SPY=dict(en=('SPY','latin'),fr=('ESPION','latin'),es=('ESPÍA','latin'),sw=('JASUSI','latin'),ru=('ШПИОН','latin'),el=('ΚΑΤΑΣΚΟΠΟΣ','greek'),ar=('جاسوس','arabic'),hi=('जासूस','deva'),he=('מרגל','hebrew'),
    th=('สายลับ','thai'),ka=('ჯაშუში','geor'),hy=('ԼՐՏԵՍ','armn'),am=('ሰላይ','ethi'),ta=('உளவாளி','taml'),bn=('গুপ্তচর','beng'),ja=('スパイ','jp'),ko=('스파이','kr'),zh=('間諜','tc'))
def fair(name='2-the-fair',mode='',letters=False):
    letters=letters or mode=='letters'
    random.seed(4)
    R,gy=(158,226) if letters else (128,232); gx=600
    d='''<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#050b22"/><stop offset=".38" stop-color="#12295f"/><stop offset=".62" stop-color="#8c1c34"/><stop offset=".8" stop-color="#f0623a"/><stop offset="1" stop-color="#ffc85a"/></linearGradient>
    <radialGradient id="orb" cx=".33" cy=".28" r=".85"><stop offset="0" stop-color="#fff6d6"/><stop offset=".35" stop-color="#f3c65a"/><stop offset=".75" stop-color="#a0560f"/><stop offset="1" stop-color="#3a1705"/></radialGradient>
    <radialGradient id="orbshade" cx=".33" cy=".28" r=".85"><stop offset="0" stop-color="#fff" stop-opacity=".5"/><stop offset=".35" stop-color="#fff" stop-opacity="0"/><stop offset=".6" stop-color="#1a0802" stop-opacity=".12"/><stop offset="1" stop-color="#1a0802" stop-opacity=".85"/></radialGradient>
    <linearGradient id="beam" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#fff2c0" stop-opacity=".7"/><stop offset="1" stop-color="#fff2c0" stop-opacity="0"/></linearGradient>
    <linearGradient id="spire" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ffe9ad"/><stop offset=".499" stop-color="#eab244"/><stop offset=".5" stop-color="#96540f"/><stop offset="1" stop-color="#5c2c08"/></linearGradient>
    <linearGradient id="band" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#3a0509"/><stop offset=".22" stop-color="#a8141f"/><stop offset=".5" stop-color="#e02c33"/><stop offset=".78" stop-color="#a8141f"/><stop offset="1" stop-color="#3a0509"/></linearGradient>
    <linearGradient id="bandin" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#4a070c"/><stop offset=".5" stop-color="#22040a"/><stop offset="1" stop-color="#4a070c"/></linearGradient>
    <clipPath id="oc"><circle cx="%d" cy="%d" r="%d"/></clipPath>'''%(gx,gy,R)
    b=rect(0,0,W,H,'url(#sky)')
    for _ in range(90): b+=f'<circle cx="{random.uniform(20,1180):.0f}" cy="{random.uniform(20,230):.0f}" r="{random.choice([.8,1.1,1.7])}" fill="#fff" opacity="{random.uniform(.3,.9):.2f}"/>'
    for x,a in ((330,-24),(470,-9),(730,9),(870,24),(210,-38),(990,38)): b+=f'<path d="M{x-7} 470L{x-55} -120H{x+55}L{x+7} 470z" fill="url(#beam)" opacity=".5" transform="rotate({a} {x} 470)"/>'
    b+=f'<circle cx="600" cy="{gy}" r="{R+62}" fill="#ffd36b" opacity=".5" filter="url(#b30)"/>'
    def tower(x,w,h,col,lit,k=3):
        out='';y=490
        for i in range(k):
            ww=w*(1-.27*i);hh=h*(.55 if i==0 else .225);out+=rect(x-ww/2,y-hh,ww,hh+1,col)
            for wx in range(int(ww//13)):
                for wy in range(int(hh//17)):
                    if random.random()<.55: out+=rect(round(x-ww/2+5+wx*13,1),round(y-hh+7+wy*17,1),4,9,lit,'opacity=".85"')
            y-=hh
        return out+f'<path d="M{x} {y-h*.22}L{x+4} {y}H{x-4}z" fill="{col}"/>'
    def ship(x,y,s,f=1,word=None,c=None):
        c1,c2,fin,ink=c or ('#e8c178','#8a4a1c','#a5202c','')
        o=g(f'<path d="M-70 0C-50 -26 40 -26 70 0 40 26 -50 26 -70 0z" fill="{c1}"/><path d="M-70 0C-50 26 40 26 70 0z" fill="{c2}"/><path d="M-60 -4L-84 -20V20L-60 4z" fill="{fin}"/><path d="M-14 22H22L16 32H-8z" fill="#3a1705"/>'+('' if word else '<path d="M-66 0H68" stroke="#5a2c06" stroke-width="1.5"/>'),f'transform="translate({x} {y}) scale({s*f} {s})"')
        return o+(fit(word,x-2*f*s,y,92*s,21*s,ink) if word else '')
    # ring geometry: a circle seen at an angle, leaning 14 degrees. a=0 is nearest to us.
    lean=math.radians(-14)
    def orbit(a,rx,ry,v=0):
        x,y=rx*math.sin(a),ry*math.cos(a)+v
        return gx+x*math.cos(lean)-y*math.sin(lean),gy+4+x*math.sin(lean)+y*math.cos(lean)
    def arc(a0,a1,rx,ry,v=0,n=60): return [orbit(math.radians(a0+(a1-a0)*i/n),rx,ry,v) for i in range(n+1)]
    pl=lambda pts:'M'+'L'.join('%.1f %.1f'%q for q in pts)
    rx=R+50;ry=R*.235; back=front=''
    if mode in('','signs','ships','letters','neon'):
        back=f'<path d="{pl(arc(90,270,rx,ry))}" fill="none" stroke="#c79a4a" stroke-width="3"/>'
        front=f'<path d="{pl(arc(-90,90,rx,ry))}" fill="none" stroke="#5a2c06" stroke-width="7" opacity=".45" transform="translate(0 5)" clip-path="url(#oc)"/><path d="{pl(arc(-90,90,rx,ry))}" fill="none" stroke="#fff0bb" stroke-width="4.500" stroke-linecap="round"/>'
    if mode=='ring':
        rx,ry,h=246,66,60
        strip=lambda a0,a1,e=0:pl(arc(a0,a1,rx,ry,-h/2-e)+arc(a1,a0,rx,ry,h/2+e))+'z'
        back=f'<path d="{strip(90,270,3)}" fill="#f6c544"/><path d="{strip(90,270)}" fill="url(#bandin)"/>'
        front=f'<path d="{strip(-90,90)}" fill="#1a0802" opacity=".5" filter="url(#b4)" transform="translate(0 12)" clip-path="url(#oc)"/><path d="{strip(-90,90,4)}" fill="url(#goldh)"/><path d="{strip(-90,90)}" fill="url(#band)"/>'
        # words sit on the band and turn with it
        seq=['ru','ar','ja','en','hi','ko','ka'];th=34;items=[];gap=30
        for k in seq:
            P,pw,ph=outline(*SPY[k]);q=min(th/ph*(1.18 if k in('ar','hi','he') else 1),1);items.append((P,pw*q,ph*q,q))
        tot=sum(i[1] for i in items)+gap*(len(items)-1);u=-tot/2;per=math.radians(150)/tot
        for n,(P,pw,ph,q) in enumerate(items):
            front+=path(P,lambda a,v,u=u,ph=ph,q=q:orbit((u+a*q)*per,rx,ry,v*q-ph/2),'#fff3cf')
            u+=pw
            if n<len(items)-1:
                m=u+gap/2;front+='<path d="'+pl([orbit(m*per,rx,ry,-8),orbit((m+6)*per,rx,ry),orbit(m*per,rx,ry,8),orbit((m-6)*per,rx,ry)])+'z" fill="#f6c544"/>'
            u+=gap
    if mode=='cards':
        rx,ry=268,96;its=[]
        for deg,k,c in ((0,'en',('#fffdf6','#1c1206')),(37,'hi',('#d3222a','#fff')),(-37,'ar',('#1d57b5','#fff')),(80,'ja',('#1d57b5','#fff')),(-80,'ru',('#d3222a','#fff')),(126,'ka',('#fffdf6','#1c1206')),(-126,'ko',('#e6d5ab','#3a2c12')),(160,'th',('#d3222a','#fff')),(-160,'he',('#1d57b5','#fff'))):
            a=math.radians(deg);x,y=orbit(a,rx,ry);its.append(((math.cos(a)+1)/2,x,y,SPY[k],c))
        back=f'<path d="{pl(arc(90,270,rx,ry))}" fill="none" stroke="#f6c544" stroke-width="2" opacity=".8"/>';front=f'<path d="{pl(arc(-90,90,rx,ry))}" fill="none" stroke="#ffe08a" stroke-width="2.5"/>'
        for z,x,y,w,(c1,ink) in sorted(its):
            k=.62+.52*z
            o=f'<rect x="-58" y="-34" width="116" height="74" rx="9" fill="#120602" opacity=".6" filter="url(#b4)"/><rect x="-58" y="-37" width="116" height="74" rx="9" fill="{c1}"/><rect x="-58" y="-37" width="116" height="74" rx="9" fill="none" stroke="#f6c544" stroke-width="3"/>'+fit(w,0,0,88,32,ink)
            if z<.5: o+=f'<rect x="-58" y="-37" width="116" height="74" rx="9" fill="#2a1030" opacity="{.5-.5*z:.2f}"/>'
            o=g(o,f'transform="translate({x:.1f} {y:.1f}) rotate(-6) scale({k:.2f})"')
            if z<.5: back+=o
            else: front+=o
    globe=f'<path d="M600 6L640 470H560z" fill="url(#spire)"/>'
    if letters:
        tiles=''
        glyphs=[('Ж','latin'),('ش','arabic'),('अ','deva'),('Ω','greek'),('文','tc'),('ღ','geor'),('Q','latin'),('한','kr'),('அ','taml'),('א','hebrew'),('あ','jp'),('ላ','ethi'),('Ñ','latin'),('অ','beng'),('Ֆ','armn'),('ษ','thai'),('Я','latin'),('ض','arabic'),('क','deva'),('Ψ','greek'),('諜','tc'),('ש','hebrew'),('イ','jp'),('É','latin'),('ር','ethi'),('G','latin'),('ス','jp'),('ع','arabic')]
        palette=['#f3c65a','#d3222a','#f7e3b0','#1d57b5','#f3c65a','#f7e3b0','#1d57b5','#f3c65a','#d3222a'];tl=math.radians(14)
        def sph(lon,lat):
            x=math.cos(lat)*math.sin(lon);y=-math.sin(lat);z=math.cos(lat)*math.cos(lon)
            y,z=y*math.cos(tl)+z*math.sin(tl),z*math.cos(tl)-y*math.sin(tl)
            return gx+R*x,gy+R*y,z
        n=0;D=math.radians
        for row,lat in enumerate((78,52,26,0,-26,-52)):
            step={78:60,52:36,26:28,0:26,-26:28,-52:36}[lat]
            for i in range(-4,5):
                lon=(i+(row%2)*.5)*step
                if abs(lon)>100 or sph(D(lon),D(lat))[2]<.1: continue
                cell=[(lon-step/2+t*step/8,lat+13) for t in range(9)]+[(lon+step/2,lat+13-t*26/8) for t in range(9)]+[(lon+step/2-t*step/8,lat-13) for t in range(9)]+[(lon-step/2,lat-13+t*26/8) for t in range(9)]
                pts=[sph(D(max(-90,min(90,q))),D(min(89.9,w))) for q,w in cell]
                c1=palette[(row*4+i*2)%len(palette)];ink='#fff6dc' if c1 in('#d3222a','#1d57b5') else '#3a1a06'
                tiles+='<path d="'+pl([q[:2] for q in pts])+f'z" fill="{c1}" stroke="#4a2205" stroke-width="2.200"/>'
                ch=glyphs[n%len(glyphs)];n+=1
                if lat==78: continue
                P,pw,ph=outline(*ch);wd=step*math.cos(D(lat));q=min(.62*wd/pw,16/ph)
                tiles+=path(P,lambda u,v,lon=lon,lat=lat,pw=pw,ph=ph,q=q:sph(D(lon+(u-pw/2)*q/math.cos(D(lat))),D(lat-(v-ph/2)*q))[:2],ink)
        globe+=f'<circle cx="{gx}" cy="{gy}" r="{R}" fill="url(#orb)"/><g clip-path="url(#oc)">{tiles}</g><circle cx="{gx}" cy="{gy}" r="{R}" fill="url(#orbshade)"/><circle cx="{gx}" cy="{gy}" r="{R}" fill="none" stroke="#fff0bb" stroke-width="3"/>'
    else:
        lines=''.join(f'<ellipse cx="600" cy="232" rx="{r}" ry="128"/>' for r in (28,62,95,118))+''.join(f'<path d="M472 {232+y}Q600 {254+y} 728 {232+y}"/>' for y in (-92,-54,-14,28,68))
        globe+=f'<circle cx="600" cy="232" r="128" fill="url(#orb)"/><g clip-path="url(#oc)" fill="none" stroke="#5a2c06" stroke-width="1.8" opacity=".75">{lines}<path d="M600 104V360"/></g><circle cx="600" cy="232" r="128" fill="none" stroke="#fff0bb" stroke-width="3"/>'
    near=[(75,90,190),(178,76,250),(268,84,210),(362,66,285),(445,76,190)]
    for x,w,h in near: b+=tower(x,w,h,'#43112b','#ffcf6b')+tower(W-x,w,h,'#43112b','#ffcf6b')
    for x,w,h in ((20,100,150),(125,96,170),(232,80,140),(330,92,165),(425,80,125)): b+=tower(x,w,h,'#1a0817','#ffe3a0',3)+tower(W-x,w,h,'#1a0817','#ffe3a0',3)
    if mode!='signs': b+=back+globe+front
    if mode=='signs':
        def sign(x,y,w,h,k,col,vert=False,post=0):
            hot={'r':('#ff5a52','#3a060c'),'b':('#6fb2ff','#06173c'),'g':('#ffd564','#2e1a04')}[col]
            o=rect(x-w/2+8,y+h/2,5,post,'#1a0817')+rect(x+w/2-13,y+h/2,5,post,'#1a0817') if post else ''
            o+=rect(x-w/2-4,y-h/2-4,w+8,h+8,hot[0],'opacity=".6" filter="url(#b12)" rx="8"')+rect(x-w/2,y-h/2,w,h,hot[1],f'rx="6" stroke="{hot[0]}" stroke-width="3"')
            word=SPY[k]
            def lit(fill,m=''):
                if not vert: return fit(word,x,y,w-20,h-18,fill,m)
                n=len(word[0]);st=(h-14)/n
                return ''.join(fit((c,word[1]),x,y-h/2+7+st*(i+.5),w-16,st-7,fill,m) for i,c in enumerate(word[0]))
            return o+lit(hot[0],'filter="url(#b4)"')+lit('#fff7e0')
        # each sign hangs on a building of its own; the front row sits on rooftops
        for x,w,h in ((105,120,330),(232,112,372),(362,104,400),(1095,120,330),(968,112,372),(838,104,400)): b+=tower(x,w,h,'#2c0c22','#ffcf6b')
        b+=back+globe+front
        b+=sign(100,232,138,56,'ru','r')+sign(232,172,142,60,'hi','g')+sign(1100,232,138,60,'ar','b')+sign(968,172,142,56,'fr','g')
        b+=sign(362,232,56,176,'ja','b',True)+sign(838,232,60,150,'zh','r',True)
        b+=sign(446,352,96,46,'ko','r',post=40)+sign(754,352,96,46,'th','b',post=40)
    if mode=='neon':
        d+='<radialGradient id="hr" cx=".55" cy=".3" r=".75"><stop offset="0" stop-color="#7a1420"/><stop offset="1" stop-color="#1d0207"/></radialGradient><radialGradient id="hb" cx=".55" cy=".3" r=".75"><stop offset="0" stop-color="#16408f"/><stop offset="1" stop-color="#030b22"/></radialGradient><radialGradient id="hg" cx=".55" cy=".3" r=".75"><stop offset="0" stop-color="#6b430c"/><stop offset="1" stop-color="#1b0e02"/></radialGradient>'
        def blimp(x,y,s,f,k,col):
            hot={'r':'#ff5a52','b':'#6fb2ff','g':'#ffd564'}[col]
            hull='M100 0C93 -17 52 -30 6 -30C-42 -30 -78 -16 -100 -4V4C-78 16 -42 30 6 30C52 30 93 17 100 0z'
            fins='M-58 -22L-84 -42H-107L-99 -5M-58 22L-84 42H-107L-99 5'
            cab='M-20 30L-14 42Q-13 44 -10 44H24Q28 44 30 41L37 28'
            ribs='M72 -19C79 -7 79 7 72 19M-62 -20C-69 -8 -69 8 -62 20M-99 0H-69M78 0H99'
            tube=lambda q,w:f'<path d="{q}" fill="none" stroke="{hot}" stroke-width="{w}" stroke-linejoin="round" stroke-linecap="round"/><path d="{q}" fill="none" stroke="#fff7e0" stroke-width="{w*.36:.2f}" stroke-linejoin="round" stroke-linecap="round"/>'
            o=f'<path d="{hull}{fins}{cab}" fill="none" stroke="{hot}" stroke-width="7" filter="url(#b12)" opacity=".9"/>'
            o+=f'<path d="{fins}z{cab}z" fill="#12060a"/><path d="{hull}" fill="url(#h{col})"/>'+rect(-8,33.5,7,5.5,'#ffe9a8')+rect(4,33.5,7,5.5,'#ffe9a8')+rect(16,33.5,7,5.5,'#ffe9a8')
            o+=tube(fins,2.4)+tube(cab,2)+g(tube(ribs,1.6),'opacity=".75"')+tube(hull,3.4)
            word=SPY[k];cx=x+3*f*s
            return g(o,f'transform="translate({x} {y}) scale({s*f} {s})"')+fit(word,cx,y,112*s,31*s,hot,'filter="url(#b4)"')+fit(word,cx,y,112*s,31*s,'#fff7e0')
        # far ones first
        for q in ((350,184,.74,1,'ja','b'),(842,258,.72,-1,'ko','r'),(178,214,.76,1,'ru','g'),(988,192,.82,-1,'ka','b'),(228,98,1.24,1,'ar','r'),(968,94,1.24,-1,'hi','g')): b+=blimp(*q)
    if mode=='ships':
        r=('#e2343a','#8e0f18','#f0bd45','#fff6dc');u=('#2f6fd6','#123a80','#f0bd45','#fff6dc');t=('#f2dca4','#b98a45','#a5202c','#2a1605')
        for a in ((262,92,1.62,1,'ar',r),(942,88,1.62,-1,'hi',u),(108,176,1.0,1,'ko',t),(1092,178,1.0,-1,'ka',t),(352,196,1.12,1,'ru',u),(858,196,1.12,-1,'ja',r),(190,254,.78,1,'el',r),(1010,250,.78,-1,'am',u)):
            b+=ship(a[0],a[1],a[2],a[3],SPY[a[4]],a[5])
    elif mode in('','ring','letters'): b+=ship(280,118,.95)+ship(925,84,.66,-1)
    b+=rect(0,400,W,230,'url(#fade)')
    b+=fig(A.red_fedora,A.RED,190,238,3.9,glow=('gold',.8))+fig(A.blue_bob,A.BLUE,1010,238,3.9,flip=True,glow=('gold',.8))
    b+='<ellipse cx="600" cy="520" rx="380" ry="80" fill="#050302" opacity=".75" filter="url(#b30)"/>'+rect(0,460,W,170,'url(#fade)','opacity=".75"')
    b+=title(600,484,86,'Codenames',sp=1)+title(600,536,42,'WORLD EXPO','Limelight',sp=14,depth=3)+deco_rule(600,556,430)
    save(name,b+rect(0,0,W,H,'url(#vig)','opacity=".6"')+GRAIN+frame(),d)
def fairs():
    for n,m,*l in (('2-the-fair',''),('2a-the-ring','ring'),('2b-the-globe','letters'),('2c-the-signs','signs'),('2d-the-airships','ships'),('2e-the-cards','cards'),('2f-neon-gold-globe','neon'),('2g-neon-letter-globe','neon',True)): fair(n,m,*l)

# 3 ---------- two faces
def faces():
    d='''<radialGradient id="r" cx="1" cy=".4" r="1.05"><stop offset="0" stop-color="#ff6a52"/><stop offset=".4" stop-color="#c8161f"/><stop offset="1" stop-color="#4a050b"/></radialGradient>
    <radialGradient id="bl" cx="0" cy=".4" r="1.05"><stop offset="0" stop-color="#6facff"/><stop offset=".4" stop-color="#1b55bb"/><stop offset="1" stop-color="#061638"/></radialGradient>
    <clipPath id="L"><rect x="-10" y="-60" width="70" height="230"/></clipPath><clipPath id="R"><rect x="60" y="-60" width="70" height="230"/></clipPath>'''
    b=rect(0,0,600,H,'url(#r)')+rect(600,0,600,H,'url(#bl)')
    b+=rays(600,265,950,36,'#2a0206',off=2,op=.35,a0=90,a1=270)+rays(600,265,950,36,'#030b22',off=2,op=.4,a0=-90,a1=90)
    for r,w in ((292,2),(278,8),(262,1.5)): b+=f'<circle cx="600" cy="262" r="{r}" fill="none" stroke="#f6c544" stroke-width="{w}"/>'
    s=6.1;t=f'translate(600 -14) scale({s}) translate(-60 0)'
    def half(draw,c,clip,mir): 
        x=draw(c); x=f'<g transform="matrix(-1 0 0 1 120 0)">{x}</g>' if mir else x
        return g(g(x,f'clip-path="url(#{clip})"'),f'transform="{t}"')
    straight=A.red_fedora(A.RED).replace('rotate(-5 60 34)','rotate(0)')
    A_red=lambda c:straight
    b+=g(g(half(A_red,0,'L',False)+half(A.blue_bob,A.BLUE,'R',True),''),'')
    b+='<path d="M600 0V440" stroke="#ffe08a" stroke-width="5"/><path d="M600 0V440" stroke="#ffcf57" stroke-width="16" opacity=".35" filter="url(#b4)"/>'
    b+=rect(0,330,W,300,'url(#fade)')+rect(0,0,W,H,'url(#vig)','opacity=".55"')
    b+=title(600,530,112,'Codenames',sp=3,depth=7)+title(600,576,33,'WORLD EXPO','Limelight',sp=19,depth=3)
    save('3-two-faces',b+GRAIN+frame(),d)

# 4 ---------- the shadow
def shadow():
    d='''<radialGradient id="spot" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#ffedb0"/><stop offset=".6" stop-color="#f4b52f"/><stop offset=".93" stop-color="#c0730d"/><stop offset="1" stop-color="#8a4c08"/></radialGradient>
    <linearGradient id="wall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1b120a"/><stop offset="1" stop-color="#0a0604"/></linearGradient><clipPath id="sp"><circle cx="835" cy="300" r="282"/></clipPath>'''
    cx=835
    b=rect(0,0,W,H,'url(#wall)')+rays(cx,300,1100,40,'#f6c544',op=.05)
    b+=f'<circle cx="{cx}" cy="300" r="300" fill="#ffab1f" opacity=".5" filter="url(#b30)"/><circle cx="{cx}" cy="300" r="282" fill="url(#spot)"/>'
    b+=g(rays(cx,300,300,40,'#b8690a',op=.22),'clip-path="url(#sp)"')
    hood=f'M{cx} 34C{cx-60} 78 {cx-104} 140 {cx-112} 236L{cx-126} 300C{cx-210} 330 {cx-262} 400 {cx-290} 640H{cx+290}C{cx+262} 400 {cx+210} 330 {cx+126} 300L{cx+112} 236C{cx+104} 140 {cx+60} 78 {cx} 34z'
    b+=g(f'<path d="{hood}" fill="#120a04"/>','clip-path="url(#sp)"')
    for k in(-1,1):
        e=f'M{cx+k*13} 200L{cx+k*72} 170L{cx+k*64} 198L{cx+k*34} 212z';b+=f'<path d="{e}" fill="#ff9d0a" filter="url(#b12)"/><path d="{e}" fill="#ffdc6b"/>'
    b+=fig(A.red_fedora,A.RED,cx-118,262,3.05,glow=('gold',.75))+fig(A.blue_bob,A.BLUE,cx+118,262,3.05,flip=True,glow=('gold',.75))
    b+=rect(0,430,W,145,'url(#fade)')+rect(0,574,W,56,'#050302')
    b+=title(100,268,84,'Codenames',sp=0,anchor='start')+title(102,328,46,'WORLD EXPO','Limelight',sp=9.5,anchor='start',depth=3)
    b+=rect(102,352,418,2.5,'#f0bd45')+rect(102,358,418,1,'#f0bd45')
    b+=small(102,398,'TWO TEAMS. ONE WORD.',20,'#ff8a76',4,'start')+small(102,430,'3,000 LANGUAGES.',20,'#8fb9ff',4,'start')
    save('4-the-shadow',b+GRAIN+frame(),d)

# 5 ---------- the hand
def hand():
    d='''<radialGradient id="bg" cx=".5" cy=".62" r=".8"><stop offset="0" stop-color="#ffdc73"/><stop offset=".38" stop-color="#f0ac22"/><stop offset=".8" stop-color="#a85a0a"/><stop offset="1" stop-color="#5a2a06"/></radialGradient>
    <clipPath id="cc"><rect x="-86" y="-125" width="172" height="250" rx="12"/></clipPath>
    <linearGradient id="gloss" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".25"/></linearGradient>'''
    b=rect(0,0,W,H,'url(#bg)')+rays(600,420,1000,40,'#7a3c04',off=2,op=.28)
    cards=[(A.by_bellhop,A.SAND,'#d9c69a','#c7b17c','ESPION',-30,'#4a3b1c'),(A.red_cloche,A.RED,'#d3222a','#ad141c','ESPÍA',-20,'#fff'),(A.red_fedora,A.RED,'#d3222a','#ad141c','SPY',-10,'#fff'),
           (A.blue_bowler,A.BLUE,'#1d57b5','#123f8c','ШПИОН',30,'#fff'),(A.blue_bob,A.BLUE,'#1d57b5','#123f8c','スパイ',20,'#fff'),(A.by_bun,A.SAND,'#d9c69a','#c7b17c','جاسوس',10,'#4a3b1c'),(A.assassin,A.NIGHT,'#14100a','#292010','JASUSI',0,'#f6c544')]
    cards=[cards[0],cards[3],cards[1],cards[4],cards[2],cards[5],cards[6]]
    for draw,c,c1,c2,w,a,tc in cards:
        up=22 if a==0 else 0
        face=rect(-86,-125,172,250,c1)+rays(0,90,330,24,c2)+f'<circle cx="0" cy="22" r="66" fill="{c["disc"]}"/><circle cx="0" cy="22" r="60" fill="none" stroke="{c["ring"]}" stroke-width="2.5"/>'+g(draw(c),'transform="translate(0 -52) scale(1.78) translate(-60 0)"')
        fs=46 if all(ord(x)<0x500 for x in w) else 32
        font="'Yanone Kaffeesatz ExtraLight','Big Shoulders Display','WenQuanYi Zen Hei','DejaVu Sans'" if ord(w[0])<0x250 else "'IPAGothic'" if 'ス' in w else "'DejaVu Sans'"
        if ord(w[0])>0x400 and ord(w[0])<0x500: fs=46;font="'Yanone Kaffeesatz ExtraLight','DejaVu Sans'"
        face+=f'<text x="0" y="-82" font-size="{fs}" font-family="{font}"  text-anchor="middle" fill="{tc}" letter-spacing="1">{w}</text>'
        face=g(face+rect(-86,-125,172,250,'url(#gloss)'),'clip-path="url(#cc)"')
        t=f'translate(600 1212) rotate({a}) translate(0 {-822-up}) scale(.93)'
        b+=g('<rect x="-90" y="-122" width="180" height="256" rx="14" fill="#2a1202" opacity=".6" filter="url(#b12)"/>'+face+'<rect x="-86" y="-125" width="172" height="250" rx="12" fill="none" stroke="url(#gold)" stroke-width="5"/><rect x="-78" y="-117" width="156" height="234" rx="7" fill="none" stroke="#f6c544" stroke-width="1.2" opacity=".8"/>',f'transform="{t}"')
    b+=title(600,150,108,'Codenames',sp=2,fill='#1c1206',depth=0).replace('opacity=".75" filter','opacity=".15" filter')+title(600,206,40,'WORLD EXPO','Limelight',sp=19,depth=0,fill='#8f0f18').replace('opacity=".75" filter','opacity=".1" filter')
    save('5-the-hand',b+rect(0,0,W,H,'url(#vig)','opacity=".45"')+GRAIN+frame(16),d)
for f in (lineup,fairs,faces,shadow,hand): f()
