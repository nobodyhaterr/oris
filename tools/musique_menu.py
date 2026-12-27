# Musique du menu : composition originale, entièrement synthétisée.
import numpy as np, subprocess, sys
SR=44100; BPM=92; B=60/BPM; BAR=4*B; NB=32; N=int(NB*BAR*SR); rng=np.random.default_rng(7)
def mtof(m): return 440*2**((m-69)/12)
def bus(): return np.zeros((2,N))
def add(b,x,t,pan=0.,g=1.):
    i=int(t*SR)%N; n=len(x); l=g*np.cos((pan+1)*np.pi/4); r=g*np.sin((pan+1)*np.pi/4); idx=(i+np.arange(n))%N
    np.add.at(b[0],idx,x*l) if n>N else b.__setitem__((0,idx),b[0,idx]+x*l); b[1,idx]+=x*r
def lp(x,fc,q=.7):   # filtre par FFT, pente douce
    X=np.fft.rfft(x); f=np.fft.rfftfreq(len(x),1/SR); return np.fft.irfft(X/np.sqrt(1+(f/fc)**6),len(x))
def bp(x,f0,f1):
    X=np.fft.rfft(x); f=np.fft.rfftfreq(len(x),1/SR); return np.fft.irfft(X/np.sqrt(1+(f/f1)**6)*np.sqrt((f/f0)**6/(1+(f/f0)**6)),len(x))
def env(n,a,r,hold=1.):
    e=np.ones(n); A=min(int(a*SR),n); R=min(int(r*SR),n); e[:A]=np.sin(np.linspace(0,np.pi/2,A))**2; e[-R:]*=np.cos(np.linspace(0,np.pi/2,R))**2; return e
def saw(f,t,k=28,ph=0): 
    o=np.zeros_like(t)
    for h in range(1,k+1):
        if h*f>12000: break
        o+=np.sin(2*np.pi*h*f*t+ph*h)/h
    return o*.6
def pad(m,d,fc=900):
    n=int(d*SR); t=np.arange(n)/SR; o=np.zeros((2,n))
    for i,(c,p) in enumerate(((-.09,-.8),(.0,0),(.08,.8),(-.05,.5),(.05,-.5))):
        w=1+.0009*np.sin(2*np.pi*(.17+.05*i)*t+i*2); s=saw(mtof(m+c),np.cumsum(w)/SR,24,rng.random()*6); o[0]+=s*np.cos((p+1)*np.pi/4); o[1]+=s*np.sin((p+1)*np.pi/4)
    o=np.stack([lp(o[0],fc),lp(o[1],fc)]); return o*env(n,d*.28,d*.34)*.12
def brass(m,d):
    n=int(d*SR); t=np.arange(n)/SR; s=saw(mtof(m),t+.0004*np.sin(2*np.pi*4.6*t)*np.minimum(1,t),40)+saw(mtof(m+.06),t,40,1.); a=lp(s,420); b=lp(s,1900); k=np.minimum(1,(t/d*1.7))**2; return (a*(1-k)+b*k)*env(n,.35,.8)*.16
def spic(m,v=1.):
    n=int(.34*SR); t=np.arange(n)/SR; s=saw(mtof(m),t,30,rng.random()*6)+saw(mtof(m-.07),t,30,rng.random()*6); return lp(s,1500+1700*v)*np.exp(-t*13)*np.minimum(1,t/.006)*.24*v
def pluck(m,d=3.2,v=1.):   # piano feutré : partiels légèrement inharmoniques, marteau doux
    n=int(d*SR); t=np.arange(n)/SR; f=mtof(m); o=np.zeros(n)
    for h in range(1,11): fh=f*h*np.sqrt(1+.0004*h*h); o+=np.sin(2*np.pi*fh*t+h)*np.exp(-t*(.9+.55*h))*(.95/h**1.55)*(1 if h>1 else 1.1)
    o+=bp(rng.standard_normal(n),200,1400)*np.exp(-t*90)*.12; return o*np.minimum(1,t/.004)*env(n,.002,.4)*.5*v
def bell(m,d=4):
    n=int(d*SR); t=np.arange(n)/SR; f=mtof(m); return sum(np.sin(2*np.pi*f*r*t)*np.exp(-t*k)*a for r,k,a in ((1,1.1,1),(2.01,1.7,.5),(2.99,2.6,.25),(5.4,5,.12)))*np.minimum(1,t/.004)*.16
def boom(v=1.):
    n=int(2.4*SR); t=np.arange(n)/SR; f=34+46*np.exp(-t*20); return (np.sin(2*np.pi*np.cumsum(f)/SR)*np.exp(-t*2.6)+lp(rng.standard_normal(n),240)*np.exp(-t*16)*1.5)*np.minimum(1,t/.002)*.95*v
def tom(m,v=1.):
    n=int(.9*SR); t=np.arange(n)/SR; f=mtof(m)*(1+.55*np.exp(-t*38)); return (np.sin(2*np.pi*np.cumsum(f)/SR)*np.exp(-t*7.5)+bp(rng.standard_normal(n),120,900)*np.exp(-t*34)*.9)*np.minimum(1,t/.0015)*.6*v
def hat(v=1.,d=.05):
    n=int(.2*SR); t=np.arange(n)/SR; return bp(rng.standard_normal(n),6000,13000)*np.exp(-t/d)*.12*v
def clap(v=1.):
    n=int(.5*SR); t=np.arange(n)/SR; return bp(rng.standard_normal(n),700,4200)*(np.exp(-t*15)+.6*np.exp(-np.abs(t-.012)*400))*.2*v
def swell(d):
    n=int(d*SR); t=np.arange(n)/SR; return bp(rng.standard_normal(n),900,7000)*(t/d)**3*.22

dry,wet=bus(),bus()
# ré mineur ; deux cycles de huit mesures, basse puis accords
ROOT=[38,34,41,36, 38,34,31,33]; CH=[[62,65,69],[62,65,70],[60,65,69],[60,64,67],[62,65,69],[62,65,70],[58,62,67],[57,61,64]]
MOT=[(0,69),(1.5,74),(2.,72),(3.,69)]; MOT2=[(0,70),(1.5,74),(2.,77),(3.,76)]; MOT3=[(0,72),(1.5,77),(2.,76),(3.,72)]; MOT4=[(0,67),(1.5,72),(2.,76),(3.,74)]
TH=[MOT,MOT2,MOT3,MOT4,MOT,MOT2,[(0,70),(1.5,74),(2.,79),(3.,77)],[(0,76),(1.5,73),(2.,69),(3.,73)]]
for bar in range(NB):
    t0=bar*BAR; k=bar%8; sec=bar//8; ch=CH[k]; r=ROOT[k]
    for i,m in enumerate(ch):
        p=pad(m-12 if i==0 and sec!=2 else m,BAR*1.35,[620,900,1500,760][sec]); 
        for b,g in ((dry,.55),(wet,.7)): idx=(int((t0-BAR*.12)*SR)+np.arange(p.shape[1]))%N; b[0,idx]+=p[0]*g*[.9,.8,.85,.95][sec]; b[1,idx]+=p[1]*g*[.9,.8,.85,.95][sec]
    n=int(BAR*1.12*SR); t=np.arange(n)/SR; f=mtof(r); sub=(np.sin(2*np.pi*f*t)+.32*np.sin(4*np.pi*f*t)+.1*np.sin(6*np.pi*f*t))*env(n,.05,.3)*.26; add(dry,sub,t0,0,[.75,.85,1,.8][sec])
    # piano : thème de quatre notes
    if sec in (0,1,3) or k%2==0:
        for j,(bt,m) in enumerate(TH[k]):
            v=[.95,.72,.62,.95][sec]; add(dry,pluck(m,3.4,v*(1 if j==0 else .8)),t0+bt*B,-.18+.12*j,.62); add(wet,pluck(m,3.4,v),t0+bt*B,.2,.42); add(wet,pluck(m,2.4,v*.4),t0+bt*B+.75*B,.6 if j%2 else -.6,.4)
        if sec in (0,3): add(dry,pluck(r+12,4,.6),t0,-.3,.5)
    if sec==0 and k%4==3 or sec==3 and k%4==1: add(wet,bell(ch[2]+12),t0+2*B,.5,.7)
    # cordes en ostinato, doubles croches accentuées
    if sec in (1,2) or sec==3 and k<4:
        pat=[0,2,1,2,0,2,1,2,0,2,1,2,0,1,2,1]
        for s in range(16):
            m=ch[pat[s]]+(0 if sec==1 else (12 if s%8 in (3,7) else 0)); acc=1. if s%4==0 else .62 if s%2==0 else .46; acc*=(.55+.45*min(1,(k+1)/4)) if sec==1 else .95 if sec==2 else .6-.14*k
            add(dry,spic(m,acc),t0+s*B/4,-.45+.1*(s%3),.62); add(wet,spic(m-12,acc*.7),t0+s*B/4,.4,.5)
    # percussions
    if sec==1:
        if k%2==0: add(dry,boom(.75),t0,0,.7); add(wet,boom(.6),t0,0,.3)
        for s in range(8): add(dry,hat(.5 if s%2 else .85),t0+s*B/2,.35,.8)
        if k>=4: add(dry,clap(.6),t0+2*B,.05,.8); add(wet,clap(.6),t0+2*B,.05,.8)
        if k==7:
            for s,v in enumerate((.4,.5,.6,.75,.85,1.)): add(dry,tom(43-s%3*2,v),t0+(2.5+s*.25)*B,-.4+.15*s,.75); add(wet,tom(43,v),t0+(2.5+s*.25)*B,.2,.35)
            add(wet,swell(2*B),t0+2*B,0,.9)
    if sec==2:
        for bt,v in ((0,1.),(1.5,.55),(2.5,.75)): add(dry,boom(v),t0+bt*B,0,.74)
        add(wet,boom(.8),t0,0,.4)
        for bt in (1,3): add(dry,clap(1.),t0+bt*B,0,.95); add(wet,clap(1.),t0+bt*B,0,.9)
        for s in range(16): add(dry,hat((.9 if s%4==0 else .6 if s%2==0 else .34)),t0+s*B/4,.3 if s%2 else -.25,.85)
        for bt,m,v in ((.75,45,.6),(1.75,43,.5),(3.25,41,.7),(3.5,45,.6),(3.75,40,.8)): add(dry,tom(m,v),t0+bt*B,.35 if m>42 else -.35,.6); add(wet,tom(m,v),t0+bt*B,0,.25)
        for m in ([ch[0]-12,ch[1]-12,ch[2]-12] if k%2==0 else [ch[2]-12,ch[0]]): x=brass(m,BAR*.98); add(dry,x,t0,(m%3-1)*.4,.62); add(wet,x,t0,0,.6)
        lead=[(0,74,2),(2,77,1.8)] if k%4==0 else [(0,77,1.4),(1.5,76,.4),(2,74,1.8)] if k%4==1 else [(0,72,2),(2,69,1.8)] if k%4==2 else [(0,76,1.9),(2,79 if k==3 else 73,1.8)]
        for bt,m,d in lead: x=brass(m,d*B*1.25); add(dry,x,t0+bt*B,.12,.5); add(wet,x,t0+bt*B,-.1,.75)
        if k==7: add(wet,swell(2*B),t0+2*B,0,.6)
    if sec==3 and k==0: add(dry,boom(1.),t0,0,.8); add(wet,boom(1.),t0,0,.6)
# réverbération circulaire : la boucle reste sans couture
L=int(3.6*SR); t=np.arange(L)/SR; ir=np.zeros((2,N))
for c in range(2): x=rng.standard_normal(L); ir[c,:L]=(lp(x,5200)*np.exp(-t*2.1)*.7+lp(x,1500)*np.exp(-t*1.25)*.6)*np.minimum(1,t/.018)
ir/=np.sqrt((ir**2).sum(1,keepdims=True))
rev=np.stack([np.fft.irfft(np.fft.rfft(wet[c])*np.fft.rfft(ir[c]),N) for c in range(2)])
m=dry+rev*.62
F=np.fft.rfftfreq(N,1/SR); H=np.sqrt((F/28)**4/(1+(F/28)**4))*(1+.16*np.clip((F-3500)/5000,0,1)); m=np.stack([np.fft.irfft(np.fft.rfft(x)*H,N) for x in m])
# compression douce et limite
e=np.sqrt(np.maximum(1e-9,np.convolve((m**2).mean(0),np.ones(4096)/4096,'same'))); m/=np.percentile(np.abs(m),99.9); e/=np.max(e); m*=np.minimum(1,(.6/np.maximum(e,1e-6))**.35)
lev=np.interp(np.arange(N)/SR/BAR,[0,7,8,15,16,23.8,24.2,28,32],[.62,.66,.74,.86,1.,1.,.74,.62,.55]); m*=lev; m=np.tanh(m*1.15)*.62
q=np.ones(N); a=int(.5*SR); z=int(1.6*SR); q[:a]=np.sin(np.linspace(0,np.pi/2,a))**2; q[-z:]=np.cos(np.linspace(0,np.pi/2,z))**2; m*=q
raw=(np.clip(m,-1,1).T*32767).astype('<i2').tobytes()
subprocess.run(['ffmpeg','-y','-loglevel','error','-f','s16le','-ar',str(SR),'-ac','2','-i','-','-codec:a','libmp3lame','-b:a','160k','-metadata','title=ORIS, thème du menu',sys.argv[1]],input=raw,check=True)
for i in range(0,NB,4): s=m[:,int(i*BAR*SR):int((i+4)*BAR*SR)]; print(i,'rms %.3f'%np.sqrt((s**2).mean()),'peak %.2f'%np.abs(s).max())
