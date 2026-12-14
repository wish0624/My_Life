"""The 8.60 × 6.60 m lake apartment. Blender factory entry point."""
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from kit import *
import belongings as props
from export import build

W,D,H=8.6,6.6,2.8
# Each wall uses a local basis with positive Z facing into the apartment.
def outer(name,length,windows,entry=None):
    spans=sorted(windows+([entry] if entry else []))
    start=0
    with at(name=name):
        for left,right,bottom,top in spans+[(length,length,0,0)]:
            if left>start:
                x=(left+start)/2
                box(plaster,x,H/2,-.10,left-start,H,.20)
                box('0d4c7b5',x,.05,.008,left-start,.1,.016)
                box(chalk,x,H-.044,.012,left-start,.088,.024)
            if left==right: break
            start=right
            x=(left+right)/2
            w=right-left
            if bottom:
                box(plaster,x,bottom/2,-.1,w,bottom,.20)
                box('0d4c7b5',x,.05,.008,w,.10,.016)
            box(plaster,x,(H+top)/2,-.1,w,H-top,.20)
            box(chalk,x,H-.044,.012,w,.088,.024)
            if (left,right,bottom,top)==entry:
                box(walnut,x,top/2,-.065,w,top,.08,.012)
                for k in (-1,1):box(smoke,x+k*w/2,top/2,0,.067,top,.075,.004)
                box(smoke,x,top,0,w+.07,.07,.075,.005)
                box(black,x+.34,1,-.015,.042,.45,.03,.006)
                box(gold,x+.34,1,.03,.021,.32,.033,.006)
                continue
            # Recessed glazing, mullions, brass latches, thick ash sill.
            divisions=3 if w>2.55 else 2
            for i in range(divisions+1):
                px=left+i*w/divisions
                box(walnut,px,(bottom+top)/2,-.09,.053,top-bottom,.075,.004)
                box(black,px,(bottom+top)/2,-.045,.032,top-bottom,.014)
                if 0<i<divisions: box(gold,px,1.18,-.028,.012,.16,.03,.005)
            for h in [bottom,top]:
                box(walnut,x,h,-.09,w+.05,.06,.08,.004)
            box(ash,x,bottom,.006,w+.13,.048,.25,.008)
            if w>1.9:
                box(chalk,x,H-.09,.115,w+.85,.1,.18,.01)
                for s in [-1,1]:
                    xx=x+(w/2-.015)*s
                    curtain(xx,.55,.108,9,linen)
                    curtain(xx-.215*s,.46,.063,8,drape)
        # A quiet plaster cap hides joints at adjoining sections.
        box(chalk,length/2,H+.005,-.10,length,.01,.20)
    with at(name='Glass'+name):
        for a,b,c,d in windows:
            box('5e5eeed',(a+b)/2,(c+d)/2,-.131,b-a,d-c,.003)

def curtain(x,w,z,folds,m):
    def point(u,v):
        t=(u-.5)*w
        a=u*folds*tau+.44*cos(u*13+v*1.2)
        off=sin(a)*.04+.006*sin(a*2+2)+.017*cos(4*u-v*5)
        return (x+t*(1+.29*(1-v)**3),.024+2.68*v+.022*cos(a)*(1-v)**9,z+off+.065*(1-v)**3)
    grid(m,folds*7,13,point)

def frame(x,z,y,w,h):
    box(smoke,x,y,z,w,h,.045,.007)
    box(art,x,y,z+.026,w-.046,h-.046,.013)

def doorway(z):
    for edge in [-.5,.5]:
        box(oak,4.88,1.13,z+edge,.225,2.26,.06,.006)
    box(oak,4.88,2.26,z,.225,.062,1.06,.006)
    box(bronze,4.88,.004,z,.20,.008,1.02)

def shell():
    with at(name='Foundation'):
        box('0ede5d7',4.3,-.122,3.3,9.02,.23,7.02,.018)
        box('17e6049',4.3,-.256,3.3,8.85,.052,6.85,.012)
    with at(name='Floor'):
        box(parquet,4.3,-.025,3.3,W,.05,D)
    with at(name='Ceiling'):
        box(chalk,4.3,H+.065,3.3,W,.13,D)
        for x,z in [(1,1.3),(3.8,1.3),(3.83,3.57),(3.83,5.97),(5.98,1.64),(7.53,1.64),(6.22,5.89),(7.9,5.89)]:
            cyl(black,x,H-.01,z,.055,.025)
            cyl(bulb,x,H-.024,z,.034,.006)
            lamp(x,H-.06,z,.32,.12)
    with at(-.2,0,0): outer('North',9.,[(.92,3.68,.38,2.55),(5.61,7.82,.78,2.55)])
    with at(0,0,D,pi/2): outer('West',D,[(.52,3.89,.23,2.58)],(4.77,5.83,0,2.28))
    with at(W,0,0,-pi/2): outer('East',D,[(3.82,6.17,.48,2.53)])
    with at(W+.2,0,D,pi): outer('South',9.,[(1.03,2.92,.76,2.52),(5.55,7.67,.48,2.55)])
    for start,end in [(0,1.85),(2.85,3.32),(4.32,D)]:
        center=(start+end)/2
        with at(name='PartitionBase'):
            box(plaster,4.88,.53,center,.16,1.06,end-start)
            for sign in [-1,1]:
                box('0d4c7b5',4.88+.087*sign,.046,center,.014,.092,end-start)
        with at(name='Partition'):
            box(plaster,4.88,(H+1.06)/2,center,.16,H-1.06,end-start)
    with at(name='Partition'):
        for z in (2.35,3.82):
            box(plaster,4.88,(H+2.26)/2,z,.16,H-2.26,1.)
            doorway(z)
        frame_x=4.8
        with at(frame_x,0,1.02,-pi/2): frame(0,.032,1.56,1.08,1.37)
    with at(name='DividerBase'):
        box(plaster,6.78,.57,3.06,3.64,1.14,.16)
    with at(name='Divider'):
        box(plaster,6.78,(H+1.14)/2,3.06,3.64,H-1.14,.16)
    # An oak return separates the dining nook from the living room.
    with at(name='Partition'):
        for i in range(15):
            box(walnut,4.76,1.38,.05+i*.044,.05,2.76,.027,.003)
        box(gold,4.726,1.38,.69,.01,2.76,.015)
        box(bulb,4.734,1.38,.70,.012,2.74,.012)

shell()

def pottery(m,x,y,z,r,h,neck=.46):
    shape=[(.50,0),(.65,.02),(.88,.12),(1,.35),(.95,.55),(.82,.66),(neck,.86),(neck,.97),(neck*1.05,1),(neck*.82,1),(neck*.8,.84)]
    lathe(m,x,y,z,[(u*r,v*h) for u,v in shape],28)
    cyl(smoke,x,y+h*.82,z,neck*.8*r,.01)

def plant(x,y,z,h,r,style=0):
    # Hand-trained indoor olive/ficus. Branches taper from trunk to the leaf vein.
    import kit
    geometry=kit.parts[kit.active]
    start=len(geometry)
    m=['5a19079','5d6c8b0','54b473a'][style]
    lathe(m,x,y,z,[(r*.75,0),(r*.82,.012),(r,r*1.61),(r,r*1.67),(r*.90,r*1.67),(r*.90,r*1.50)],28)
    cyl('0433021',x,y+r*1.49,z,.9*r,.018)
    with at(x,y+r*1.5,z):
        height=h-r*1.5
        if style==2:
            stems=12
        else:
            rod(smoke,(0,0,0),(0,height*.28,0),[r*.08,r*.045])
            stems=16
        for i in range(stems):
            a=2.4*i+.12
            top=height*(1-.53*i/stems)
            extent=height*(.19+.23*i/stems)*rand(.72,1.27)
            with at(a=a):
                root=0 if style==2 else height*.27
                pts=[(extent*t**1.35,root+(top-root)*t,extent*sin(5*t)*.17) for t in [0,.23,.51,.78,1]]
                tube('1625032',pts,[r*.049,r*.04,r*.032,r*.02,.002],5)
                for j in range(13 if style!=2 else 2):
                    t=1-j*.039
                    with at(extent*t**1.35,root+(top-root)*t,extent*sin(5*t)*.17,rand(-.55,.55)+(-1)**j*1.22):
                        size=h*rand(.067,.148) if style!=2 else h*.34
                        m=random.choice(['957693a','97b803e','948622d','97d8946','9839358','9435724'])
                        lift=rand(.05,.8)
                        d=rand(-.25,.22)
                        def leaf(u,v):
                            w=(v-.5)*sin(u*pi)*(.64 if style==2 else .41)
                            return (size*u,size*(u*lift-.5*u*u+abs(w)*.37+w*d),size*w)
                        grid(m,5,2,leaf,True)

    # Let the branches bend back from the edges of the room without clipping a wall.
    for _,points,*_ in geometry[start:]:
        for axis,limit in [(0,W),(2,D)]:
            coord=points[:,axis]
            left=coord<.24
            right=coord>limit-.24
            coord[left]=.24+.20*np.tanh((coord[left]-.24)/.20)
            coord[right]=limit-.24+.20*np.tanh((coord[right]-limit+.24)/.20)

def sprig(x,y,z,s=1):
    pottery('5b99970',x,y,z,.093*s,.23*s,.28)
    with at(x,y+.22*s,z):
        for i in range(8):
            with at(a=i*2.4):
                e=s*rand(.05,.22);h=s*rand(.175,.389)
                tube(smoke,[(0,0,0),(.36*e,.6*h,0),(e,h,0)],.002*s,5)
                for j in range(7):
                    t=.423+j*.095
                    with at(e*t**1.7,h*t,0,(-1)**j*1.2,slope=.64):
                        grid(random.choice(['96b843e','987904f','95d6837']),4,2,
                             lambda u,v:(.106*s*u,s*(.08*u*(1-u)+abs(.5-v)*.012),s*.056*(v-.5)*sin(pi*u)),True)

def bedside(x,y,z,s):
    cyl(bronze,x,y+.01,z,.13*s,.02)
    cyl(gold,x,y+.17*s,z,.012,.32*s)
    lathe(bulb,x,y,z,[(.18*s,.205*s),(.182*s,.22*s),(.16*s,.34*s),(.085*s,.382*s),(.001,.385*s)],30)
    lamp(x,y+.188*s,z,.235*s,.069*s)

def pile(x,y,z,w,a=0,count=3):
    with at(x,y,z,a):
        for i in range(count):
            h=w*.11
            with at(0,i*h,0,rand(-.15,.15)):
                box(random.choice([black,ash,'06d7660','0834630',oat]),0,h*.5,0,w,h,w*.71,.003,1)
                box(paper,0,h*.5,.002,w*.985,h*.74,w*.72)

def tray(x,y,z,r):
    lathe(walnut,x,y,z,[(r*.64,0),(r*.98,.02),(r,.045),(.96*r,.05),(.87*r,.024),(.02*r,.022)],32)
    for i in range(4):
        sphere(['0c48a38','0bd7840','0c3ac4b','0d1934c'][i],x+cos(i*1.99)*r*.46,y+.057+(i==3)*.059,z+sin(i*1.99)*r*.46,.045,12)

def chair(x,z,a):
    with at(x,0,z,a):
        for s in [-1,1]:
            for t in [-1,1]:
                rod(walnut,(s*.216,.002,t*.223),(s*.165,.462,t*.164),[.012,.026])
            rod(walnut,(s*.165,.405,-.17),(s*.211,.766,-.203),.017)
            rod(walnut,(s*.177,.386,-.17),(s*.177,.386,.17),.016)
        disc(walnut,0,.42,0,.242,.058,.97,28)
        soft(oat,0,.468,.012,.46,.089,.42,.58,20)
        def arc(t,h):
            return (.263*sin(t),h+.025*cos(t),-.22*cos(t))
        path=[arc(-1.38+2.76*i/16,.738) for i in range(17)]
        tube(walnut,path,.026,10)
        grid(walnut,20,3,lambda u,v:arc((u-.5)*2.44,.665+v*.073))
        for j in range(-4,5):
            rod(walnut,(j*.039,.45,-.16),arc(j*.205,.68),.009,6)

def dining():
    with at(name='Dining'):
        for x in [1.58,2.62]:
            for z,s in [(.77,0),(2.06,pi)]:
                chair(x,z,s+rand(-.08,.08))
        with at(2.1,0,1.42):
            disc(walnut,0,.738,0,1.04,.078,.49,56)
            disc(oak,0,.774,0,1.03,.014,.49,56)
            for sign in [-1,1]:
                cyl(smoke,sign*.49,.354,0,.21,.70,28,.148,.9)
                disc(bronze,sign*.49,.03,0,.205,.035)
            sprig(-.32,.79,0,1.12); tray(.34,.79,.02,.19)
            for a in [0,pi]:
                for x in [-.53,.53]:
                    with at(x,.79,0,a):
                        disc(porcelain,0,.013,.285,.125,.02,1,28)
                        rod(gold,(.153,.015,.21),(.153,.015,.352),.006)
                        cyl('5c0b7a2',-.19,.048,.192,.041,.094)
            # Pleated oval rice-paper pendant
            cyl(black,0,2.36,0,.005,.88)
            cyl(bronze,0,2.77,0,.076,.048)
            lathe(bulb,0,1.83,0,[(.405*sqrt(1-(v*.966)**2),v*.223) for v in np.linspace(-1,1,25)],40,.76)
            for j in range(-5,6):
                t=j/6; r=.406*sqrt(1-(t*.966)**2)
                lathe('5d8be99',0,1.83+.223*t,0,[(r,-.0025),(r,.0025)],40,.76)
            lamp(0,1.56,0,1.05,.23)
        plant(.49,0,.41,1.65,.19,1)
        # Entry console and vertical wall decoration
        box(walnut,4.56,.76,1.04,.34,.058,1.33,.017)
        for z in (.55,1.49):
            box(smoke,4.56,.36,z,.28,.72,.042,.008)
        sprig(4.51,.79,.81)
        pile(4.55,.79,1.37,.27,pi/2,2)

def pillow(m,x,y,z,w,h,a,tilt):
    with at(x,y,z,a,tilt=tilt,slope=rand(-.13,.13)):
        soft(m,0,0,0,w,h,.235,.47,40,.009)
        def pip(t):
            return (w*.503*signed(cos(t),.49),h*.503*signed(sin(t),.49),.006*cos(7*t))
        tube(m,[pip(t*tau/52) for t in range(53)],.0054,6)

def couch():
    with at(1.02,0,4.74,pi/2):
        box(walnut,0,.122,0,2.68,.14,.944,.049)
        for s in [-1,1]:
            for t in [-1,1]: cyl(black,s*1.22,.04,t*.35,.036,.08,10)
            soft(cream,1.31*s,.434,.02,.305,.606,1.11,.34,36)
        soft(linen,0,.248,0,2.88,.27,1.10,.28,40)
        soft(linen,0,.53,-.405,2.64,.716,.311,.29,36)
        for i in range(-1,2):
            soft(cream,i*.78,.387,.106,.79,.23,.92,.29,36,.003)
            with at(i*.782,.698,-.198,0,tilt=-.18):
                soft(cream,0,0,0,.815,.604,.303,.39,36,.006)
        pillow(moss,-.921,.697,.061,.51,.545,.24,-.34)
        pillow('2c18d5d',.836,.66,.079,.514,.474,-.21,-.26)
        pillow(linen,-.52,.61,.166,.455,.37,-.22,-.24)
        # A ribbed wool throw draped over the front edge.
        def throw(u,v):
            return (.16+.55*u+.064*sin(4*v),.534-.42*max(0,v-.54)/.46+.014*sin(24*u+v*2)+.008*sin(8*u-2*v),
                    .13+1.04*min(v,.52)+.025*sin(5*v)*u+.021*sin(16*u))
        grid('29b8568',42,34,throw,True)
        for u in (.037,.062,.945,.969):
            tube(oat,[(x,y+.002,z+.002) for x,y,z in (throw(u,t/36) for t in range(37))],.002,5)
        for i in range(29):
            x,y,z=throw(i/28,1)
            rod(oat,(x,y,z),(x+.006,y-.065,z),.004,5)

def mug(x,y,z,r,h,a):
    with at(x,y,z,a):
        lathe(porcelain,0,0,0,[(r*.83,0),(r,.012),(r,h-.004),(r*.98,h),(r*.91,h),(r*.91,.012)],28)
        cyl('5412817',0,h-.010,0,r*.91,.005)
        tube(porcelain,[(r*(.93+.62*sin(t*pi/12)),h*(.53+.298*cos(t*pi/12)),0) for t in range(13)],r*.088,7)

def living():
    with at(name='Lounge'):
        box(rug,2.20,.013,4.7,2.93,.026,3.30,.012)
        couch()
        with at(2.46,0,4.7):
            disc('35d4330',0,.20,0,.398,.34,1.09)
            disc(stone,0,.396,0,.58,.076,1.18)
            pile(.10,.437,.263,.308,.2,2);sprig(-.16,.437,-.165,.9)
            mug(.235,.435,-.13,.051,.09,-.63)
            with at(-.02,0,.81):
                cyl(black,0,.138,0,.179,.256,32,.197)
                disc(walnut,0,.282,0,.31,.049)
                pottery(porcelain,.06,.31,.01,.062,.118)
        with at(1.03,0,2.83):
            disc(black,0,.032,0,.18,.05)
            cyl(bronze,0,.80,0,.016,1.55)
            lathe(bulb,0,1.44,0,[(.262,0),(.265,.01),(.176,.32),(.174,.33)],30)
            lamp(0,1.402,0,.88,.148)
        plant(3.96,0,6.133,1.825,.205)
    # Television is mounted on the tall partition and disappears with that wall.
    with at(4.8,0,5.46,-pi/2,'Partition'):
        box(walnut,0,1.84,.026,2.24,1.74,.052)
        box(black,0,1.495,.079,1.525,.89,.06,.018,3)
        box(screen,0,1.5,.111,1.50,.854,.007)
        box(gold,0,1.056,.115,.067,.006,.009)
        box(bulb,0,1.04,.051,1.48,.013,.016)
        lamp(0,.98,.15,.071,.14)

dining()
living()

def bedroom():
    with at(7.14,0,3.14,name='Bed'):
        box('8beaa8f',0,.011,1.63,2.44,.022,2.08,.01)
        box(walnut,0,.172,1.20,1.77,.251,2.16,.036,3)
        soft(cream,0,.362,1.18,1.755,.238,2.10,.18,44)
        box(walnut,0,.56,.066,2.68,1.12,.132,.026)
        for i in [-1,1]:
            soft('294876c',i*.441,.746,.166,.892,.802,.146,.20,32)
            box(smoke,i*1.118,.287,.314,.429,.526,.45,.019)
            box(walnut,i*1.118,.381,.547,.412,.203,.026,.005)
            box(oak,i*1.118,.538,.315,.447,.047,.505,.01)
            box(gold,i*1.118,.409,.562,.12,.017,.024,.006)
            if i==-1: bedside(-1.118,.56,.33,.92)
            else: pile(1.112,.56,.38,.22,.26,2)
            pillow(cream,i*.397,.75,.44,.78,.497,0,-.27)
            pillow(linen,i*.347,.63,.65,.656,.36,.03,-.45)
        pillow('2868058',.16,.659,.783,.52,.286,-.05,-.23)
        soft(cream,0,.477,1.488,1.795,.207,1.701,.18,52,.005)
        def cloth(u,v,top=0):
            x=(u-.5)*2
            a=.729+1.46*v
            folds=.024*sin(9*x+v*3)+.018*sin(13*v+3*x)+.009*sin(27*x+4*v)+.009*sin(43*x+v*16)
            drop=max(0,abs(x)-.80)*1.865
            return (.964*max(-1,min(1,x/.83))+folds*.73,.634-drop+folds*.79+top,a+.038*cos(x*5+v)+max(0,v-.92)*.5)
        grid('2ebe5d7',58,32,cloth,True)
        soft(cream,0,.652,.895,1.962,.133,.29,.31,44,.009)
        tube('2cec2aa',[(.94*cos(a*pi/80),.684+.014*cos(6*a/80),1.017+.014*cos(17*a/80)) for a in range(81)],.004,6)
        def throw(u,v):
            x,y,z=cloth(u,.49+.452*v,.066)
            return (x*1.04,y+.024*sin(v*19+u*6)*cos(u*9)+.004*cos(187*u)+.009*sin(v*28+u*12)*sin(u*51),z+.06*u)
        grid('26b735e',91,36,throw,True)
        for v in (.824,.842,.93):
            tube('2b9b391',[(x,y+.003,z) for x,y,z in (throw(i/96,v) for i in range(97))],.003,5)
        for i in range(152):
            x,y,z=throw(i/151,1)
            rod('2979979',(x,y,z),(x+.017,y-.025,z+.051),.004,5)
        with at(name='Divider'):
            box('1ad7953',0,1.212,.015,2.66,.18,.03)
            box(bulb,0,1.13,.025,2.6,.013,.021)
            frame(.006,.045,1.907,1.17,.885)
            for sx in (-1,1):
                for i in range(8):
                    box(walnut,sx*(.939+i*.064),1.953,.039,.04,1.65,.055,.003,1)
            lamp(0,1.26,.16,.17,.28)
            cyl(bronze,1.112,2.064,.339,.006,1.445)
            cyl(gold,1.112,1.392,.339,.038,.16)
            sphere(bulb,1.112,1.211,.339,.13,24)
            lamp(1.112,1.034,.352,.19,.105)
    with at(4.968,0,5.49,pi/2,'Closet'):
        # Four independently hinged doors, two sections of hanging space.
        box(walnut,0,1.27,.023,1.96,2.54,.045)
        box(smoke,0,.067,.268,1.966,.134,.536)
        box(oak,0,2.507,.289,1.99,.064,.577,.008)
        for x in [-.966,0,.966]:
            box(oak,x,1.313,.289,.037,2.405,.567,.006)
        with at(-.473,.489,.312):
            rack('closet',1,.847,.375,.149,[])
        for sx in [-1,1]:
            box(oak,sx*.48,2.035,.294,.933,.035,.514)
            box(oak,sx*.48,.469,.294,.933,.035,.514)
            for py in [.294,2.212]:
                soft(linen,sx*.48,py,.303,.716,.26,.407,.23,20)
                box(smoke,sx*.48,py,.51,.128,.038,.012,.006)
            rod(gold,(sx*.041,1.937,.281),(sx*.9,1.937,.281),.017)
            box(bulb,sx*.48,2.004,.46,.88,.011,.014)
            for j in range(6):
                x=sx*(.17+j*.126)
                m=random.choice([linen,cream,'24c514e',moss,'2977050'])
                tube(gold,[(x,1.92,.24),(x,1.952,.262),(x,1.964,.31),(x,1.853,.3)],.006,5)
                h=rand(.784,1.18)
                tube(walnut,[(x,1.731,.053),(x,1.834,.29),(x,1.731,.521)],.01,7)
                soft(m,x,1.766,.285,.099,.118,.399,.7,14,.005)
                # Profile over a hanger: sloped shoulders, loose sleeves and pleated hem.
                def garment(u,v):
                    a=tau*u
                    width=.189+.018*cos(v*5)-max(0,v-.88)*.65
                    bulge=.009*sin(9*a+3*v)+.008*sin(16*a-2*v)
                    return (x+(.049+bulge)*cos(a),1.812-(1-v)*h-.059*abs(sin(a))+.008*sin(12*a),
                            .286+(width+bulge)*sin(a))
                grid(m,18,6,garment,True)
                with at(x,1.49,.5,0,tilt=-.064):
                    soft(m,0,-.02,0,.089,.623,.116,.38,12,.004)
                    box(m,0,-.318,0,.083,.039,.104,.007,1)
                    sphere('5ccb796',.043,-.318,.041,.007,8)
            for leaf in [-1,1]:
                x=.48*sx+.24*leaf
                name='Wardrobe'+str(round((x+.72)/.48))
                with at(x,0,0,name=name):
                    box(oak,0,1.294,.586,.469,2.415,.034,.006)
                    box(slat,0,2.288,.607,.455,.402,.013)
                    box(gold,-leaf*.183,1.10,.628,.018,.56,.026,.004,1)
                    for h in (.884,1.33):box(bronze,-leaf*.183,h,.61,.018,.025,.04)

def books(x,y,z,w,h,count):
    palette=['0ede1c9','0d1b995','0556460','063483b','0a25134','0be9870','02a2a26','09b947b','0efeaea']
    for i in range(count):
        t=w/count; hh=rand(.68,1)*h; mm=random.choice(palette)
        a=x+t*(i+.5);zz=z+rand(-.012,.012)
        box(mm,a,y+hh/2,zz,t*.926,hh,.196,.003,1)
        for frac in [.16,.77]:
            box(gold if i%2 else paper,a,y+hh*frac,zz+.1,t*.72,.006,.004)

def cabinet(w,h,d,n,living=False):
    leg=.14;rowH=(h-leg-.07)/(1 if living else n)
    for sx in [-1,1]:
        for sz in [-1,1]:
            legX=(w*.5-.076)*sx;legZ=sz*(d*.5-.063)
            cyl(smoke,legX,.084,legZ,.021,.168,10,.035)
            cyl(gold,legX,.013,legZ,.023,.026,10)
    box(walnut,0,leg,0,w,.053,d,.01)
    box(walnut,0,h-.025,0,w+.025,.05,d+.03,.011)
    box(smoke,0,(h+leg)/2,-d/2+.015,w-.02,h-leg-.082,.03)
    for sx in [-1,1]:
        box(walnut,sx*(w/2-.024),(h+leg-.02)/2,0,.044,h-leg-.065,d,.005)
    centerW=w*.52 if living else w*.53
    for sx in [-1,1]:
        box(slat,sx*(centerW+w)*.25,(h+leg-.017)/2,d*.5-.018,(w-centerW)*.5-.032,h-leg-.093,.041,.005)
        box(gold,sx*(centerW/2+.047),h-.159,d*.5+.015,.015,.14,.013,.004,1)
        box(smoke,sx*centerW/2,(h+leg)/2,0,.017,h-leg-.076,d-.022)
    for i in range(n):
        with at((-1+2*i)*centerW/4 if living else 0,0,0,name=('Media' if living else 'Drawer')+str(i)):
            dw=(centerW/(2 if living else 1))-.025
            y=h-.049-rowH*(.5 if living else i+.5)
            bh=rowH-.022
            box(walnut,0,y,d*.5-.017,dw,bh,.037,.005)
            box(gold,0,y+.022,d*.5+.016,.156,.016,.027,.004)
            # Open-top carcass. The insert moves with the runners.
            base=y-bh*.36
            box(ash,0,base,0,dw-.024,.017,d-.075)
            for sx in [-1,1]:
                box(oak,sx*(dw*.5-.021),y,0,.018,bh*.75,d-.07)
            box(oak,0,y,-d*.5+.043,dw-.04,bh*.75,.014)
            contents=([
                [('remote',props.remote),('candle',props.candle)], [],
            ] if living else [
                [('key',props.keys),('passport',props.passport),('charger',props.charger)],
                [('card',props.card)], [('balm-backup',props.balm)]
            ])
            with at(0,base+.01,.061):
                rack('living-sideboard' if living else 'window-cabinet',i,dw-.069,d-.25,bh*.72,contents[i])
            if not living and i==0:
                with at(0,base+.012,-.132):
                    rack('window-cabinet',0,.49,.117,.102,[('folder',props.folder)],'box-docs')
            if living and i==1:
                with at(0,base+.014,.029):
                    rack('living-sideboard',1,.327,.209,.172,[('bandaid',props.bandaid)],'box-med')
            box(bulb,0,base+.011,-.056,dw-.085,.01,.012)
    pile(.302*w,h+.004,-.035,.221,.04,2)
    sprig(-w*.36,h,.01,.837)
    if living:
        box(black,0,h+.036,.034,.592,.071,.112,.022)
    else:
        mug(.06,h,.069,.052,.114,.12)

def storage():
    with at(4.522,0,5.46,-pi/2,'Console'):
        cabinet(1.87,.632,.466,2,True)
    with at(2.66,0,6.112,pi,'Trunk'):
        for sx in [-1,1]:box(walnut,sx*.493,.231,0,.048,.428,.5,.014)
        for sz in [-1,1]:box('2bba17c',0,.238,sz*.23,.954,.392,.04,.007)
        box(walnut,0,.046,0,1.014,.052,.467,.009)
        with at(0,.071,0):
            rack('living-trunk',0,.897,.389,.311,[('blanket',props.blanket),('gamepad',props.controller)])
        box(smoke,0,.36,.262,.149,.069,.02,.006)
        with at(name='Lid'):
            soft(linen,0,.519,0,1.07,.135,.537,.28,28,.003)
            box(walnut,0,.44,0,1.055,.047,.52,.012)
    with at(7.104,0,2.677,pi,'Chest'):
        cabinet(1.634,.799,.514,3)
        with at(name='Board'):
            box(perforated,0,1.57,-.238,1.27,.851,.045,.01)
            for side in [-1,1]:
                box(walnut,side*.646,1.57,-.208,.036,.88,.046,.006)
                box(walnut,0,1.57+side*.423,-.208,1.325,.04,.046,.006)
            for px in [-.42,-.06,.09,.385]:
                rod(gold,(px,1.766,-.22),(px,1.766,-.15),.012)
            box(oak,.235,1.347,-.13,.631,.036,.189,.006)
            pottery(porcelain,.33,1.367,-.126,.079,.14)
            pile(.104,1.371,-.13,.167,0,2)
            with at(-.24,1.495,-.15):
                rack('wall-pegboard',0,.719,.126,.286,[('headphone',props.headphone),('scissors',props.scissors)])
    with at(8.41,0,1.219,-pi/2,'Shelves'):
        for sx in [-1,1]:
            box(oak,sx*.821,1.12,0,.039,2.23,.355,.005)
        box(smoke,0,1.12,-.16,1.632,2.235,.029)
        box(walnut,0,.315,.15,1.60,.546,.034,.004)
        for i in range(5):
            y=.599+i*.405
            box(oak,0,y,0,1.654,.043,.353,.006)
            if i==4:break
            if i in [0,2]:
                books(-.737,y+.023,.044,.50,.32,9)
                if i==2:
                    with at(.426,y+.022,.017,name='TechBox'):
                        box('59c9384',0,.009,0,.552,.018,.298,.007)
                        for sign in [-1,1]:
                            box('5b5b2a5',sign*.271,.08,0,.012,.155,.288,.004)
                            box('5cccabf',0,.079,sign*.14,.551,.138,.012,.004)
                            box('5ece9dc',0,.148,sign*.14,.56,.016,.019,.004)
                        box(bronze,0,.081,.149,.116,.037,.019,.006)
                        with at(0,.018,.004):
                            rack('oak-bookcase',1,.488,.224,.103,[('cable',props.cable),('ssd',props.ssd)],'box-tech')
                else:
                    with at(.399,y+.022,.015):
                        rack('oak-bookcase',2,.499,.277,.25,[('journal',props.journal)])
                box(oak,-.123,y+.203,0,.036,.39,.346,.006)
            elif i==1:
                pottery(porcelain,-.512,y+.022,.071,.111,.287)
                pottery('5544538',-.316,y+.022,.097,.068,.142)
                books(.162,y+.023,.045,.572,.345,11)
                box(oak,.107,y+.203,0,.032,.39,.346,.004)
            else:
                pile(-.615,y+.026,.012,.276,0,4)
                with at(-.126,y+.022,.013):
                    rack('oak-bookcase',0,.646,.271,.338,[('camera',props.camera),('book',props.book)])
                sprig(.407,y+.022,.036,.48)
            box(bulb,0,y+.378,-.076,1.554,.012,.018)
            lamp(0,y+.312,.056,.048,.085)
        for x in [-.62,-.21,.214,.62]:
            box(slat,x,.306,.171,.38,.534,.026,.005)
    with at(5.287,0,1.226,pi/2,'Cart'):
        for x in [-.34,.34]:
            for z in [-.177,.177]:
                cyl(ash,x,.47,z,.024,.816,10)
                sphere(black,x,.062,z,.057,10)
            rod(oak,(x,.878,-.181),(x,.878,.181),.026)
        for y in [.172,.71]:
            box(oak,0,y,0,.734,.045,.416,.008)
            for z in [-.191,.191]:
                box(ash,0,y+.044,z,.731,.102,.023,.004)
        pile(-.17,.197,.027,.261,.06,4)
        with at(.172,.197,0):
            rack('rolling-cart',1,.25,.288,.345,[('cloth',props.cloth)])
        with at(.139,.733,0):
            rack('rolling-cart',0,.341,.27,.184,[('balm',props.balm)])
        pottery('5938064',-.17,.737,0,.095,.165)

def office():
    with at(6.69,0,.554,name='Desk'):
        box(walnut,0,.774,0,1.85,.055,.721,.016)
        for sx in [-1,1]:
            box(smoke,sx*.777,.366,0,.065,.736,.634,.007)
        box(bronze,0,.821,-.126,.34,.034,.217,.012)
        box(bronze,0,.974,-.14,.079,.295,.055)
        box(black,0,1.167,-.112,.762,.463,.044,.015)
        box(screen,0,1.17,-.087,.743,.423,.008)
        box('5b8b4a9',.018,.822,.178,.394,.032,.136,.009)
        for j in range(4):
            for i in range(13):
                if j==3 and 4<i<9:continue
                width=.113 if j==3 and i==4 else .02
                box(paper,.016+(i-6)*.023+(width-.02)*.5,.838,.126+j*.032,width,.006,.021,.002,1)
        soft(porcelain,.355,.821,.189,.066,.041,.11,.65,12)
        pile(.702,.803,-.031,.252,-.19,3)
        bedside(-.695,.8,.069,1.12)
        chair(-.068,.849,pi-.23)
    plant(5.371,0,.345,1.38,.163,2)

bedroom()
storage()
office()
build()
