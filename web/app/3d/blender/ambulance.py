# The body of the Czech ambulance (a Volkswagen T6.1 cab with a box body), modelled in Blender and exported for the vehicle shader of
# the Karviná 3D page (js/vehicles.js, spec 'ambulance').
#
#   Blender --background --python ambulance.py -- <out dir>
#
# It writes <out>/ambulance-body.json (what the page uses: positions, normals, part ids, triangles) and a few preview renders.
# The wheels are NOT in the mesh: vehicles.js draws them itself (they turn), at the axles below. Everything here is in the
# page's own frame (metres): x to the left of the vehicle, y up, z forward, the origin in the middle of the wheelbase on the
# ground. Blender is Z-up and looks at the front from -Y, so every point is made with G() and read back with Ginv().
# Part ids are the ones of the vehicle shader: 0 paint, 1 glass, 3 headlamp, 4 tail lamp, 5 dark plastic, 6 plate, 7 blue
# beacon, 8 chrome, 9 black trim, 10 amber, 16 red, 24 the green-yellow chequered strip.
import bpy, bmesh, math, json, sys, os
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else '/tmp/k3d-blender/out'
os.makedirs(OUT, exist_ok=True)

def G(x, y, z): return Vector((x, -z, y))
def Ginv(v): return (v.x, v.z, -v.y)

# ------------------------------------------------------------------ the numbers (the page's spec: L 5.6, W 2.05, H 2.5, wheelbase 3.5)
HW = 0.99                         # half width of the body (the mirrors reach to 1.1)
Z_FRONT, Z_REAR, H = 2.70, -2.90, 2.50
AXLES = (1.75, -1.75)             # z of the axles, wheel radius 0.36 (vehicles.js draws the wheels)
WR = 0.36
ARCH_R = 0.47
BAND = (0.51, 1.00)               # the chequered strip, two rows of 0.245 m (the shader squares them from y 0.51)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
OBJS = []

def new_obj(name, bm, part=None, shell=False):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); scene.collection.objects.link(ob)
    OBJS.append((ob, part, shell))
    return ob

def bevel_all(bm, off, segs=2, edges=None):
    bmesh.ops.bevel(bm, geom=edges if edges is not None else list(bm.edges), offset=off, offset_type='OFFSET', segments=segs, profile=0.5, affect='EDGES')

def box(name, c, s, part, bev=0.0, segs=2):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.LocRotScale(G(*c), None, Vector((s[0], s[2], s[1]))))
    if bev > 0: bevel_all(bm, min(bev, 0.45 * min(s)), segs)
    return new_obj(name, bm, part)

def cyl(name, c, axis, r, depth, part, seg=24):
    bm = bmesh.new()
    rot = {'x': Matrix.Rotation(math.pi / 2, 4, 'Y'), 'z': Matrix.Rotation(math.pi / 2, 4, 'X'), 'y': Matrix.Identity(4)}[axis]
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=seg, radius1=r, radius2=r, depth=depth, matrix=Matrix.Translation(G(*c)) @ rot)
    return new_obj(name, bm, part)

def panel(name, pts, outward, part, rad=0.0, off=0.004):
    """a flat face through game-frame points, pushed 'off' along 'outward' (a game-frame unit vector), corners rounded by rad"""
    bm = bmesh.new()
    P = [Vector(p) for p in pts]
    out = Vector(outward).normalized()
    vs = [bm.verts.new(G(*(p + out * off))) for p in P]
    f = bm.faces.new(vs); f.normal_update()          # (a new face has no normal until this)
    nb = f.normal; gn = Vector((nb.x, nb.z, -nb.y))
    if gn.dot(out) < 0: bmesh.ops.reverse_faces(bm, faces=[f])
    if rad > 0: bmesh.ops.bevel(bm, geom=list(bm.verts), offset=rad, offset_type='OFFSET', segments=3, profile=0.5, affect='VERTICES')
    return new_obj(name, bm, part)

def sym(fn, *a, **k):
    for sd in (1, -1): fn(sd, *a, **k)

# ------------------------------------------------------------------ the shell: the cab and the box body in one prism, beveled
PROFILE = [(Z_REAR, 0.28), (Z_FRONT, 0.28), (Z_FRONT, 0.92), (2.62, 1.00), (2.12, 1.22),   # bumper height, nose, bonnet
           (1.45, 2.02),                 # the windscreen, raked, up to its top edge
           (1.52, 2.38), (1.40, H),      # the header above it (leans forward: the "AMBULANCE" panel), then the roof
           (Z_REAR + 0.28, H), (Z_REAR, 2.34)]
bm = bmesh.new()
top = [bm.verts.new(G(HW, y, z)) for z, y in PROFILE]
bot = [bm.verts.new(G(-HW, y, z)) for z, y in PROFILE]
bm.faces.new(top); bm.faces.new(bot[::-1])
for i in range(len(PROFILE)):
    j = (i + 1) % len(PROFILE); bm.faces.new([top[i], top[j], bot[j], bot[i]])
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
# the loops the chequered strip and the sill need (flat, no bevel): cut the shell at those heights
for y in (BAND[0], BAND[1], 0.38):
    bmesh.ops.bisect_plane(bm, geom=list(bm.verts) + list(bm.edges) + list(bm.faces), plane_co=G(0, y, 0), plane_no=Vector((0, 0, 1)), clear_inner=False, clear_outer=False)
bm.normal_update()
def sharp(e, lo): return e.is_manifold and len(e.link_faces) == 2 and e.calc_face_angle(0) > lo and e.calc_length() > 0.03
# the long roof edges are rounded wider than the rest
roof = [e for e in bm.edges if sharp(e, 0.5) and all(Ginv(v.co)[1] > H - 0.03 for v in e.verts) and abs(abs(Ginv(e.verts[0].co)[0]) - HW) < 0.01 and abs(Ginv(e.verts[0].co)[2] - Ginv(e.verts[1].co)[2]) > 0.3]
bevel_all(bm, 0.15, 4, roof)
rest = [e for e in bm.edges if sharp(e, 0.55)]
bevel_all(bm, 0.05, 2, rest)
shell = new_obj('shell', bm, 0, shell=True)
# the wheel arches: pockets cut into both flanks
cutters = []
for za in AXLES:
    for sd in (1, -1):
        c = cyl('cut', (sd * 0.91, WR, za), 'x', ARCH_R, 0.62, 0)
        OBJS.pop()                                # (not a part of the model)
        m = shell.modifiers.new('arch', 'BOOLEAN'); m.object = c; m.operation = 'DIFFERENCE'; m.solver = 'EXACT'
        cutters.append(c)

# ------------------------------------------------------------------ the nose: black fascia with the grille and bumper, headlamps, badge, plate
box('fascia', (0, 0.64, 2.685), (1.80, 0.66, 0.12), 9, 0.04)
sym(lambda sd: box('headlamp', (sd * 0.64, 0.845, 2.752), (0.40, 0.11, 0.03), 3, 0.02))
sym(lambda sd: box('drl', (sd * 0.64, 0.775, 2.755), (0.36, 0.014, 0.02), 3))
sym(lambda sd: box('fog', (sd * 0.62, 0.42, 2.752), (0.16, 0.07, 0.03), 3, 0.015))
cyl('badge', (0, 0.86, 2.75), 'z', 0.075, 0.016, 8)
box('chrome-bar', (0, 0.935, 2.748), (0.62, 0.022, 0.014), 8)
box('plate-f', (0, 0.50, 2.752), (0.52, 0.11, 0.012), 6)
box('splitter', (0, 0.325, 2.715), (1.80, 0.07, 0.10), 5, 0.02)
# ------------------------------------------------------------------ the glass
t = Vector((1.45 - 2.12, 2.02 - 1.22)).normalized()           # along the windscreen, up
b0 = Vector((2.12, 1.22)) + Vector((t.x, t.y)) * 0.10; b1 = Vector((1.45, 2.02)) - Vector((t.x, t.y)) * 0.07
nz, ny = t.y, -t.x                                                                    # its normal: forward and up
panel('windscreen', [(0.86, b0.y, b0.x), (-0.86, b0.y, b0.x), (-0.84, b1.y, b1.x), (0.84, b1.y, b1.x)], (0, ny, nz), 1, 0.07)
for sd in (1, -1):
    x = sd * HW
    panel('door-window', [(x, 1.44, 1.98), (x, 2.00, 1.52), (x, 2.00, 0.98), (x, 1.44, 0.98)], (sd, 0, 0), 1, 0.05)
    panel('box-window', [(x, 1.97, -1.95), (x, 1.97, -1.40), (x, 2.37, -1.40), (x, 2.37, -1.95)], (sd, 0, 0), 1, 0.07)
# ------------------------------------------------------------------ door lines, handles, mirrors
def vline(name, x, z, y0, y1, w=0.014, part=9):
    box(name, (x, (y0 + y1) / 2, z), (0.012, y1 - y0, w), part)
for sd in (1, -1):
    x = sd * (HW + 0.002)
    vline('seam-cab-front', x, 2.08, 0.93, 1.40); vline('seam-cab-back', x, 0.86, 0.40, 2.00); vline('seam-box-1', x, -0.95, 0.40, 2.20); vline('seam-box-2', x, -2.10, 0.40, 2.20)
    box('handle-cab', (sd * (HW + 0.012), 1.18, 0.84), (0.03, 0.035, 0.15), 9, 0.008)
    box('handle-box', (sd * (HW + 0.012), 1.14, -1.02), (0.03, 0.035, 0.15), 9, 0.008)
    box('mirror', (sd * 1.05, 1.52, 1.80), (0.19, 0.26, 0.09), 5, 0.035)
    box('mirror-arm', (sd * 1.0, 1.46, 1.84), (0.10, 0.035, 0.05), 5)
# ------------------------------------------------------------------ the roof: the light bar over the windscreen
box('bar', (0, 2.545, 1.37), (1.30, 0.085, 0.20), 9, 0.015)
box('bar-blue', (-0.34, 2.553, 1.475), (0.58, 0.06, 0.02), 7, 0.006)
box('bar-red', (0.34, 2.553, 1.475), (0.58, 0.06, 0.02), 16, 0.006)
box('bar-side', (0, 2.553, 1.37), (1.34, 0.045, 0.14), 7, 0.006)
box('roof-vent', (0, 2.52, -1.2), (0.55, 0.04, 0.55), 5, 0.01)
# ------------------------------------------------------------------ the rear: lamps, door seam, handles, bumper, plate
sym(lambda sd: box('tail', (sd * 0.90, 1.18, -2.912), (0.13, 0.62, 0.03), 4, 0.02))
sym(lambda sd: box('tail-low', (sd * 0.90, 0.80, -2.915), (0.13, 0.12, 0.03), 10, 0.02))
box('rear-seam', (0, 1.40, -2.908), (0.014, 1.95, 0.012), 9)
sym(lambda sd: box('rear-handle', (sd * 0.07, 1.22, -2.915), (0.035, 0.16, 0.03), 8, 0.008))
box('bumper-r', (0, 0.44, -2.90), (2 * HW - 0.04, 0.32, 0.14), 9, 0.04)
box('plate-r', (0, 0.44, -2.985), (0.52, 0.11, 0.012), 6)
box('step', (0, 0.28, -2.92), (1.2, 0.03, 0.12), 5)

# ------------------------------------------------------------------ export
def arch_part(c):
    """a face inside a wheel arch: black"""
    x, y, z = c
    if 0.58 < abs(x) < 0.994 and y < WR + ARCH_R + 0.02:
        for za in AXLES:
            if math.hypot(z - za, y - WR) < ARCH_R + 0.012: return True
    return False

def shell_part(c, n):
    if arch_part(c): return 9
    if n[1] < -0.8: return 5
    if abs(n[0]) > 0.9:
        if c[1] < 0.38: return 9
        if BAND[0] <= c[1] <= BAND[1]: return 24
    return 0

def export(limit_deg=38):
    dg = bpy.context.evaluated_depsgraph_get()
    cs = math.cos(math.radians(limit_deg))
    VERT, NOR, PART, IDX, seen = [], [], [], [], {}
    for ob, part, is_shell in OBJS:
        ev = ob.evaluated_get(dg); me = ev.to_mesh()
        bm = bmesh.new(); bm.from_mesh(me); ev.to_mesh_clear()
        bmesh.ops.triangulate(bm, faces=bm.faces[:])
        bm.faces.ensure_lookup_table(); bm.normal_update()
        for f in bm.faces:
            fn = Vector(Ginv(f.normal)); c = Vector(Ginv(f.calc_center_median()))
            p = shell_part((c.x, c.y, c.z), (fn.x, fn.y, fn.z)) if is_shell else part
            ids = []
            for l in f.loops:
                v = l.vert; n = Vector()
                for f2 in v.link_faces:
                    if f2.normal.dot(f.normal) >= cs: n += f2.normal * f2.calc_area()
                if n.length < 1e-9: n = f.normal.copy()
                n.normalize(); gn = Ginv(n); gp = Ginv(v.co)
                key = (round(gp[0] * 2e3), round(gp[1] * 2e3), round(gp[2] * 2e3), round(gn[0] * 40), round(gn[1] * 40), round(gn[2] * 40), p)
                if key not in seen:
                    seen[key] = len(VERT); VERT.append([round(gp[0], 4), round(gp[1], 4), round(gp[2], 4)]); NOR.append([round(gn[0], 3), round(gn[1], 3), round(gn[2], 3)]); PART.append(p)
                ids.append(seen[key])
            if len(set(ids)) == 3: IDX.extend(ids)
        bm.free()
    return VERT, NOR, PART, IDX

V, N, P, I = export()
import base64, struct
def b64(fmt, vals): return base64.b64encode(struct.pack('<%d%s' % (len(vals), fmt), *vals)).decode()
q = lambda v: max(-32767, min(32767, int(round(v * 4000))))
js = ("// GENERATED by web/app/3d/blender/ambulance.py (Blender): the body of the ambulance, %d vertices, %d triangles. Do not edit by hand.\n"
      "// pos: int16 / 4000 m, nor: int8 / 127, part: uint8 (vehicle shader part ids), idx: uint16 triangles. The frame is the page's own (x left, y up, z forward).\n"
      "export const AMBULANCE_BODY = { n: %d, hw: %s, pos: '%s', nor: '%s', part: '%s', idx: '%s' };\n") % (
      len(V), len(I) // 3, len(V), HW, b64('h', [q(c) for v in V for c in v]), b64('b', [int(round(c * 127)) for n in N for c in n]), b64('B', P), b64('H', I))
open(os.path.join(OUT, 'ambulance-body.js'), 'w').write(js)
print('MESH vertices', len(V), 'triangles', len(I) // 3)
json.dump({'pos': V, 'nor': N, 'part': P, 'idx': I}, open(os.path.join(OUT, 'ambulance-body.json'), 'w'))

# ------------------------------------------------------------------ preview from the exported data (what ships), the wheels added as plain cylinders
PCOL = {0: (0.96, 0.80, 0.08), 1: (0.04, 0.06, 0.08), 3: (0.95, 0.95, 0.85), 4: (0.75, 0.05, 0.04), 5: (0.25, 0.25, 0.27), 6: (0.9, 0.9, 0.85), 7: (0.1, 0.3, 1.0),
        8: (0.75, 0.75, 0.8), 9: (0.03, 0.03, 0.03), 10: (0.9, 0.45, 0.05), 16: (0.8, 0.05, 0.05), 24: (0.1, 0.65, 0.3)}
for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
mats = {}
def mat(p):
    if p not in mats:
        m = bpy.data.materials.new('p%s' % p); m.diffuse_color = (*PCOL.get(p, (1, 0, 1)), 1); mats[p] = m
    return mats[p]
me = bpy.data.meshes.new('preview')
me.from_pydata([G(*v) for v in V], [], [tuple(I[i:i + 3]) for i in range(0, len(I), 3)])
parts = sorted(set(P)); [me.materials.append(mat(p)) for p in parts]
for k, poly in enumerate(me.polygons): poly.material_index = parts.index(P[I[3 * k]])
me.update()
try: me.normals_split_custom_set_from_vertices([Vector((n[0], -n[2], n[1])) for n in N])
except Exception as e: print('no custom normals', e)
ob = bpy.data.objects.new('preview', me); scene.collection.objects.link(ob)
tyre = bpy.data.materials.new('tyre'); tyre.diffuse_color = (0.02, 0.02, 0.02, 1)
for za in AXLES:
    for sd in (1, -1):
        bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=24, radius1=WR, radius2=WR, depth=0.22, matrix=Matrix.Translation(G(sd * 0.883, WR, za)) @ Matrix.Rotation(math.pi / 2, 4, 'Y'))
        wm = bpy.data.meshes.new('w'); bm.to_mesh(wm); bm.free(); wm.materials.append(tyre); scene.collection.objects.link(bpy.data.objects.new('w', wm))
scene.render.engine = 'BLENDER_WORKBENCH'
sh = scene.display.shading; sh.light = 'STUDIO'; sh.color_type = 'MATERIAL'; sh.show_cavity = False
scene.render.resolution_x, scene.render.resolution_y = 900, 560
scene.world = bpy.data.worlds.new('w'); scene.world.color = (0.55, 0.6, 0.66)
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); scene.collection.objects.link(cam); scene.camera = cam
cam.data.lens = 38
def shot(name, pos, target=(0, 1.2, 0)):
    cam.location = G(*pos); d = G(*target) - cam.location
    cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    scene.render.filepath = os.path.join(OUT, name + '.png'); bpy.ops.render.render(write_still=True)
shot('front34', (-7.0, 2.6, 8.0))          # front, from the left of the vehicle's... (x<0 is the vehicle's right)
shot('side', (-11.0, 1.4, 0.0))
shot('rear34', (6.5, 2.4, -8.5))
shot('front', (0, 1.5, 11.0))
shot('top', (-3.0, 11.0, 3.0), (0, 1.2, 0))
print('PREVIEWS DONE')
