/** The dark hall with the steel ring, its round screen, the phone and the flying photo. Plain three.js: one call draws one moment. */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { HUB } from './story';
import type { Shot } from './story';

const BG = 0x0e0b0c;
/** The round screen inside the portal's recording: centre and radius as shares of the square picture. */
export const DISC = { x: 0.5, y: 0.5, r: 0.3765 };

const NOISE = /* glsl */ `
  float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }`;

/** The portal's own steel (portal/src/stage.ts), so the ring in the film is the ring on the wall. */
function ring(u: Record<string, THREE.IUniform>): THREE.Mesh {
  const profile: [number, number][] = [[0.992, 0], [0.992, 0.085], [1.006, 0.116], [1.014, 0.12], [1.213, 0.12], [1.222, 0.115], [1.235, 0.085], [1.235, -0.085], [1.222, -0.115], [1.213, -0.12], [1.014, -0.12], [1.006, -0.116], [0.992, -0.085], [0.992, 0]];
  const pts = profile.flatMap(([r, z], i) => (i === 0 || i === profile.length - 1 ? [new THREE.Vector2(r, z)] : [new THREE.Vector2(r, z), new THREE.Vector2(r + 1e-5, z)]));
  const geo = new THREE.LatheGeometry(pts, 256); geo.rotateX(Math.PI / 2);
  return new THREE.Mesh(geo, new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: u,
    vertexShader: `varying vec3 vP, vN, vW; void main(){ vP = position; vN = normal; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `${NOISE}
      uniform float walk, flash, dim; uniform sampler2D tex; uniform vec3 disc; varying vec3 vP, vN, vW; const float PI = 3.14159265;
      float cone(float a, float at, float w){ float d = abs(mod(a - at + PI, 2.*PI) - PI); return exp(-d*d/(w*w)); }
      vec3 room(float a){
        vec3 c = vec3(.060,.055,.052);
        c += vec3(.88,.60,.38)*cone(a, 2.26+walk*.10, .17); c += vec3(.22,.20,.19)*cone(a, 2.50+walk*.16, .34);
        c += vec3(.17,.16,.155)*cone(a, 1.30+walk*.14, .26); c += vec3(.62,.45,.31)*cone(a, .42+walk*.12, .19);
        c += vec3(.15,.14,.135)*cone(a, -.05+walk*.2, .22); c += vec3(.50,.45,.41)*cone(a, -.80+walk*.12, .17);
        c += vec3(.34,.26,.19)*cone(a, -1.55+walk*.16, .20); c += vec3(.55,.50,.46)*cone(a, -2.40+walk*.12, .18);
        c += vec3(.16,.15,.145)*cone(a, -3.0+walk*.18, .2); return c; }
      void main(){
        float r = length(vP.xy), a = atan(vP.y, vP.x), nz = abs(vN.z), turn = a * 5.;
        float hair = vnoise(vec2(r*1150., turn*3.))*.6 + vnoise(vec2(r*520.+40., turn*1.3+7.))*.4;
        hair = mix(.5, hair, clamp(1. - fwidth(r)*260., .35, 1.));
        // What the screen throws on the steel beside it.
        vec2 q = vec2(cos(a), sin(a)) * .82 * sign(vP.z + .0001) * vec2(1., sign(vP.z + .0001));
        vec3 spill = pow(textureLod(tex, disc.xy + q * disc.z, 6.).rgb, vec3(2.2));
        vec3 col;
        if (nz > .93) { col = room(a + (hair-.5)*.34) * (.78 + .44*hair); col *= .93 + .14*smoothstep(1.01,1.21,r); col *= .94 + .12*vnoise(vec2(a*9., r*14.)); col += spill * .16 * smoothstep(1.22, 1.0, r); }
        else if (nz > .2) { bool inner = r < 1.1; col = room(a + (inner ? 2.9 : .35)) * (inner ? .9 : 1.5) + (inner ? .02 : .1); if (inner) col += spill * .5; }
        else { col = r < 1.1 ? spill * .55 + .01 : vec3(.035) + room(a * 1. + vP.z * 2.) * .25; }
        col += flash * vec3(.42,.36,.30) * (.45 + .55*hair) * smoothstep(1.26,.98,r);
        gl_FragColor = vec4(col * dim, 1.);
        #include <colorspace_fragment>
      }`,
  }));
}

function screen(u: Record<string, THREE.IUniform>): THREE.Mesh {
  return new THREE.Mesh(new THREE.CircleGeometry(1, 128), new THREE.ShaderMaterial({
    uniforms: u,
    vertexShader: `varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tex; uniform vec3 disc; uniform float flash, dim, soft; varying vec2 vP;
      void main(){
        float r = length(vP);
        vec2 uv = disc.xy + vP * disc.z;
        vec3 c = soft > 0. ? textureLod(tex, uv, soft).rgb : texture2D(tex, uv).rgb;
        c += flash * .16 * vec3(1., .94, .88) * smoothstep(.2, 1., r);
        c *= 1. - .35 * smoothstep(.95, 1., r);
        gl_FragColor = vec4(c * dim, 1.);
      }`,
  }));
}

function rounded(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false); s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
  s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false); s.lineTo(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}

export class World {
  readonly renderer: THREE.WebGLRenderer;
  private readonly back = new THREE.Scene();
  private readonly front = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(32, 16 / 9, 0.005, 60);
  private readonly hub = new THREE.Group();
  private readonly mirror = new THREE.Group();
  private readonly tex: Record<'disc' | 'back' | 'phone' | 'card', THREE.Texture>;
  private readonly u;
  private readonly phone = new THREE.Group();
  private readonly card: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly glow: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly pool: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;

  constructor(canvas: HTMLCanvasElement, w: number, h: number) {
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' }));
    r.setPixelRatio(1); r.setSize(w, h, false); r.autoClear = false;
    const tex = (mips: boolean): THREE.Texture => { const t = new THREE.Texture(); t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = mips; t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.anisotropy = 8; return t; };
    this.tex = { disc: tex(true), back: tex(true), phone: tex(true), card: tex(true) };
    const d = { value: new THREE.Vector3(DISC.x, DISC.y, DISC.r) };
    const base = { disc: d, flash: { value: 0 }, walk: { value: 0 } };
    this.u = {
      ring: { ...base, tex: { value: this.tex.disc }, dim: { value: 1 } }, a: { ...base, tex: { value: this.tex.disc }, dim: { value: 1 }, soft: { value: 0 } }, b: { ...base, tex: { value: this.tex.back }, dim: { value: 1 }, soft: { value: 0 } },
      ringM: { ...base, tex: { value: this.tex.disc }, dim: { value: 0.34 } }, aM: { ...base, tex: { value: this.tex.disc }, dim: { value: 0.42 }, soft: { value: 3.2 } }, bM: { ...base, tex: { value: this.tex.back }, dim: { value: 0.42 }, soft: { value: 3.2 } },
    };
    const build = (into: THREE.Group, ru: Record<string, THREE.IUniform>, au: Record<string, THREE.IUniform>, bu: Record<string, THREE.IUniform>): void => {
      into.add(ring(ru)); const a = screen(au), b = screen(bu); b.rotation.y = Math.PI; a.position.z = 0.004; b.position.z = -0.004; into.add(a, b);
    };
    build(this.hub, this.u.ring, this.u.a, this.u.b); build(this.mirror, this.u.ringM, this.u.aM, this.u.bM);
    this.hub.position.set(...HUB);
    // Below the floor, upside down: the polished floor's picture of the ring.
    const under = new THREE.Group(); under.scale.y = -1; under.add(this.mirror); this.mirror.position.set(...HUB); this.mirror.traverse((o) => { if (o instanceof THREE.Mesh) (o.material as THREE.Material).side = THREE.DoubleSide; });
    this.back.add(this.hub, under);

    // Light in the air behind the ring and on the floor in front, in the colours the screen shows.
    const light = (frag: string, w: number, h: number): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> => new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: this.u.a,
      vertexShader: `varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `${NOISE} uniform sampler2D tex; uniform vec3 disc; uniform float flash; varying vec2 vP;
        vec3 at(vec2 p){ return textureLod(tex, disc.xy + p * disc.z, 8.).rgb; } void main(){ ${frag} gl_FragColor.rgb += (h21(gl_FragCoord.xy) - .5) / 255.; }`,
    }));
    this.glow = light(`float r = length(vP); vec2 d = normalize(vP + 1e-5) * .5; vec3 c = at(d); float k = exp(-max(0., r - 1.1) * 1.5) * smoothstep(5.8, 2.4, r); gl_FragColor = vec4(c * k * (.34 + flash * .8), 1.);`, 12, 12);
    this.glow.position.set(HUB[0], HUB[1], -0.5);
    this.pool = light(`float y = vP.y + 4.; float w = .9 + y * .34; float k = exp(-(vP.x*vP.x)/(w*w)) * exp(-y * .48) * smoothstep(0., .12, y); vec3 c = at(vec2(clamp(vP.x * .4, -.6, .6), -.55)); float grain = .86 + .28 * vnoise(vP * 34.); gl_FragColor = vec4(c * k * grain * (.46 + flash), 1.);`, 10, 8);
    this.pool.rotation.x = Math.PI / 2; this.pool.position.set(0, 0.002, 4.02); (this.pool.material as THREE.ShaderMaterial).side = THREE.DoubleSide;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `varying vec3 vW; void main(){ vec3 v = normalize(cameraPosition - vW); float f = pow(1. - abs(v.y), 3.); gl_FragColor = vec4(${[14, 11, 12].map((n) => (n / 255).toFixed(4)).join(',')}, 1. - .72 * f); }`,
    }));
    floor.rotation.x = -Math.PI / 2; floor.renderOrder = 5; this.pool.renderOrder = 6; this.glow.renderOrder = -5; this.back.add(floor, this.pool, this.glow);
    // The mirrored world is drawn first, the real one over it.
    under.traverse((o) => { o.renderOrder = -8; }); this.hub.traverse((o) => { o.renderOrder = 8; });

    // ── the phone ──
    const pm = new THREE.PMREMGenerator(r), env = pm.fromScene(new RoomEnvironment(), 0.03).texture;
    this.front.environment = env; this.front.environmentIntensity = 0.5;
    const H = 0.1, W = H * (1080 / 2340), B = 0.0021, R = 0.0082;
    const body = new THREE.Mesh(new THREE.ExtrudeGeometry(rounded(W + B * 2, H + B * 2, R + B), { depth: 0.0052, bevelEnabled: true, bevelThickness: 0.0011, bevelSize: 0.0011, bevelSegments: 6, curveSegments: 32 }), new THREE.MeshStandardMaterial({ color: 0x3a3437, metalness: 1, roughness: 0.28 }));
    body.position.z = -0.0063;
    const face = new THREE.Mesh(new THREE.ShapeGeometry(rounded(W + B * 1.7, H + B * 1.7, R + B * 0.85), 32), new THREE.MeshBasicMaterial({ color: 0x030203 })); face.position.z = 0.00006;
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.ShaderMaterial({
      transparent: true, uniforms: { tex: { value: this.tex.phone }, size: { value: new THREE.Vector2(W, H) }, rad: { value: R } },
      vertexShader: `varying vec2 vUv; varying vec3 vN, vV; void main(){ vUv = uv; vec4 m = modelViewMatrix * vec4(position, 1.); vN = normalMatrix * normal; vV = -m.xyz; gl_Position = projectionMatrix * m; }`,
      fragmentShader: `uniform sampler2D tex; uniform vec2 size; uniform float rad; varying vec2 vUv; varying vec3 vN, vV;
        void main(){ vec2 p = abs((vUv - .5) * size) - size * .5 + rad; float d = length(max(p, 0.)) + min(max(p.x, p.y), 0.) - rad; float aa = fwidth(d); float a = 1. - smoothstep(-aa, aa, d);
          vec3 c = texture2D(tex, vUv).rgb; vec3 n = normalize(vN), v = normalize(vV); float sheen = smoothstep(.16, .0, abs(dot(reflect(-v, n), normalize(vec3(-.55, .62, .56))) - .93 + (vUv.x - vUv.y) * .12)); c += sheen * .05;
          // the camera's eye
          float e = length((vUv - vec2(.5, .977)) * size); c = mix(vec3(.01), c, smoothstep(.00125, .00135, e));
          gl_FragColor = vec4(c, a); }`,
    }));
    glass.position.z = 0.0002; this.phone.add(body, face, glass);
    const key = new THREE.DirectionalLight(0xffc9a0, 2.4); key.position.set(-1, 1.4, 1); const rim = new THREE.DirectionalLight(0xffa0d1, 1.6); rim.position.set(1.5, 0.6, -0.8);
    this.front.add(this.phone, key, rim);

    this.card = new THREE.Mesh(new THREE.PlaneGeometry(1080 / 1920, 1, 1, 1), new THREE.ShaderMaterial({
      side: THREE.DoubleSide, transparent: true, uniforms: { tex: { value: this.tex.card } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `uniform sampler2D tex; varying vec2 vUv; void main(){ vec2 s = vec2(.5625, 1.); vec2 p = abs((vUv - .5) * s) - s * .5 + .05; float d = length(max(p, 0.)) + min(max(p.x, p.y), 0.) - .05; float aa = fwidth(d); vec2 uv = gl_FrontFacing ? vUv : vec2(1. - vUv.x, vUv.y); vec3 c = texture2D(tex, uv).rgb; c = mix(c, vec3(.97, .94, .95), smoothstep(-.014 - aa, -.014, d)); if (!gl_FrontFacing) c *= .55; gl_FragColor = vec4(c, 1. - smoothstep(-aa, aa, d)); }`,
    }));
    this.card.visible = false; this.front.add(this.card);
  }

  load(which: 'disc' | 'back' | 'phone' | 'card', img: ImageBitmap | null): void {
    if (!img) return;
    const t = this.tex[which];
    const old = t.image as ImageBitmap | undefined;
    if (old && (old.width !== img.width || old.height !== img.height)) t.dispose();
    t.image = img; t.flipY = false; t.needsUpdate = true;
  }

  /** Draws the hall, then the phone over it, each into its own picture so the hall can be blurred. */
  draw(s: Shot, layer: 'back' | 'front'): void {
    const c = this.camera, r = this.renderer;
    c.fov = s.fov; c.position.set(...s.cam); c.up.set(Math.sin(s.roll), Math.cos(s.roll), 0); c.lookAt(...s.look); c.updateProjectionMatrix();
    this.u.a.flash.value = s.flash; this.u.a.walk.value = s.cam[0] * 0.9;
    this.hub.rotation.y = this.mirror.rotation.y = s.spin * Math.PI;
    if (layer === 'back') { r.setClearColor(BG, 1); r.clear(); r.render(this.back, c); return; }
    r.setClearColor(0, 0); r.clear();
    this.phone.visible = s.phone.show; this.phone.position.set(...s.phone.at); this.phone.rotation.set(...s.phone.rot, 'YXZ');
    this.card.visible = !!s.card;
    if (s.card) { this.card.position.set(...s.card.at); this.card.rotation.set(...s.card.rot); this.card.scale.setScalar(s.card.h); }
    r.render(this.front, c);
  }
}
