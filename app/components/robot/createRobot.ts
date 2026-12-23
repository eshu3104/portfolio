import * as T from "three"

const TAU = Math.PI * 2
const pw = (v: number, p: number) => Math.sign(v) * Math.abs(v) ** p

// ── Helmet surface: az around the head (0 = front), t from neck opening to crown ──
const CY = 0.128,
  T0 = -1.12,
  T1 = Math.PI / 2 - 0.001
const AZ = 1.22,
  VC = 0.02,
  VH = 0.56,
  VN = 4.2 // visor opening, a superellipse in (az, t)
function P(az: number, t: number, off = 0) {
  const up = t > 0,
    ring = Math.abs(Math.cos(t)) ** (up ? 0.86 : 0.5),
    n = 2.35
  const y = CY + (up ? 0.182 : 0.176) * pw(Math.sin(t), up ? 0.96 : 0.9)
  const ca = Math.cos(az),
    sa = Math.sin(az),
    k = (Math.abs(ca) ** n + Math.abs(sa) ** n) ** (-1 / n)
  const x = 0.143 * ring * k * sa,
    z = (ca > 0 ? 0.158 : 0.166) * ring * k * ca
  const v = new T.Vector3(x, y, z - 0.004)
  return off ? v.addScaledVector(new T.Vector3(x / 0.0204, (y - CY) / 0.031, z / 0.025).normalize(), off) : v
}
const edge = (a: number): [number, number] => [AZ * pw(Math.cos(a), 2 / VN), VC + VH * pw(Math.sin(a), 2 / VN)]

function surface(f: (u: number, v: number) => T.Vector3, nu: number, nv: number) {
  const p: number[] = [],
    uv: number[] = [],
    ix: number[] = []
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const q = f(i / nu, j / nv)
      p.push(q.x, q.y, q.z)
      uv.push(i / nu, j / nv)
    }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i,
        d = a + nu + 1
      ix.push(a, a + 1, d + 1, a, d + 1, d)
    }
  const g = new T.BufferGeometry()
  g.setAttribute("position", new T.Float32BufferAttribute(p, 3))
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2))
  g.setIndex(ix)
  g.computeVertexNormals()
  const N = g.attributes.normal,
    A = new T.Vector3(),
    B = new T.Vector3() // weld the seam at the back
  for (let j = 0; j <= nv; j++) {
    const a = j * (nu + 1),
      b = a + nu
    if (Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 2] - p[b * 3 + 2]) < 1e-6) {
      A.fromBufferAttribute(N, a).add(B.fromBufferAttribute(N, b)).normalize()
      N.setXYZ(a, A.x, A.y, A.z)
      N.setXYZ(b, A.x, A.y, A.z)
    }
  }
  return g
}

const GLOW: T.MaterialParameters = {
  transparent: true,
  depthWrite: false,
  blending: T.CustomBlending,
  blendSrc: T.OneFactor,
  blendDst: T.OneFactor,
  blendSrcAlpha: T.ZeroFactor,
  blendDstAlpha: T.OneFactor,
}

// ── One 256px tileable noise texture: rg = surface slope (normal map), b = smudges (roughness map) ──
function noiseTexture() {
  const S = 256,
    H = new Float32Array(S * S),
    M = new Float32Array(S * S)
  let seed = 7
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const octave = (out: Float32Array, cells: number, amp: number) => {
    const L = Float32Array.from({ length: cells * cells }, rnd),
      at = (x: number, y: number) => L[(y % cells) * cells + (x % cells)],
      s = (f: number) => f * f * (3 - 2 * f)
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const u = (x / S) * cells,
          v = (y / S) * cells,
          i = u | 0,
          j = v | 0,
          a = s(u - i),
          b = s(v - j)
        out[y * S + x] +=
          amp * ((at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b)
      }
  }
  octave(H, 32, 0.6)
  octave(H, 64, 0.3)
  octave(H, 128, 0.1)
  octave(M, 4, 0.5)
  octave(M, 8, 0.28)
  octave(M, 32, 0.14)
  octave(M, 128, 0.08)
  const d = new Uint8Array(S * S * 4),
    h = (x: number, y: number) => H[((y + S) % S) * S + ((x + S) % S)]
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const i = y * S + x
      d[i * 4] = 128 + 420 * (h(x - 1, y) - h(x + 1, y))
      d[i * 4 + 1] = 128 + 420 * (h(x, y - 1) - h(x, y + 1))
      d[i * 4 + 2] = 255 * M[i]
      d[i * 4 + 3] = 255
    }
  const t = new T.DataTexture(d, S, S)
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.magFilter = T.LinearFilter
  t.minFilter = T.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  t.needsUpdate = true
  return t
}

// ── Adds noise normals, noise roughness, analytic occlusion and a fresnel rim to a stock material ──
interface Detail {
  scale: number
  bump?: number
  rough: number
  rim: number[]
  rim2: number[]
  ao?: string
  cut?: string
}
function detail(m: T.MeshStandardMaterial, noise: T.Texture, { scale, bump = 0, rough, rim, rim2, ao = "1.", cut = "" }: Detail) {
  m.onBeforeCompile = (o) => {
    o.uniforms.uNoise = { value: noise }
    o.vertexShader = o.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 oP,oN;varying vec2 oUv;")
      .replace("#include <uv_vertex>", "#include <uv_vertex>\noP=position;oN=normal;oUv=uv;")
    const v3 = (a: number[]) => `vec3(${a.map((x) => x.toFixed(4))})`
    o.fragmentShader = o.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 oP,oN;varying vec2 oUv;uniform sampler2D uNoise;uniform mat3 normalMatrix;
        float visorD(){float az=(oUv.x-.5)*6.283185,t=mix(${T0.toFixed(4)},${T1.toFixed(4)},oUv.y);return pow(abs(az/${AZ}),${VN})+pow(abs((t-${VC})/${VH}),${VN});}`,
      )
      .replace("#include <map_fragment>", cut)
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
        vec3 tw=pow(abs(normalize(oN)),vec3(4.));tw/=tw.x+tw.y+tw.z;
        vec3 nA=texture2D(uNoise,oP.zy*${scale.toFixed(2)}).rgb,nB=texture2D(uNoise,oP.xz*${scale.toFixed(2)}).rgb,nC=texture2D(uNoise,oP.xy*${scale.toFixed(2)}).rgb;
        roughnessFactor=clamp(roughnessFactor+${rough.toFixed(3)}*(dot(vec3(nA.b,nB.b,nC.b),tw)-.5),.03,1.);`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
        nA-=.502;nB-=.502;nC-=.502;
        normal=normalize(normal+${bump.toFixed(4)}*normalMatrix*vec3(nB.x*tw.y+nC.x*tw.z,nA.y*tw.x+nC.y*tw.z,nA.x*tw.x+nB.y*tw.y));`,
      )
      .replace(
        "#include <aomap_fragment>",
        `float occ=${ao};
        reflectedLight.indirectDiffuse*=occ;reflectedLight.indirectSpecular*=occ;reflectedLight.directDiffuse*=mix(1.,occ,.5);reflectedLight.directSpecular*=mix(1.,occ,.5);`,
      )
      .replace(
        "#include <opaque_fragment>",
        `float fr=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.2);
        outgoingLight+=occ*fr*mix(${v3(rim)},${v3(rim2)},smoothstep(-.6,.6,normal.x))*smoothstep(-.7,.5,normal.y);
        #include <opaque_fragment>`,
      )
  }
  m.customProgramCacheKey = () => JSON.stringify([scale, bump, rough, rim, rim2, ao, cut])
  return m
}

// ── Bust: a lofted torso and two sleeves, in the same units as the helmet ──
const BODY = new T.CatmullRomCurve3(
  [
    [-0.036, 0.096, 0.1],
    [-0.056, 0.099, 0.102],
    [-0.07, 0.106, 0.1],
    [-0.085, 0.126, 0.098],
    [-0.103, 0.146, 0.102],
    [-0.14, 0.154, 0.112],
    [-0.21, 0.15, 0.119],
    [-0.3, 0.141, 0.119],
    [-0.42, 0.134, 0.112],
    [-0.54, 0.131, 0.108],
  ].map(([x, y, z]) => new T.Vector3(x, y, z)),
)
function B(az: number, v: number, off = 0) {
  // az 0 = front, v from collar to waist
  const p = BODY.getPoint(v),
    n = 2 + 0.5 * Math.min(1, v * 2.5),
    ca = Math.cos(az),
    sa = Math.sin(az),
    k = (Math.abs(ca) ** n + Math.abs(sa) ** n) ** (-1 / n)
  return new T.Vector3((p.y + off) * k * sa, p.x, (p.z + off) * k * ca - 0.004)
}
function sleeve(s: number, az: number, v: number) {
  // rounded shoulder cap, then a slightly flared upper arm
  const cap = Math.min(1, v / 0.3),
    th = (cap * Math.PI) / 2,
    d = Math.max(0, (v - 0.3) / 0.7),
    r = Math.sin(th) ** 0.9 * (1 - 0.1 * d)
  return new T.Vector3(
    s * (0.143 + 0.02 * d - 0.022 * (1 - cap)) + 0.047 * r * Math.sin(az),
    -0.088 - 0.062 * (1 - Math.cos(th)) - 0.39 * d,
    0.06 * r * Math.cos(az) - 0.006,
  )
}

export type Mode = "hi" | "idle" | "think" | "talk"
interface Frame {
  mode: Mode
  look: { x: number; y: number }
  level: (u: number) => number
}

export function createRobot(renderer: T.WebGLRenderer, scene: T.Scene, dark: boolean) {
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap

  // Studio: graded walls plus softboxes, rendered once into the reflection map
  const e = new T.Scene(),
    w = document.createElement("canvas")
  w.width = 8
  w.height = 256
  const q = w.getContext("2d")!,
    d = q.createLinearGradient(0, 0, 0, 256)
  const stops: [number, string][] = dark
    ? [
        [0, "#c6cad1"],
        [0.38, "#646a73"],
        [0.54, "#15171a"],
        [0.7, "#363b42"],
        [1, "#6d737c"],
      ]
    : [
        [0, "#eef0f4"],
        [0.4, "#a4a9b1"],
        [0.55, "#484c53"],
        [1, "#868a92"],
      ]
  stops.forEach(([o, k]) => d.addColorStop(o, k))
  q.fillStyle = d
  q.fillRect(0, 0, 8, 256)
  const wall = new T.CanvasTexture(w)
  wall.colorSpace = T.SRGBColorSpace
  e.add(new T.Mesh(new T.SphereGeometry(9, 32, 24), new T.MeshBasicMaterial({ map: wall, side: T.BackSide })))
  const box = (x: number, y: number, z: number, a: number, b: number, c: number, i: number) => {
    const m = new T.Mesh(
      new T.PlaneGeometry(a, b),
      new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(i), side: T.DoubleSide }),
    )
    m.position.set(x, y, z)
    m.lookAt(0, 0, 0)
    e.add(m)
  }
  box(0, 5, 1.1, 5, 1.8, 0xffffff, 8)
  box(-5.6, 0.8, -0.6, 1.1, 6.5, 0xdfe9ff, 7)
  box(5.4, 1, -1.4, 2, 7, 0xe6ecf8, 5)
  box(3.2, 2.6, 4, 0.5, 1.6, 0xffffff, 5)
  const pm = new T.PMREMGenerator(renderer),
    env = pm.fromScene(e, 0.012).texture
  pm.dispose()
  scene.environment = env

  const key = new T.DirectionalLight(0xfff4e6, 2.1)
  key.position.set(-0.7, 1.25, 0.95)
  key.castShadow = true
  key.shadow.mapSize.set(1024, 1024)
  key.shadow.radius = 9
  key.shadow.intensity = 0.55
  key.shadow.bias = -0.0008
  key.shadow.normalBias = 0.004
  Object.assign(key.shadow.camera, { left: -0.42, right: 0.42, top: 0.42, bottom: -0.42, near: 0.5, far: 3 })
  scene.add(key)

  const noise = noiseTexture(),
    cool = dark ? [0.42, 0.55, 0.85] : [0.5, 0.58, 0.72],
    warm = dark ? [0.62, 0.64, 0.7] : [0.6, 0.56, 0.5]
  const std = (o: T.MeshStandardMaterialParameters) => new T.MeshStandardMaterial(o),
    metalBase = { color: 0xdfe2e7, metalness: 1, roughness: 0.17 }
  const metal = detail(std({ ...metalBase, side: T.DoubleSide }), noise, {
    scale: 5,
    bump: 0.006,
    rough: 0.07,
    rim: cool,
    rim2: warm,
  })
  const shellMat = detail(std({ ...metalBase, side: T.DoubleSide }), noise, {
    scale: 5,
    bump: 0.006,
    rough: 0.07,
    rim: cool,
    rim2: warm,
    cut: "if(visorD()<1.)discard;",
    ao: "mix(.3,1.,smoothstep(1.,1.7,visorD()))*mix(.35,1.,smoothstep(0.,.09,oUv.y))",
  })
  const rubber = std({ color: 0x0b0b0d, roughness: 0.55, metalness: 0.2 })
  const satin = (ao: string) =>
    detail(std({ color: 0x24262b, roughness: 0.4, metalness: 0.35 }), noise, {
      scale: 30,
      bump: 0.035,
      rough: 0.05,
      rim: cool.map((x) => x * 1.1),
      rim2: warm.map((x) => x * 0.9),
      ao,
    })
  const suit = satin(
      "mix(.25,1.,smoothstep(-.045,-.125,oP.y))*mix(.35,1.,smoothstep(.15,.118,abs(oP.x))+smoothstep(-.115,-.09,oP.y))",
    ),
    sleeveMat = satin("mix(.4,1.,smoothstep(.12,.165,abs(oP.x)))")

  const h = new T.Group(),
    add = (g: T.BufferGeometry, m: T.Material, cast = false) => {
      const o = new T.Mesh(g, m)
      o.castShadow = cast
      h.add(o)
      return o
    }
  const tube = (pts: T.Vector3[], r: number, m: T.Material, closed = false, seg = pts.length) =>
    add(new T.TubeGeometry(new T.CatmullRomCurve3(pts, closed), seg, r, 10, closed), m)
  const line = (n: number, f: (k: number) => T.Vector3) => Array.from({ length: n }, (_, i) => f(i / (n - 1)))
  const loop = (n: number, f: (a: number) => T.Vector3) => Array.from({ length: n }, (_, i) => f((i / n) * TAU))
  add(
    surface((u, v) => P((u - 0.5) * TAU, T0 + (T1 - T0) * v), 150, 90),
    shellMat,
    true,
  )
  tube(
    loop(200, (a) => P(...edge(a), 0.0005)),
    0.0046,
    metal,
    true,
    260,
  )
  tube(
    loop(200, (a) => P(...edge(a), -0.0055)),
    0.0042,
    rubber,
    true,
    220,
  )
  add(
    surface((u, v) => P(...edge(u * TAU), -0.004 - v * 0.022), 160, 2),
    std({ color: 0x060607, roughness: 0.7, side: T.DoubleSide }),
  ) // visor side wall
  tube(
    loop(100, (a) => P(a, T0)),
    0.0052,
    metal,
    true,
    140,
  )
  for (let i = 0; i < 3; i++)
    tube(
      loop(60, (a) => {
        const p = P(a, T0)
        return new T.Vector3(p.x * (0.93 - i * 0.03), p.y - 0.004 - i * 0.0085, p.z * (0.93 - i * 0.03))
      }),
      0.0058,
      rubber,
      true,
      90,
    ) // neck gasket
  // Panel gaps, chin vents
  tube(
    line(50, (k) => P(0, VC + VH + k * (T1 - VC - VH), 0.0001)),
    0.0008,
    rubber,
  )
  tube(
    line(50, (k) => P(Math.PI, T1 - k * (T1 - T0), 0.0001)),
    0.0008,
    rubber,
  )
  for (const s of [-1, 1]) {
    tube(
      line(24, (k) => P(s * (0.62 + 0.1 * k), -0.6 - k * (-0.6 - T0) + 0.02, 0.0001)),
      0.0008,
      rubber,
    )
  }
  for (let i = -4; i <= 4; i++)
    tube(
      line(6, (k) => P(i * 0.062, -0.755 - k * 0.12, 0)),
      0.0026,
      rubber,
    )
  // Ear caps with a knurled edge
  for (const s of [-1, 1]) {
    const g = new T.Group(),
      part = (r: number, len: number, m: T.Material, y: number) => {
        const o = new T.Mesh(
          new T.LatheGeometry(
            [
              [0, len],
              [r * 0.88, len],
              [r * 0.97, len * 0.88],
              [r, len * 0.66],
              [r, 0],
            ].map(([x, y]) => new T.Vector2(x, y)),
            48,
          ),
          m,
        )
        o.position.y = y
        o.castShadow = true
        g.add(o)
      }
    part(0.034, 0.014, metal, 0)
    part(0.0245, 0.003, rubber, 0.0135)
    part(0.0125, 0.006, metal, 0.0135)
    const kn = new T.InstancedMesh(new T.BoxGeometry(0.0013, 0.0075, 0.0022), rubber, 44),
      M = new T.Object3D()
    for (let i = 0; i < 44; i++) {
      const a = (i / 44) * TAU
      M.position.set(Math.cos(a) * 0.0338, 0.0045, Math.sin(a) * 0.0338)
      M.rotation.y = Math.PI / 2 - a
      M.updateMatrix()
      kn.setMatrixAt(i, M.matrix)
    }
    g.add(kn)
    g.position.copy(P(s * 1.68, -0.02))
    g.position.x -= s * 0.006
    g.rotation.z = (-s * Math.PI) / 2
    h.add(g)
  }

  // ── LEDs: a 60×24 data texture, drawn as dots in the shader, sitting behind real glass ──
  const NX = 60,
    NY = 24,
    px = new Uint8Array(NX * NY * 4).fill(255),
    leds = new T.DataTexture(px, NX, NY)
  leds.colorSpace = T.SRGBColorSpace
  leds.magFilter = leds.minFilter = T.LinearFilter
  const visor = (off: number, k = 1) => surface((u, v) => P((u - 0.5) * 2 * AZ * k, VC + (v - 0.5) * 2 * VH * k, off), 72, 40)
  const vs = "varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}"
  add(
    visor(-0.017, 1.02),
    new T.ShaderMaterial({
      uniforms: { m: { value: leds } },
      toneMapped: false,
      vertexShader: vs,
      fragmentShader: `varying vec2 vUv;uniform sampler2D m;
    void main(){vec2 n=vec2(${NX}.,${NY}.),c=vUv*n,f=fract(c)-.5;vec3 k=texture2D(m,(floor(c)+.5)/n).rgb;
    vec2 q=abs(f)-vec2(.2,.17);float s=length(max(q,0.))+min(max(q.x,q.y),0.)-.13,a=1.-smoothstep(-fwidth(s),fwidth(s),s);
    gl_FragColor=vec4(mix(vec3(.0015),k+vec3(.0045),a),1.);
    #include <colorspace_fragment>
    }`,
    }),
  )
  const glass = detail(std({ color: 0x000000, roughness: 0.05, envMap: env, envMapIntensity: 0.5, ...GLOW }), noise, {
    scale: 4,
    rough: 0.16,
    rim: cool.map((x) => x * 0.35),
    rim2: warm.map((x) => x * 0.3),
    ao: "1.;reflectedLight.directSpecular*=0.",
    cut: `{vec2 q=abs(oUv*2.-1.);if(pow(q.x,${VN})+pow(q.y,${VN})>1.02)discard;}`,
  })
  add(visor(-0.0035), glass).renderOrder = 1
  const bloom = add(
    visor(0.006, 1.06),
    new T.ShaderMaterial({
      uniforms: { m: { value: leds }, k: { value: 0.42 } },
      toneMapped: false,
      ...GLOW,
      vertexShader: vs,
      fragmentShader: `varying vec2 vUv;uniform sampler2D m;uniform float k;
    void main(){vec3 s=vec3(0.);float w=0.;for(int y=-3;y<=3;y++)for(int x=-3;x<=3;x++){vec2 o=vec2(x,y);float g=exp(-dot(o,o)/5.);s+=g*texture2D(m,vUv+o*1.35/vec2(${NX}.,${NY}.)).rgb;w+=g;}
    vec2 q=abs(vUv*2.-1.);float e=pow(q.x,4.)+pow(q.y,4.);if(e>1.)discard;gl_FragColor=vec4(s/w*k*(1.-smoothstep(.55,1.,e)),1.);
    #include <colorspace_fragment>
    }`,
    }),
  )
  bloom.renderOrder = 2
  const spill = new T.PointLight(0xffffff, 0, 0.6, 1.6)
  spill.position.set(0, 0.07, 0.27)
  h.add(spill)

  // ── Bust, with the head pivoting on the neck ──
  const root = new T.Group(),
    body = new T.Group(),
    head = new T.Group()
  const bodyPart = (g: T.BufferGeometry, m: T.Material) => {
    const o = new T.Mesh(g, m)
    o.castShadow = o.receiveShadow = true
    body.add(o)
  }
  const bodyTube = (pts: T.Vector3[], r: number, m: T.Material, closed = false) =>
    body.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts, closed), pts.length * 2, r, 8, closed), m))
  bodyPart(
    surface((u, v) => B((0.5 - u) * TAU, v), 96, 72),
    suit,
  )
  bodyTube(
    loop(80, (a) => B(a, 0.004)),
    0.0036,
    rubber,
    true,
  ) // collar edge
  bodyTube(
    loop(80, (a) => B(a, 0.205, 0.0002)),
    0.0009,
    rubber,
    true,
  ) // collar seam
  bodyTube(
    line(40, (k) => B(0, 0.01 + k * 0.95, 0.0002)),
    0.0012,
    rubber,
  ) // centre closure
  for (const s of [-1, 1]) {
    bodyPart(
      surface((u, v) => sleeve(s, (0.5 - u) * TAU, v), 48, 48),
      sleeveMat,
    )
    bodyTube(
      line(30, (k) => B(s * (0.42 + 0.5 * k ** 0.8), 0.215 + 0.36 * k, 0.0002)),
      0.0009,
      rubber,
    ) // yoke seams
  }
  head.position.y = -0.03
  h.position.y = 0.03
  head.add(h)
  root.add(body, head)
  scene.add(root)

  const lv = new Float32Array(NX),
    col = (c: string) => {
      const k = new T.Color(c)
      return [k.r, k.g, k.b].map((x) => 255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055))
    }
  const RAINBOW = ["#ff3b30", "#ff7a1a", "#ffd21f", "#49d65c", "#23b5ff", "#8a6bff"].map(col),
    EYE = col("#eaf2ff")
  const HI = ["X...X.XXXXX", "X...X...X..", "X...X...X..", "XXXXX...X..", "X...X...X..", "X...X...X..", "X...X.XXXXX"]
  // `level(u)` is how loud the voice is, 0 to 1, at each point across the visor
  function update(t: number, { mode, look, level }: Frame) {
    body.scale.z = 1 + 0.012 * Math.sin(t * 1.6)
    let sum = 0
    const blink = t % 4.3 < 0.13
    for (let i = 0; i < NX; i++) {
      const target = mode === "talk" ? level(i / (NX - 1)) : 0
      lv[i] += (target - lv[i]) * (target > lv[i] ? 0.5 : 0.16)
      for (let j = 0; j < NY; j++) {
        let a = 0,
          c = EYE
        const dy = Math.abs(j - NY / 2 + 0.5),
          o = (j * NX + i) * 4
        if (mode === "talk") {
          a = dy <= 0.6 + lv[i] * NY * 0.44 ? 1 : 0
          c = RAINBOW[Math.floor((i / NX) * 6)]
        } else if (mode === "hi") {
          const r = HI[Math.floor((NY - 5 - j) / 2)]
          a = NY - 5 - j >= 0 && r && r[Math.floor((i - (NX / 2 - 11)) / 2)] === "X" ? 1 : 0
        } else if (mode === "think") {
          const d = Math.abs(i - (Math.sin(t * 2.6) * 0.5 + 0.5) * (NX - 1))
          a = dy < 1.6 ? Math.max(0, 1 - d / 9) : 0
        } else
          for (const s of [-1, 1]) {
            const x = Math.abs(i - (NX / 2 - 0.5 + s * 8.5 + Math.round(look.x * 3))),
              y = Math.abs(j - (NY / 2 - 0.5 - Math.round(look.y * 1.5)))
            if (blink ? x < 3 && y < 0.6 : x < 2.1 && y < 4.1 && !(x > 1.4 && y > 2.9)) a = 1
          }
        for (let k = 0; k < 3; k++) px[o + k] = c[k] * a
        sum += a
      }
    }
    leds.needsUpdate = true
    spill.intensity = Math.min(0.32, (sum / (NX * NY)) * 0.9)
  }
  return { root, head, update }
}
