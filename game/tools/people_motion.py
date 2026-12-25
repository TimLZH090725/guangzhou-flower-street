"""Retarget the film's rigs and gestures to reusable loops, in metres."""
from math import pi, tau, sin, cos, sqrt
from mathutils import Vector, Quaternion, Matrix
import numpy as np

I = Quaternion()
SIDES = (('L', 1), ('R', -1))
X, Y, Z = [Vector(a) for a in np.eye(3)]
V = Vector


# Calibrated on the two packed meshes with four-weight linear skinning.
# Rows contain wrist offsets in metres and four rotation vectors in radians.
# The seated left palm rests on the stone. Other offsets are cup-relative.
_TEA = {
    ('cup', 'R'): (
        (-0.0631997, -0.0167224, -0.0542151),
        (-0.2442184, -1.9199421, 1.1589514),
        (0.3904771, -0.0867522, 0.6101896),
        (0.3275457, -0.4155346, 0.0221441),
        (0.2536952, -0.4137343, -0.0472401),
    ),
    ('cup', 'L'): (
        (0.138, -0.217, 0.788),
        (-0.4682951, -0.5825194, -1.0517943),
        (-0.1857759, 0.0001351, 0.1602228),
        (-0.0144413, -0.0324152, 0.0145668),
        (-0.0143627, -0.0322385, 0.0144851),
    ),
    ('drink', 'R'): (
        (-0.0862127, -0.0135373, -0.0553306),
        (-0.7412972, -1.5652434, 1.1401291),
        (0.3890969, 0.0680116, 0.4567535),
        (0.338778, -0.4319959, -0.0814851),
        (0.1937835, -0.3581738, -0.1629106),
    ),
    ('drink', 'L'): (
        (0.1169965, 0.0247197, -0.0601299),
        (0.2669391, 1.9309527, -1.0726759),
        (0.101175, -0.0119553, 0.5204497),
        (0.3115591, 0.3537541, 0.1781389),
        (-0.74869, 0.4514722, 0.0171589),
    ),
}


def tea_grip(kind, side, center, handle):
    position, palm, thumb, index, curl = _TEA[kind,side]
    if kind == 'cup' and side == 'L':
        goal, orientation = V(position), Quaternion(V(palm))
    else:
        goal = center + handle @ V(position)
        orientation = handle @ Quaternion(V(palm))
    return goal, orientation, [Quaternion(V(a)) for a in (index,curl,thumb)]


def ease(t):
    t = min(1., max(0., t))
    return t*t*(3.-2.*t)


def regrip(turn):
    """Apply after target.lerp(take, turn) and before the axial swivel."""
    u = 1. - turn
    v = turn
    a = V((-.015542, -.010763, .010642))
    b = V((-.081205,  .038267, .013165))
    c = V((-.070358, -.032047, .011905))
    return (a * (v*v) + b * (1.5*u*v) + c * (u*u)) * (4.*u*v)


def service_hand(s, prop, prop_q, seconds):
    """Take the rim in the right hand and slide the left hand under the base after lift."""
    target, palm, fingers = tea_grip('drink', s, prop, prop_q)
    if s=='L':
        away=1.-ease((seconds-.64)/.305)
        swivel=Quaternion(Z,.54*(1.-ease((seconds-.97)/.4)))
        target=prop+swivel @ (target-prop)
        palm=swivel @ palm
        target+=V((.079,.108,.129))*away
        target.z-=.074*sin(pi*away)
        palm=Quaternion(Z,.39*away) @ Quaternion(Y,-.74*away) @ palm
    else:
        q=Quaternion(V((.030480,1.414043,-.986486)))
        offset=V((-.019839,.005628,.037166))
        swivel=Quaternion(Z,.83*ease((seconds-.48)/.36)*(1.-ease((seconds-1.03)/.32)))
        turn=1.-ease((seconds-.97)/.37)
        take=prop+q @ (target-prop)+offset
        target=target.lerp(take,turn)
        palm=palm.slerp(q @ palm,turn)
        target+=regrip(turn)
        target=prop+swivel @ (target-prop)
        palm=swivel @ palm
        r=1.-ease((seconds-.25)/.25)
        d=4.*r*(1.-r)
        target+=V((-.014*d, -.004*d, .092*r))
    # Lift the wrists clear of the stone before reaching over its edge.
    reach=V((-.115,.180,.020) if s=='R' else (0.,.080,.025))
    back=1.-ease((seconds-.14)/.16)
    target+=reach*back
    if s=='R':
        palm=Quaternion(X,-.22*back) @ palm
    return target,palm,fingers


def travel(u, ramp):
    # Integrated smooth velocity keeps a foot stationary during stance.
    def area(x):
        a = min(1., max(0., x/ramp))
        return ramp*a**3*(1.-.5*a)+max(0., x-ramp)
    return (area(u)-area(u-1.+ramp))/(1.-ramp)


def aim(axis, normal):
    x = axis.normalized()
    z = x.cross(normal).normalized()
    return Matrix((x, z.cross(x), z)).transposed().to_quaternion()


def solve(a, b, c, start, end, pole):
    delta = end - start
    l, r = (b-a).length, (c-b).length
    d = min(l+r-.0001, max(abs(l-r)+.0001, delta.length))
    x = delta.normalized()
    along = (d*d+l*l-r*r)/(2*d)
    y = (pole-x*x.dot(pole)).normalized()
    return start+x*along+y*sqrt(max(0., l*l-along*along)), start+x*d


def xyz(v):
    return [-v[0], v[2], v[1]]


def xyzw(q):
    return [-q.x, q.z, q.y, q.w]


def channels(obj):
    a = obj.animation_data
    bag = a.action.layers[0].strips[0].channelbag(a.action_slot)
    return {(f.data_path, f.array_index): f for f in bag.fcurves}


def source(obj):
    """Read local rotations directly, without stepping the scene or its modifiers."""
    fs = channels(obj)
    root = fs['pose.bones["Pelvis"].location', 0]
    t0, t1 = root.range()
    def sample(t):
        time = t0 + t*(t1-t0)
        out = {}
        for bone in obj.data.bones:
            k = 'pose.bones["'+bone.name+'"].rotation_quaternion'
            if (k, 0) in fs:
                out[bone.name] = Quaternion([fs[k, j].evaluate(time) if (k, j) in fs
                                             else float(j == 0) for j in range(4)]).normalized()
        return out
    return sample


def sole(points, ankle, sign):
    shoe = points[(points[:,0]*sign > 0.) & (points[:,2] < .085)] - np.array(ankle)
    angles = np.linspace(-.4, 1.5, 761)
    heights = -np.min(np.sin(angles[:,None])*shoe[:,1]+np.cos(angles[:,None])*shoe[:,2], axis=1)
    zero = np.argmin(heights)
    distances = np.r_[0.,np.cumsum((heights[:-1]+heights[1:])*.00125)]
    pick = []
    for a in np.linspace(-.36, 1.44, 42):
        k = int(np.argmin(sin(a)*shoe[:,1]+cos(a)*shoe[:,2]))
        if k not in pick:
            pick.append(k)
    def support(pitch):
        pitch += angles[zero]
        return pitch, float(np.interp(pitch, angles, heights)), float(
            np.interp(pitch, angles, distances)-distances[zero])
    return support, [xyz(shoe[i]+np.array(ankle)) for i in pick]


def animate(rig, vertices, refs, actions):
    """Generate heel-to-toe support and wrist targets for this exact skeleton."""
    bones = rig.data.bones
    order = [b.name for b in bones]
    assert all(b.parent is None or order.index(b.parent.name) < order.index(b.name) for b in bones)
    j = {b.name: b.head_local.copy() for b in bones}
    scale = float(j['Head'].z / 1.52)
    sole_data = {s: sole(vertices, j['Foot.'+s], sign) for s,sign in SIDES}
    data = dict(rest=[xyz(j[b]) for b in order],
                soles=[sole_data[s][1] for s,_ in SIDES],
                stride=1.39*scale, runStride=2.62*scale)
    # Exact film wrist orientation and finger curl, calibrated on the carried tree.
    holding = refs['citrus'](0.568)
    phone = refs['phone'](.45)
    def world(q,k):
        p = bones[k].parent
        return (world(q,p.name) if p else I) @ q.get(k,I)
    grips = {kind:{s:world(sample,'Palm.'+s) for s,sg in SIDES}
             for kind,sample in [('citrus',holding),('photo',phone)]}

    def pose(kind, cycle, fraction):
        run = kind=='run'
        move = run or kind=='walk'
        seated = kind in ('sit','cup')
        f = tau*cycle
        if kind in ('seller','talk','idle','sit','bag'):
            film = refs['idle' if kind=='bag' else kind](cycle)
        elif kind=='photo':
            film = phone
        elif kind in ('citrus','orchid','trade'):
            film = holding
        else:
            film = {}
        yaw = -.074*cos(f-.07) if move else .013*sin(f+.4)
        shift = .024*sin(f-.28) if move else .012*sin(f+.2)
        if run:
            yaw *= 1+.22*fraction
            shift *= 1-.36*fraction
        pelvis = V((shift*scale,.004*scale*sin(2*f+.15),0.))
        root = Quaternion(Z,yaw) @ Quaternion(Y,(-.025 if move else .012)*sin(f-.16))
        ankles = {}
        lim = []
        for s,sg in SIDES:
            u = (cycle + (0 if sg==1 else .5))%1.
            pitch, clearance = 0., 0.
            x, y = .114*sg, .034*sg
            if move:
                # Change the duration of contact *before* solving IK. Directly
                # blending a planted shoe and a lifted shoe makes the toe skate.
                r=fraction
                total=.58-.243*r
                a=max(0.,(u-total)/(1.-total))
                x=(.064-.009*r)*sg + sg*.011*sin(pi*a)**2
                lead=.221-.126*r-.019*sin(pi*r)
                y=(1.39+1.23*r)*(u-lead-travel(a,.425-.283*r))
                v=(u+.20)%1.-.20
                toe=ease((u-.405+.278*r)/(.255+.033*r))*(1.-ease((u-.66+.17*r)/(.20+.169*r)))
                heel=ease((v+.194)/.163)*(1.-ease((v+.031)/.139))
                pitch=(1.078+.042*r)*toe-(.151-.059*r)*heel
                clearance=(.062+.265*r)*sin(pi*a)**(1.48+.22*r)*(1.+(.27+.24*r)*cos(pi*a))
                clearance += .006*ease(a/.12)*ease((1.-a)/.12)
            if seated:
                x,y=.125*sg,-.362+.032*sg
            pitch, z, roll = sole_data[s][0](pitch)
            direction = (.077-.033*fraction)*sg
            foot = V((x*scale+sin(direction)*roll,y*scale-cos(direction)*roll,z+.0005+clearance*scale))
            ankle = Quaternion(Z,direction) @ Quaternion(X,pitch)
            ankles[s] = foot, ankle
            a,b,c = (j[k+'.'+s] for k in ('Thigh','Shin','Foot'))
            delta = root @ (a-j['Pelvis'])
            h2 = (pelvis+delta-foot).xy.length_squared
            lim.append(foot.z+sqrt(max(0.,((a-b).length+(b-c).length)**2-h2))-delta.z)
        reach = min(lim)
        if seated:
            pelvis.z=.44+.101*scale
        elif move:
            walk_z=.024*(1.-cos(2*f+.54))-.002*cos(4*f-.25)
            run_z=.037*cos(2*f+.47)-.029
            pelvis.z=scale*(walk_z+fraction*(run_z-walk_z))
        else:
            pelvis.z=reach-(.012+.003*sin(2*f)+(.013 if kind=='seller' else 0.))*scale
        return pelvis, root, ankles, reach, film

    def action(kind, count, fraction=0.):
        frames = [pose(kind,i/count,fraction) for i in range(count)]
        moving=kind in ('walk','run')
        # Keep the standing leg within reach through the whole loop.
        if moving:
            offset=min(reach-p.z for p,_,_,reach,_ in frames)-.0024*scale
            for p,_,_,_,_ in frames:
                p.z+=offset
        samples=[]
        for i,(p,root,ankles,limit,film) in enumerate(frames):
            f=tau*i/count
            run=kind=='run'
            pos={'Pelvis':p}
            angles={'Pelvis':root}
            local={'Pelvis':root}
            def joint(k, q, absolute=False):
                parent=bones[k].parent.name
                axis=angles[parent]
                pos[k]=pos[parent]+axis @ (j[k]-j[parent])
                local[k]=axis.inverted() @ q if absolute else q
                angles[k]=q if absolute else axis @ q
            if moving:
                lean=.213 if run else .055
                turn=(.166 if run else .115)*cos(f-.11)
                joint('Spine',Quaternion(Z,turn*.6) @ Quaternion(X,lean*.43),True)
                joint('Chest',Quaternion(Z,turn) @ Quaternion(X,lean+.009*sin(2*f)),True)
                joint('Neck',Quaternion(Z,.028*sin(f+.45)) @ Quaternion(X,lean*.48),True)
                joint('Head',Quaternion(Z,.042*sin(f+.52)) @ Quaternion(X,.051+.014*sin(2*f-.42)),True)
            elif kind in ('cup','drink','serve'):
                # The two motions have different clocks and meet the lip at full extension.
                t=i/count
                near=0.
                if kind=='serve':
                    seconds=min(i,count-i)/30.
                    near=1.-ease((seconds-.52)/.6)
                    t=(i/30.-.7)/3.
                if kind=='cup':
                    lift=ease((t-.127)/.281)*(1.-ease((t-.613)/.265))
                    tilt=ease((t-.375)/.109)*(1.-ease((t-.540)/.096))
                else:
                    lift=ease((3*t-.46)/.78)*(1.-ease((3*t-1.85)/.71))
                    tilt=ease((3*t-1.14)/.41)*(1.-ease((3*t-1.67)/.32))
                reach=1.-lift
                joint('Spine',Quaternion(X,.046+.023*reach+.096*near),True)
                joint('Chest',Quaternion(X,.094+.061*reach+.072*near),True)
                joint('Neck',Quaternion(X,.133+.062*reach-.106*tilt+.28*near),True)
                joint('Head',Quaternion(X,.121+.104*reach-.173*tilt+.42*near),True)
                for side,_ in SIDES:
                    joint('Eye.'+side,Quaternion(X,.083+.063*reach))
                    joint('Lid.'+side,Quaternion(X,.037+.073*tilt))
            elif kind=='wave':
                joint('Spine',Quaternion(Z,-.07))
                joint('Chest',Quaternion(Z,-.105) @ Quaternion(X,.04))
                joint('Neck',Quaternion(Z,.105))
                joint('Head',Quaternion(Z,.065) @ Quaternion(Y,.07*cos(f)))
            else:
                for k in ('Spine','Chest','Neck','Head'):
                    q=film.get(k,I)
                    if kind=='idle' and k in ('Neck','Head'):
                        q=q @ Quaternion(X,-.129)
                    joint(k,q)
            prop=V((0.,0.,0.))
            prop_q=Quaternion()
            if kind in ('citrus','orchid','trade'):
                extension=(1.-cos(f))*.5 if kind=='trade' else 0.
                prop=V((.018+.008*sin(f),-.348-.112*extension,1.019+.005*sin(2*f)+.044*extension))*scale
                prop_q=Quaternion(Z,.034*cos(f)) @ Quaternion(Y,.012*sin(f+.34))
            if kind in ('cup','drink','serve'):
                # Anchor the near side of the rim to the lower lip. The grip
                # follows cup pitch as a unit throughout the visible motion.
                seated=kind=='cup'
                lip=V((0.,-.13425,1.3916) if seated else (0.,-.1270,1.4507))
                mouth=pos['Head']+angles['Head'] @ (lip-j['Head'])
                prop_q=Quaternion(X,-.037*lift-.285*tilt)
                low=V((-.054,-.302,.912) if seated else (-.009,-.326,1.22))
                low.z+=.003*sin(f)
                if kind=='serve':
                    # A single quantization step clears the slightly higher dessert counter.
                    height=.935917+.158*ease((seconds-.535)/.4)+.126083*ease((seconds-.93)/.46)
                    low=V((-.009-.001*near,-.326-.144*near,height))
                elif not seated:
                    low.z-=.016*(1.-ease((3.*min(t,1.-t)-.12)/.50))
                prop=low.lerp(mouth-prop_q @ V((0.,.03855,.0605)),lift)
                prop.y-=.021*sin(pi*lift)
            if kind=='photo':
                prop=V((.02,-.395,1.49+.006*cos(f)))*scale
                prop_q=Quaternion(X,-.092)
            if kind=='bag':
                prop=V((.302+.007*sin(f),-.083,.788+.008*cos(f)))*scale
                prop_q=Quaternion(Z,pi/2) @ Quaternion(Y,.08*sin(f))
            if kind=='windmill':
                prop=V((.286+.032*sin(f),-.308,1.095+.025*cos(f)))*scale
                prop_q=Quaternion(Y,.285+.083*cos(f)) @ Quaternion(X,.206)
            for s,sg in SIDES:
                hip,shin,foot=('{}.{}'.format(k,s) for k in ('Thigh','Shin','Foot'))
                start=p+root @ (j[hip]-j['Pelvis'])
                goal, qfoot=ankles[s]
                knee, tip=solve(j[hip],j[shin],j[foot],start,goal,V((.084*sg,-1,.04)))
                joint(hip,(j[shin]-j[hip]).rotation_difference(knee-start),True)
                joint(shin,(j[foot]-j[shin]).rotation_difference(tip-knee),True)
                joint(foot,qfoot,True)
                arm,elbow,twist,palm,index,curl,thumb=(k+'.'+s for k in ('Arm','Elbow','Twist','Palm','Index','Curl','Thumb'))
                if kind in ('idle','sit','talk','seller') or (kind=='bag' and sg<0):
                    for k in (arm,elbow,twist,palm,index,curl,thumb):
                        joint(k,film.get(k,I))
                    continue
                shoulder=pos['Chest']+angles['Chest'] @ (j[arm]-j['Chest'])
                a,b,c=j[arm],j[elbow],j[palm]
                rot=None
                if kind in ('citrus','orchid','trade'):
                    goal=prop+prop_q @ V((sg*(.115 if kind=='orchid' else .090),.110,.050))
                    rot=prop_q @ grips['citrus'][s]
                    pole=V((sg*.65,.37,-1))
                elif kind in ('cup','drink','serve'):
                    if kind=='serve':
                        goal,rot,fingers=service_hand(s,prop,prop_q,seconds)
                    else:
                        goal,rot,fingers=tea_grip(kind,s,prop,prop_q)
                    if kind=='drink':
                        # Keep the lower hand back until the grip closes.
                        close=1.-ease((3.*min(t,1.-t)-.123)/.143)
                        goal+=V((.019*sg,.016*sg,-.012*sg))*close
                    forward=rot @ (j[index]-c).normalized()
                    if seated and sg>0:
                        pole=V((.99,.48,-1.))
                    else:
                        drop=.195*lift if not seated else 0.
                        pole=V((.14*sg,.255+drop,-.31-drop*(1.95 if sg>0 else 1.)))-forward
                        if kind=='serve':
                            if s=='R':
                                approach=V((-.44,.31,-.96))
                                taking=-forward+V((-.07,.04,-.2))
                                lifted=approach.lerp(taking,ease((seconds-.51)/.31))
                                pole=pole.lerp(lifted,1.-ease((seconds-1.03)/.28))
                            else:
                                pole=pole.lerp(-forward+V((.12,.02,-.22)),1.-ease((seconds-.93)/.32))
                elif kind=='photo':
                    goal=prop+V((sg*.049,.072,-.037))
                    rot=grips['photo'][s]
                    pole=V((sg*.53,.19,-1))
                elif kind=='wave' and sg<0:
                    goal=shoulder+V((-.202+.099*sin(f*3),-.168,.221+.038*cos(f*3)))*scale
                    pole=V((-1.,.1,-.91))
                    rot=aim(V((-.61*cos(f*3+.5),-.04,1)),V((1.,0,0))) @ aim(j[index]-c,j[thumb]-c).inverted()
                elif kind=='windmill' and sg>0:
                    goal=prop+V((.032,.075,.002))
                    rot=grips['citrus'][s]
                    pole=V((.55,.46,-.78))
                elif kind=='bag':
                    goal=prop+V((.019,.006,.082))
                    pole=V((.5,.95,-.27))
                else:
                    side=sg*cos(f-.16) if moving else 0.
                    if run:
                        swing=-.147-.772*side
                        fore=swing+1.605+.083*sin(f-.05)*sg
                        l,r=(b-a).length,(c-b).length
                        drop=l*cos(swing)+r*cos(fore)
                        fy=-l*sin(swing)-r*sin(fore)
                        goal=shoulder+V((sg*(.042+.046*side),fy,-drop))
                    else:
                        fy=-.068+.18*side
                        width=sg*(.097+.012*sin(f+sg))
                        drop=sqrt(max(.01,((a-b).length+(b-c).length)**2-width**2-fy**2))
                        goal=shoulder+V((width,fy,-drop+.017+.018*max(0.,-side)))
                    pole=V((sg*.47,1.,-.28))
                mid,tip=solve(a,b,c,shoulder,goal,pole)
                qa=aim(mid-shoulder,tip-mid) @ aim(b-a,c-b).inverted()
                qb=aim(tip-mid,shoulder-mid) @ aim(c-b,a-b).inverted()
                if kind in ('cup','drink','serve'):
                    # Share pronation along the forearm without bending the wrist backward.
                    match=(rot @ (c-b)).rotation_difference(tip-mid) @ rot
                    joint(arm,qa,True)
                    joint(elbow,qb.slerp(match,.32),True)
                    joint(twist,qb.slerp(match,.86),True)
                    joint(palm,rot,True)
                    for k,q in zip((index,curl,thumb),fingers):
                        joint(k,q)
                    continue
                if rot is None:
                    fingers=V((-.095*sg,(goal.y-shoulder.y)*1.6-.11,-1.))
                    thumb_dir=V((-.24*sg,-1.,0.))
                    if run:
                        fingers=V((-.18*sg,-sin(fore),-cos(fore)))
                        thumb_dir=V((-.22*sg,-cos(fore),sin(fore)))
                    rot=aim(fingers,thumb_dir) @ aim(j[index]-c,j[thumb]-c).inverted()
                match=aim(tip-mid,rot @ (j[thumb]-c)) @ aim(c-b,j[thumb]-c).inverted()
                joint(arm,qa,True)
                joint(elbow,qb.slerp(match,.25),True)
                joint(twist,qb.slerp(match,.79),True)
                joint(palm,rot,True)
                for k in (index,curl,thumb):
                    q=holding.get(k,I)
                    if run or (kind in ('windmill','bag') and sg==1):
                        q=Quaternion(q.axis,q.angle*(2.27 if run else 1.71))
                    elif kind=='wave':
                        q=I
                    else:
                        q=film.get(k,q.slerp(I,.59))
                    joint(k,q)
            for k in order:
                if k not in local:
                    joint(k,film.get(k,I) if not k.startswith(('Lid','Lower','Eye')) else I)
            values=xyz(p-j['Pelvis'])+xyz(prop)
            for k in order:
                values+=xyzw(local[k].normalized())
            values+=xyzw(prop_q)
            samples.append(values)
        return np.array(samples,dtype=np.float32)

    animations={kind:action(kind,count,float(kind=='run')) for kind,count in actions.items()}
    if 'run' in animations:
        # Intermediate contact tracks cover the acceleration range. Interpolate
        # only the upper-body rotations, which have no ground constraints.
        count=actions['run']
        limit=order.index('Thigh.L')
        moving=[animations[name][:,10:6+4*limit].reshape(count,-1,4) for name in ('walk','run')]
        a,b=moving
        b=b*np.where((a*b).sum(2,keepdims=True)<0,-1.,1.)
        for k in range(1,8):
            f=k/8.
            band=action('run',count,f)
            torso=a*(1.-f)+b*f
            torso/=np.linalg.norm(torso,axis=-1,keepdims=True)
            band[:,10:6+4*limit]=torso.reshape(count,-1)
            animations['pace'+str(k)]=band
    return dict(data,names=order,parents=[order.index(b.parent.name) if b.parent else -1 for b in bones]),animations
