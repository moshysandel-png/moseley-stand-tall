import numpy as np,json
from PIL import Image,ImageDraw,ImageFont
# Fonts: download Anton-Regular.ttf and Inter variable font (Google Fonts, OFL) into ./fonts first
RED=(217,30,42); BLACK=(14,14,16); WHITE=(255,255,255); CYAN=(34,195,230)
HEX={'Moseley Red':'#D91E2A','Power Black':'#0E0E10','Clean White':'#FFFFFF','Energy Cyan':'#22C3E6'}
polys=[np.array(p,float) for p in json.loads('[[[600, 206], [511, 286], [484, 320], [495, 498], [511, 518], [623, 513], [636, 499], [613, 216]], [[597, 16], [579, 17], [332, 267], [316, 262], [143, 83], [126, 85], [8, 546], [11, 556], [29, 561], [148, 481], [191, 310], [210, 321], [307, 432], [332, 432], [604, 148], [609, 118]]]')]
allp=np.vstack(polys); mn=allp.min(0); polys=[p-mn for p in polys]; W0,H0=allp.max(0)-mn
def sym(h,color,SS=4):
    sc=h/H0; w=int(W0*sc)+2
    im=Image.new('RGBA',(w*SS,(h+2)*SS),(0,0,0,0)); d=ImageDraw.Draw(im)
    for p in polys: d.polygon([(x*sc*SS,y*sc*SS) for x,y in p],fill=color+(255,))
    return im.resize((w,h+2),Image.LANCZOS)
F=lambda s:ImageFont.truetype('fonts/Anton-Regular.ttf',s)
def inter(s,wt=600):
    f=ImageFont.truetype('fonts/Inter-Variable.ttf',s)
    try: f.set_variation_by_axes([14,wt])
    except Exception: pass
    return f
import os; os.makedirs('moseley-brand',exist_ok=True)
sym(800,BLACK).save('moseley-brand/moseley-symbol-black.png')
sym(800,RED).save('moseley-brand/moseley-symbol-red.png')
sym(800,WHITE).save('moseley-brand/moseley-symbol-white.png')
def lockup(bg,mcol,tcol,name):
    H=400; m=sym(220,mcol); f=F(200); txt='MOSELEY'
    tb=f.getbbox(txt); tw=tb[2]-tb[0]
    W=80+m.width+50+tw+80
    im=Image.new('RGBA',(W,H),bg+(255,) if bg else (0,0,0,0)); im.alpha_composite(m,(80,(H-m.height)//2))
    d=ImageDraw.Draw(im); d.text((80+m.width+50-tb[0],(H-(tb[3]-tb[1]))//2-tb[1]),txt,font=f,fill=tcol)
    im.save('moseley-brand/'+name); return im
L1=lockup(WHITE,RED,BLACK,'moseley-logo-horizontal.png')
L2=lockup(BLACK,RED,WHITE,'moseley-logo-horizontal-dark.png')
lockup(None,RED,BLACK,'moseley-logo-horizontal-transparent.png')
# palette
cols=list(zip(HEX.keys(),[RED,BLACK,WHITE,CYAN],HEX.values()))
P=Image.new('RGB',(1600,700),(246,246,246)); d=ImageDraw.Draw(P)
d.text((80,60),'MOSELEY COLOR PALETTE',font=F(64),fill=BLACK)
for i,(n,c,h) in enumerate(cols):
    x=80+i*370; d.rounded_rectangle((x,190,x+330,520),24,fill=c,outline=(200,200,200),width=2)
    d.text((x,545),n,font=inter(34,700),fill=BLACK); d.text((x,595),h+'   RGB '+','.join(map(str,c)),font=inter(26,500),fill=(80,80,80))
P.save('moseley-brand/moseley-color-palette.png')
# guide
G=Image.new('RGB',(2000,2400),WHITE); d=ImageDraw.Draw(G)
d.rectangle((0,0,2000,260),fill=BLACK); s=sym(150,RED); G.paste(s,(100,55),s)
d.text((100+s.width+40,60),'MOSELEY BRAND GUIDE',font=F(110),fill=WHITE)
def h2(y,t): d.text((100,y),t,font=F(56),fill=RED)
def p(y,t): d.text((100,y),t,font=inter(32,500),fill=(60,60,60))
h2(320,'1. THE SYMBOL'); p(395,'The M stands for Moseley: a rising stroke for standing tall. Use it alone when space is small.')
for i,(c,bgc) in enumerate([(BLACK,WHITE),(RED,WHITE),(WHITE,BLACK),(BLACK,RED)]):
    x=100+i*455; d.rounded_rectangle((x,460,x+420,800),20,fill=bgc,outline=(210,210,210),width=2)
    m=sym(220,c); G.paste(m,(x+(420-m.width)//2,520),m)
h2(860,'2. THE LOGO'); p(935,'Symbol to the left of the MOSELEY wordmark (Anton). Keep clear space equal to the height of the M.')
for i,L in enumerate([L1,L2]):
    l=L.resize((int(L.width*860/L.width),int(L.height*860/L.width))); G.paste(l,(100+i*940,1000),l)
h2(1460,'3. THE APP ICON'); p(1535,'Red M with a white accent on Power Black. Square 1024 x 1024; the phone rounds the corners.')
ic=Image.open('moseley-brand/moseley-app-icon.png').resize((380,380)); mk=Image.new('L',(380,380),0); ImageDraw.Draw(mk).rounded_rectangle((0,0,380,380),85,fill=255); G.paste(ic,(100,1600),mk)
for j,sz in enumerate([180,120,60]):
    G.paste(ic.resize((sz,sz)),(560+j*230,1600+(380-sz)//2))
h2(2040,'4. COLORS')
for i,(n,c,h) in enumerate(cols):
    x=100+i*455; d.rounded_rectangle((x,2120,x+120,2240),16,fill=c,outline=(200,200,200),width=2)
    d.text((x+140,2135),n,font=inter(32,700),fill=BLACK); d.text((x+140,2185),h,font=inter(30,500),fill=(80,80,80))
p(2290,'Red leads, black grounds, white gives room to breathe, cyan is for small highlights only.')
G.save('moseley-brand/moseley-brand-guide.png')
