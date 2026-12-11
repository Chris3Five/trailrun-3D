/* =====================================================================
   TrailRun 3D world, built on Three.js
   First-person view from the runner's eyes. Photo-textured terrain,
   asphalt road, HDR sky lighting, shadows and real 3D nature models.
   Uses globals from the main script: S, settings, elevAt, arrAt,
   ghostDist, clamp, hsh, rng, mk, log, sx, W, H, DPR, roundRect.
   ===================================================================== */
import * as THREE from 'three';
import { HDRLoader } from './vendor/three/examples/jsm/loaders/HDRLoader.js';
import { EffectComposer } from './vendor/three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from './vendor/three/examples/jsm/postprocessing/RenderPass.js';
import { OutputPass } from './vendor/three/examples/jsm/postprocessing/OutputPass.js';
import { UnrealBloomPass } from './vendor/three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { GTAOPass } from './vendor/three/examples/jsm/postprocessing/GTAOPass.js';

const TILE = 128, TN = 64, CELL = 40, CK = 1000000, SP = 2, PRE = 400, POST = 900, VEX = 1.2, CHUNK = 200;
const QUALITY = {
  high:{dpr:1.75, view:640, shadow:2048, trees:1, grass:1, grassDist:150, ao:true, bloom:true, msaa:4},
  balanced:{dpr:1.25, view:540, shadow:1024, trees:0.8, grass:0.6, grassDist:110, ao:false, bloom:true, msaa:4},
  low:{dpr:1, view:420, shadow:0, trees:0.55, grass:0.3, grassDist:70, ao:false, bloom:false, msaa:0},
};
// name, weight, scale, scale spread
const THEMES = {
  country:{sky:'day', sunAz:Math.PI*0.12, road:'yellow', roadW:3.3, hill:24, shape:'country', density:.5, forest:.3, houses:true, grass:1,
    tint:[[0.17, 0.34, 0.06], [0.26, 0.36, 0.08]], cliff:.9,
    trees:[['CommonTree_1', 3, 3.1, .5], ['CommonTree_2', 3, 3.0, .5], ['CommonTree_3', 2, 3.0, .5], ['CommonTree_4', 2, 3.2, .5], ['CommonTree_5', 2, 3.2, .5],
           ['BirchTree_1', 1.2, 2.6, .4], ['BirchTree_2', 1, 2.5, .4], ['PineTree_1', .8, 3.4, .5], ['PineTree_2', .8, 3.2, .5]],
    bushes:[['Bush_1', 2, 1.3, .5], ['Bush_2', 2, 1.4, .5], ['BushBerries_1', 1, 1.3, .4], ['Rock_Moss_1', 1, 1.6, .9], ['Rock_Moss_2', 1, 1.8, .9],
            ['TreeStump_Moss', .4, 1.1, .3], ['WoodLog_Moss', .3, 1.1, .3]],
    small:[['Flowers', 2, .55, .25], ['Grass', 3, .5, .3], ['Grass_2', 2, .45, .25], ['Plant_1', 1, .7, .3], ['Plant_3', .7, .6, .3]]},
  coast:{sky:'day', sunAz:Math.PI*0.62, road:'white', roadW:3.2, hill:6, shape:'coast', density:.28, forest:.06, sea:true, grass:.6,
    tint:[[0.34, 0.34, 0.14], [0.4, 0.36, 0.16]], meadow:0.35, sandAll:true, cliff:.9,
    trees:[['PalmTree_1', 3, 2.0, .35], ['PalmTree_2', 1.5, 2.2, .3], ['PalmTree_3', 3, 2.1, .35], ['PalmTree_4', 3, 2.2, .35]],
    bushes:[['Bush_1', 2, 1.1, .4], ['Bush_2', 2, 1.0, .4], ['Rock_1', 1, 1.8, 1], ['Rock_3', 1, 2.0, 1], ['Rock_5', 1, 2.2, 1], ['Rock_6', 1, 2.4, 1]],
    small:[['Grass_Short', 3, 1.0, .4], ['Grass', 1, .5, .3], ['Plant_4', 1, .6, .3]]},
  park:{sky:'day', sunAz:Math.PI*0.2, road:'gravel', roadW:1.9, hill:7, shape:'park', density:.42, forest:.18, lamps:true, grass:1,
    tint:[[0.16, 0.36, 0.06], [0.22, 0.38, 0.07]], cliff:.9,
    trees:[['CommonTree_1', 3, 3.3, .5], ['CommonTree_2', 2, 3.3, .5], ['Willow_1', 2, 3.0, .4], ['Willow_2', 1.5, 2.6, .4], ['Willow_3', 1, 3.0, .4],
           ['BirchTree_1', 1.5, 2.7, .4], ['BirchTree_3', 1.5, 2.6, .4]],
    bushes:[['Bush_1', 3, 1.4, .5], ['Bush_2', 2, 1.4, .5], ['BushBerries_2', 2, 1.4, .4], ['Rock_Moss_3', .6, 1.5, .8]],
    small:[['Flowers', 4, .6, .3], ['Grass', 2, .5, .3], ['Grass_2', 2, .45, .25], ['Plant_1', 1, .7, .3]]},
  alpine:{sky:'day', sunAz:Math.PI*0.3, road:'yellow', roadW:3.1, hill:30, shape:'alpine', density:.6, forest:.62, snowLine:85, grass:.7,
    tint:[[0.15, 0.27, 0.07], [0.22, 0.3, 0.09]], cliff:1,
    trees:[['PineTree_1', 3, 3.6, .5], ['PineTree_2', 3, 3.4, .5], ['PineTree_3', 3, 3.5, .5], ['PineTree_4', 2, 3.6, .5], ['PineTree_5', 2, 3.8, .5]],
    snowTrees:[['PineTree_Snow_1', 1, 3.4, .5], ['PineTree_Snow_2', 1, 3.3, .5], ['PineTree_Snow_3', 1, 3.4, .5]],
    bushes:[['Rock_1', 1, 2.2, 1.2], ['Rock_2', 1, 2.5, 1.2], ['Rock_4', 1, 2.4, 1.2], ['Rock_7', 1, 2.2, 1.2], ['TreeStump', .4, 1.1, .3], ['WoodLog', .3, 1.1, .3]],
    small:[['Grass_Short', 3, 1.0, .4], ['Plant_2', .5, .5, .2], ['Grass', 1, .45, .25]]},
};

const W3 = {ready:false, failed:false, tiles:new Map(), chunks:new Map(), key:null, camH:null, models:{}, tex:{}, sky:{}, time:{value:0}, beacons:[]};
window.TR3 = {get ready(){ return W3.ready; }, get failed(){ return W3.failed; }, get path(){ return W3.path; }, render, progress:0};

/* ---------------- helpers ---------------- */
const sstep = (a, b, x) => { const t = clamp((x - a)/(b - a), 0, 1); return t*t*(3 - 2*t); };
function vn2(x, z){
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, ux = fx*fx*(3 - 2*fx), uz = fz*fz*(3 - 2*fz);
  const h = (a, b) => hsh(Math.imul(a, 374761393) ^ Math.imul(b, 668265263));
  return (h(ix, iz)*(1 - ux) + h(ix + 1, iz)*ux)*(1 - uz) + (h(ix, iz + 1)*(1 - ux) + h(ix + 1, iz + 1)*ux)*uz;
}
const fbm2 = (x, z) => (vn2(x, z)*0.5 + vn2(x*2.03 + 5.2, z*2.03 + 1.3)*0.25 + vn2(x*4.1 + 9.1, z*4.1 + 3.7)*0.125)/0.875;
const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
function pickW(list, u){ let t = 0; for (const e of list) t += e[1]; let x = u*t; for (const e of list){ if ((x -= e[1]) <= 0) return e; } return list[0]; }
function setLoading(p, txt){ window.TR3.progress = p; const el = document.getElementById('loading'); if (el) el.textContent = txt || `Building the 3D world… ${Math.round(p*100)}%`; }

/* ---------------- loading ---------------- */
async function loadAll(){
  const renderer = W3.renderer, maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const tl = new THREE.TextureLoader(), jobs = [];
  let done = 0; const total = 15 + 2 + 2;
  const tick = () => setLoading(++done/total);
  const tex = (url, srgb) => tl.loadAsync(url).then(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = maxAniso;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace; tick(); return t; });
  for (const m of ['ground', 'cliff', 'sand', 'asphalt', 'bark']){
    W3.tex[m] = {};
    jobs.push(tex(`assets/tex/${m}_diff.jpg`, true).then(t => W3.tex[m].d = t));
    jobs.push(tex(`assets/tex/${m}_nor.jpg`, false).then(t => W3.tex[m].n = t));
    jobs.push(tex(`assets/tex/${m}_rough.jpg`, false).then(t => W3.tex[m].r = t));
  }
  jobs.push(fetch('assets/sky/sky.json').then(r => r.json()).then(j => { W3.skyInfo = j; tick(); }));
  const hdr = new HDRLoader();
  for (const k of ['day', 'soft']) jobs.push(hdr.loadAsync(`assets/sky/sky_${k}.hdr`).then(t => { t.mapping = THREE.EquirectangularReflectionMapping; W3.sky[k] = {tex:t}; tick(); }));
  jobs.push(Promise.all([fetch('assets/models/nature.json').then(r => r.json()), fetch('assets/models/nature.bin').then(r => r.arrayBuffer())]).then(([idx, buf]) => {
    for (const [name, m] of Object.entries(idx)){
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(buf, m.pos, m.verts*3), 3));
      g.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(new Int8Array(buf, m.nor, m.verts*4), 4), 3, 0, true));
      const cb = new THREE.InterleavedBuffer(new Uint8Array(buf, m.col, m.verts*4), 4);
      g.setAttribute('color', new THREE.InterleavedBufferAttribute(cb, 3, 0, true));
      g.setAttribute('aFlex', new THREE.InterleavedBufferAttribute(cb, 1, 3, true));
      g.computeBoundingSphere(); W3.models[name] = {geo:g, h:m.height, r:m.radius}; }
    tick(); }));
  await Promise.all(jobs);
  const pm = new THREE.PMREMGenerator(renderer);
  for (const k of ['day', 'soft']){ const lit = sunless(W3.sky[k].tex, k === 'day' ? 6 : 4); W3.sky[k].env = pm.fromEquirectangular(lit).texture; lit.dispose(); }
  pm.dispose();
}

// The sun is a separate shadow-casting light, so it is clipped out of the sky copy used for ambient lighting.
function sunless(tex, maxV){
  const src = tex.image, d = src.data, out = new d.constructor(d.length), half = d instanceof Uint16Array;
  const F = half ? THREE.DataUtils.fromHalfFloat : (v => v), T = half ? THREE.DataUtils.toHalfFloat : (v => v);
  for (let i = 0; i < d.length; i += 4){ const r = F(d[i]), g = F(d[i+1]), b = F(d[i+2]), m = Math.max(r, g, b), k = m > maxV ? maxV/m : 1;
    out[i] = k < 1 ? T(r*k) : d[i]; out[i+1] = k < 1 ? T(g*k) : d[i+1]; out[i+2] = k < 1 ? T(b*k) : d[i+2]; out[i+3] = d[i+3]; }
  const t = new THREE.DataTexture(out, src.width, src.height, tex.format, tex.type);
  t.mapping = THREE.EquirectangularReflectionMapping; t.flipY = tex.flipY; t.colorSpace = tex.colorSpace; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

/* ---------------- materials ---------------- */
function windify(mat, flexAttr){
  mat.onBeforeCompile = sh => {
    sh.uniforms.uTime = W3.time;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      uniform float uTime; ${flexAttr ? 'attribute float aFlex;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      { float fx = ${flexAttr ? 'aFlex' : 'uv.y'};
        vec3 ip = vec3(0.0);
        #ifdef USE_INSTANCING
          ip = instanceMatrix[3].xyz;
        #endif
        float ph = uTime*1.3 + ip.x*0.21 + ip.z*0.17;
        transformed.x += sin(ph)*0.05*fx*position.y; transformed.z += cos(ph*0.83)*0.04*fx*position.y; }`);
  };
  return mat;
}
function makeTerrainMaterial(){
  const T = W3.tex, m = new THREE.MeshStandardMaterial({roughness:1, metalness:0});
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, {tGD:{value:T.ground.d}, tGN:{value:T.ground.n}, tGR:{value:T.ground.r},
      tCD:{value:T.cliff.d}, tCN:{value:T.cliff.n}, tCR:{value:T.cliff.r}, tSD:{value:T.sand.d}, tSN:{value:T.sand.n}, tSR:{value:T.sand.r}});
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 aSplat; attribute vec3 aTint; varying vec4 vSplat; varying vec3 vTint; varying vec3 vWPos; varying vec3 vWNor;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vSplat = aSplat; vTint = aTint; vWPos = (modelMatrix*vec4(position, 1.0)).xyz; vWNor = normalize(mat3(modelMatrix)*normal);`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2D tGD, tGN, tGR, tCD, tCN, tCR, tSD, tSN, tSR;
      varying vec4 vSplat; varying vec3 vTint; varying vec3 vWPos; varying vec3 vWNor;
      vec3 tNormW; float tRough;
      vec3 nm(sampler2D t, vec2 uv){ return texture2D(t, uv).xyz*2.0 - 1.0; }`)
      .replace('#include <map_fragment>', `
      vec3 nW = normalize(vWNor);
      vec2 uvA = vec2(vWPos.x, -vWPos.z)*0.21, uvB = vec2(vWPos.x, -vWPos.z)*0.043 + 0.37;
      float macro = texture2D(tGD, vWPos.xz*0.0047).g;
      vec3 gTex = mix(texture2D(tGD, uvA).rgb, texture2D(tGD, uvB).rgb, 0.4)*(0.8 + 0.45*macro);
      float lum = dot(gTex, vec3(0.299, 0.587, 0.114));
      vec3 alb = mix(gTex, vTint*(0.4 + 3.0*lum), vSplat.w);   // meadow: recolour the forest floor as grass, keeping its detail
      vec3 tn = normalize(mix(nm(tGN, uvA), nm(tGN, uvB), 0.4));
      float rough = texture2D(tGR, uvA).r;
      if (vSplat.y > 0.01){
        vec2 uvS = vec2(vWPos.x, -vWPos.z)*0.24, uvS2 = uvS*0.19 + 0.5;
        vec3 sA = mix(texture2D(tSD, uvS).rgb, texture2D(tSD, uvS2).rgb, 0.35);
        alb = mix(alb, sA, vSplat.y); tn = normalize(mix(tn, nm(tSN, uvS), vSplat.y)); rough = mix(rough, texture2D(tSR, uvS).r, vSplat.y);
      }
      if (vSplat.z > 0.01){ alb = mix(alb, vec3(0.86, 0.89, 0.94), vSplat.z); rough = mix(rough, 0.55, vSplat.z); tn = normalize(mix(tn, vec3(0.0, 0.0, 1.0), vSplat.z*0.7)); }
      vec3 Tg = normalize(vec3(1.0, 0.0, 0.0) - nW*nW.x), Bg = normalize(vec3(0.0, 0.0, -1.0) + nW*nW.z);
      vec3 pW = normalize(Tg*tn.x + Bg*tn.y + nW*tn.z);
      if (vSplat.x > 0.01){
        vec3 bw = pow(abs(nW), vec3(4.0)); bw /= (bw.x + bw.y + bw.z);
        vec2 uX = vWPos.zy*0.17, uY = vWPos.xz*0.17, uZ = vWPos.xy*0.17;
        vec3 cA = texture2D(tCD, uX).rgb*bw.x + texture2D(tCD, uY).rgb*bw.y + texture2D(tCD, uZ).rgb*bw.z;
        float cR = texture2D(tCR, uX).r*bw.x + texture2D(tCR, uY).r*bw.y + texture2D(tCR, uZ).r*bw.z;
        vec3 nX = nm(tCN, uX), nY = nm(tCN, uY), nZ = nm(tCN, uZ);
        vec3 cN = normalize(vec3(0.0, nX.y, nX.x)*bw.x + vec3(nY.x, 0.0, nY.y)*bw.y + vec3(nZ.x, nZ.y, 0.0)*bw.z + nW);
        alb = mix(alb, cA*vec3(0.82, 0.8, 0.77), vSplat.x); rough = mix(rough, cR, vSplat.x); pW = normalize(mix(pW, cN, vSplat.x));
      }
      diffuseColor.rgb *= alb; tNormW = pW; tRough = rough;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness*tRough;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix*vec4(tNormW, 0.0)).xyz);');
  };
  return m;
}
function makeMaterials(){
  const T = W3.tex, M = {};
  M.terrain = makeTerrainMaterial();
  const asph = (k, rep) => { const t = T[k]; return {map:t.d, normalMap:t.n, roughnessMap:t.r}; };
  M.asphalt = new THREE.MeshStandardMaterial({...asph('asphalt'), color:0x9a9aa0, roughness:1, metalness:0, normalScale:new THREE.Vector2(1, 1)});
  M.gravel = new THREE.MeshStandardMaterial({...asph('sand'), color:0xb7ab98, roughness:1, metalness:0});
  M.shoulder = new THREE.MeshStandardMaterial({...asph('sand'), color:0x8d8170, roughness:1, metalness:0});
  for (const k of ['asphalt', 'gravel', 'shoulder']){ M[k].polygonOffset = true; M[k].polygonOffsetFactor = -1; M[k].polygonOffsetUnits = -2; }
  M.lines = new THREE.MeshStandardMaterial({vertexColors:true, roughness:0.55, metalness:0, polygonOffset:true, polygonOffsetFactor:-2, polygonOffsetUnits:-4});
  M.nature = windify(new THREE.MeshStandardMaterial({vertexColors:true, roughness:0.88, metalness:0}), true);
  // grass cards
  const c = mk(256, 256), g = c.getContext('2d'), R = rng(9);
  for (let i = 0; i < 46; i++){
    const x = 14 + R()*228, h = 70 + R()*180, w = 2.2 + R()*2.6, lean = (R() - 0.5)*80, l = 0.6 + R()*0.4;
    const gr = g.createLinearGradient(0, 256, 0, 256 - h);
    gr.addColorStop(0, `rgb(${(70*l)|0},${(96*l)|0},${(34*l)|0})`); gr.addColorStop(1, `rgb(${(150*l)|0},${(178*l)|0},${(84*l)|0})`);
    g.fillStyle = gr; g.beginPath(); g.moveTo(x - w, 256);
    g.quadraticCurveTo(x - w*0.3 + lean*0.35, 256 - h*0.55, x + lean, 256 - h);
    g.quadraticCurveTo(x + w*0.3 + lean*0.35, 256 - h*0.55, x + w, 256); g.closePath(); g.fill(); }
  const gt = new THREE.CanvasTexture(c); gt.colorSpace = THREE.SRGBColorSpace;
  M.grass = windify(new THREE.MeshStandardMaterial({map:gt, alphaTest:0.5, side:THREE.DoubleSide, roughness:0.95, metalness:0}), false);
  // water normals (tileable sum of waves)
  const N = 256, wd = new Uint8Array(N*N*4), hgt = (x, y) => { let s = 0; for (let k = 0; k < 7; k++){ const a = hsh(k*31)*Math.PI*2, f = (1 + k)*Math.PI*2/N*(1 + (k % 3));
      const kx = Math.round(Math.cos(a)*(k + 2)), ky = Math.round(Math.sin(a)*(k + 2)); s += Math.sin((kx*x + ky*y)*Math.PI*2/N + k)/(k + 1); } return s; };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++){ const dx = hgt(x + 1, y) - hgt(x - 1, y), dy = hgt(x, y + 1) - hgt(x, y - 1), l = Math.hypot(dx, dy, 2), o = (y*N + x)*4;
    wd[o] = (-dx/l*0.5 + 0.5)*255; wd[o + 1] = (-dy/l*0.5 + 0.5)*255; wd[o + 2] = (2/l*0.5 + 0.5)*255; wd[o + 3] = 255; }
  const wt = new THREE.DataTexture(wd, N, N); wt.wrapS = wt.wrapT = THREE.RepeatWrapping; wt.generateMipmaps = true; wt.minFilter = THREE.LinearMipmapLinearFilter; wt.needsUpdate = true;
  M.waterNormal = wt;
  M.water = new THREE.MeshStandardMaterial({color:0x0c3a50, roughness:0.06, metalness:0.0, normalMap:wt, normalScale:new THREE.Vector2(0.45, 0.45)});
  M.post = new THREE.MeshStandardMaterial({color:0x5a5d62, roughness:0.6, metalness:0.3});
  M.wall = new THREE.MeshStandardMaterial({color:0xe9e2d2, roughness:0.85}); M.roof = new THREE.MeshStandardMaterial({color:0x8c3324, roughness:0.75});
  M.trim = new THREE.MeshStandardMaterial({color:0x4b5866, roughness:0.4, metalness:0.1});
  M.lampHead = new THREE.MeshStandardMaterial({color:0xfff2c8, emissive:0xffe2a0, emissiveIntensity:0.6});
  W3.M = M;
  // shared geometry
  const gg = new THREE.BufferGeometry(), gp = [], gu = [], gn = [], gi = [];
  for (let k = 0; k < 3; k++){ const a = k/3*Math.PI, dx = Math.cos(a)*0.4, dz = Math.sin(a)*0.4, b = gp.length/3;
    gp.push(-dx, 0, -dz, dx, 0, dz, dx, 0.55, dz, -dx, 0.55, -dz); gu.push(0, 0, 1, 0, 1, 1, 0, 1); gn.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0); gi.push(b, b + 1, b + 2, b, b + 2, b + 3); }
  gg.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3)); gg.setAttribute('uv', new THREE.Float32BufferAttribute(gu, 2));
  gg.setAttribute('normal', new THREE.Float32BufferAttribute(gn, 3)); gg.setIndex(gi);
  W3.grassGeo = gg;
  W3.houseGeo = makeHouseGeo();
  W3.poleGeo = new THREE.CylinderGeometry(0.07, 0.09, 4.6, 8).translate(0, 2.3, 0);
  W3.lampGeo = new THREE.BoxGeometry(0.34, 0.16, 0.5).translate(0, 4.55, 0.35);
  W3.signPost = new THREE.CylinderGeometry(0.05, 0.05, 2.6, 8).translate(0, 1.3, 0);
  W3.archPost = new THREE.CylinderGeometry(0.14, 0.16, 4.8, 12).translate(0, 2.4, 0);
}
function makeHouseGeo(){
  // walls, roof and trim combined into one geometry with three material groups
  const parts = [[new THREE.BoxGeometry(8, 4.2, 6).translate(0, 2.1, 0), 0]];
  const roof = new THREE.BufferGeometry(), rp = [];
  const q = (a, b, c, d) => rp.push(...a, ...b, ...c, ...a, ...c, ...d);
  q([-4.4, 4.0, 3.4], [4.4, 4.0, 3.4], [4.4, 6.7, 0], [-4.4, 6.7, 0]); q([4.4, 4.0, -3.4], [-4.4, 4.0, -3.4], [-4.4, 6.7, 0], [4.4, 6.7, 0]);
  rp.push(-4, 4.2, 3, -4, 6.6, 0, -4, 4.2, -3, 4, 4.2, -3, 4, 6.6, 0, 4, 4.2, 3);
  roof.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3)); roof.computeVertexNormals();
  parts.push([roof, 1]);
  parts.push([new THREE.BoxGeometry(1.1, 2.1, 0.1).translate(0, 1.05, 3.02), 2]);
  for (const x of [-2.4, 2.4]) parts.push([new THREE.BoxGeometry(1.3, 1.1, 0.08).translate(x, 2.7, 3.02), 2]);
  parts.push([new THREE.BoxGeometry(0.7, 2, 0.7).translate(2.1, 6.2, -0.9), 1]);
  const out = new THREE.BufferGeometry(), P = [], N = [];
  let start = 0;
  for (const [g0, mi] of parts){ const g = g0.index ? g0.toNonIndexed() : g0; const p = g.attributes.position.array, n = g.attributes.normal.array;
    P.push(...p); N.push(...n); out.addGroup(start, p.length/3, mi); start += p.length/3; }
  out.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  out.computeBoundingSphere();
  return out;
}

/* ---------------- route path ---------------- */
// Imported tracks are laid out from their real map positions. Where a course comes back along the same road
// (an out-and-back), the return leg is laid beside the outbound leg as the other carriageway, keeping left.
function realPath(r, nr, X, Y, Z, Hd, npre){
  const xy = r.xy, m = xy.length/2, st = r.step, RW = W3.th.roadW, off = 2*RW + 1.9;
  const px = new Float32Array(nr), pz = new Float32Array(nr);
  for (let i = 0; i < nr; i++){ const f = Math.min(i*SP/st, m - 1.001), a = Math.floor(f), u = f - a;
    px[i] = xy[2*a] + (xy[2*a + 2] - xy[2*a])*u; pz[i] = xy[2*a + 1] + (xy[2*a + 3] - xy[2*a + 1])*u; }
  const sm = (a, rad) => { const o = new Float32Array(a.length); let acc = 0, lo = 0, hi = -1;
    for (let i = 0; i < a.length; i++){ const L = Math.max(0, i - rad), H = Math.min(a.length - 1, i + rad);
      while (hi < H) acc += a[++hi]; while (lo < L) acc -= a[lo++]; o[i] = acc/(hi - lo + 1); } return o; };
  const sx = sm(px, 4), sz = sm(pz, 4), tx = new Float32Array(nr), tz = new Float32Array(nr);
  for (let i = 0; i < nr; i++){ const a = Math.max(0, i - 3), b = Math.min(nr - 1, i + 3), dx = sx[b] - sx[a], dz = sz[b] - sz[a], l = Math.hypot(dx, dz) || 1; tx[i] = dx/l; tz[i] = dz/l; }
  const G = 30, grid = new Map(), key = (x, z) => Math.floor(x/G)*CK + Math.floor(z/G);
  const dX = new Float32Array(nr), dZ = new Float32Array(nr), dY = new Float32Array(nr), hit = new Uint8Array(nr);
  const y0 = new Float32Array(nr); for (let i = 0; i < nr; i++) y0[i] = elevAt(i*SP)*VEX;
  for (let i = 0; i < nr; i++){
    const j0 = i - 40; if (j0 > 0){ const k = key(sx[j0], sz[j0]); let L = grid.get(k); if (!L) grid.set(k, L = []); L.push(j0); }
    let best = 30*30, bj = -1; const cx = Math.floor(sx[i]/G), cz = Math.floor(sz[i]/G);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++){ const L = grid.get((cx + a)*CK + cz + b); if (!L) continue;
      for (const j of L){ if (tx[i]*tx[j] + tz[i]*tz[j] > -0.7) continue; const d2 = (sx[j] - sx[i])**2 + (sz[j] - sz[i])**2; if (d2 < best){ best = d2; bj = j; } } }
    if (bj < 0) continue;
    const ox = sx[bj] + dX[bj], oz = sz[bj] + dZ[bj];   // where that earlier leg was laid
    hit[i] = 1; dX[i] = ox + tz[i]*off - sx[i]; dZ[i] = oz - tx[i]*off - sz[i]; dY[i] = (y0[bj] + dY[bj]) - y0[i];
  }
  // ease the shift in and out where the two legs join and split
  const w = sm(Float32Array.from(hit), 40), fx = sm(dX, 40), fz = sm(dZ, 40), fy = sm(dY, 40);
  for (let i = 0; i < nr; i++){ const k = hit[i] ? 1 : 0, q = k ? 1 : w[i];
    const ddx = k ? dX[i]*0.6 + fx[i]*0.4/Math.max(w[i], 0.05) : fx[i], ddz = k ? dZ[i]*0.6 + fz[i]*0.4/Math.max(w[i], 0.05) : fz[i];
    X[npre + i] = sx[i] + ddx*(k ? 1 : Math.min(1, q*2)); Z[npre + i] = sz[i] + ddz*(k ? 1 : Math.min(1, q*2)); Y[npre + i] = y0[i] + (k ? dY[i] : fy[i]); }
  const fX = sm(X.subarray(npre, npre + nr), 5), fZ = sm(Z.subarray(npre, npre + nr), 5);
  for (let i = 0; i < nr; i++){ X[npre + i] = fX[i]; Z[npre + i] = fZ[i]; }
  let prev = 0;
  for (let i = 0; i < nr; i++){ const a = Math.max(0, i - 2), b = Math.min(nr - 1, i + 2); let h = Math.atan2(X[npre + b] - X[npre + a], Z[npre + b] - Z[npre + a]);
    if (i){ while (h - prev > Math.PI) h -= 2*Math.PI; while (h - prev < -Math.PI) h += 2*Math.PI; } Hd[npre + i] = prev = h; }
  const hs = sm(Hd.subarray(npre, npre + nr), 3); for (let i = 0; i < nr; i++) Hd[npre + i] = hs[i];
}
function buildPath(r){
  const nr = Math.floor(r.length/SP) + 1, npre = PRE/SP, npost = POST/SP, n = npre + nr + npost;
  const X = new Float32Array(n), Y = new Float32Array(n), Z = new Float32Array(n), Hd = new Float32Array(n);
  let x = 0, z = 0, h = 0, sumY = 0, minY = Infinity, maxY = -Infinity;
  if (r.xy && r.xy.length >= 4){ realPath(r, nr, X, Y, Z, Hd, npre);
    for (let i = 0; i < nr; i++){ const y = Y[npre + i]; sumY += y; minY = Math.min(minY, y); maxY = Math.max(maxY, y); } }
  else for (let i = 0; i < nr; i++){ const k = npre + i, d = i*SP; X[k] = x; Z[k] = z; Y[k] = elevAt(d)*VEX; Hd[k] = h; sumY += Y[k]; minY = Math.min(minY, Y[k]); maxY = Math.max(maxY, Y[k]);
    h -= arrAt(r.curv, d + SP/2)*SP; x += Math.sin(h)*SP; z += Math.cos(h)*SP; }
  const h0 = Hd[npre]; for (let i = 1; i <= npre; i++){ const k = npre - i; X[k] = X[npre] - Math.sin(h0)*SP*i; Z[k] = Z[npre] - Math.cos(h0)*SP*i; Y[k] = Y[npre]; Hd[k] = h0; }
  const ke = npre + nr - 1, he = Hd[ke]; for (let i = 1; i <= npost; i++){ const k = ke + i; X[k] = X[ke] + Math.sin(he)*SP*i; Z[k] = Z[ke] + Math.cos(he)*SP*i; Y[k] = Y[ke]; Hd[k] = he; }
  const tmp = new Map(); let bx0 = Infinity, bx1 = -Infinity, bz0 = Infinity, bz1 = -Infinity;
  for (let k = 0; k < n - 1; k++){
    bx0 = Math.min(bx0, X[k]); bx1 = Math.max(bx1, X[k]); bz0 = Math.min(bz0, Z[k]); bz1 = Math.max(bz1, Z[k]);
    const a0 = Math.floor(Math.min(X[k], X[k+1])/CELL), a1 = Math.floor(Math.max(X[k], X[k+1])/CELL), b0 = Math.floor(Math.min(Z[k], Z[k+1])/CELL), b1 = Math.floor(Math.max(Z[k], Z[k+1])/CELL);
    for (let a = a0; a <= a1; a++) for (let b = b0; b <= b1; b++){ const key = a*CK + b; let L = tmp.get(key); if (!L) tmp.set(key, L = []); L.push(k); } }
  const cells = new Map(); for (const [k, L] of tmp) cells.set(k, Int32Array.from(L));
  return {X, Y, Z, H:Hd, n, npre, cells, meanY:sumY/nr, minY, maxY, box:[bx0, bx1, bz0, bz1]};
}
function pathAt(d){ const P = W3.path; const f = clamp(d/SP + P.npre, 0, P.n - 1.001), i = Math.floor(f), u = f - i;
  return {x:P.X[i] + (P.X[i+1] - P.X[i])*u, y:P.Y[i] + (P.Y[i+1] - P.Y[i])*u, z:P.Z[i] + (P.Z[i+1] - P.Z[i])*u, h:P.H[i] + (P.H[i+1] - P.H[i])*u}; }
function pathPos(d, lat){ const p = pathAt(d); return {x:p.x - Math.cos(p.h)*lat, y:p.y, z:p.z + Math.sin(p.h)*lat, h:p.h}; }
const NR = {best:0, k:-1, u:0, x:0, z:0, lists:[]};
function nrVisit(L){ const P = W3.path, X = P.X, Z = P.Z; NR.lists.push(L);
  for (let m = 0; m < L.length; m++){ const k = L[m], ax = X[k], az = Z[k], dx = X[k+1] - ax, dz = Z[k+1] - az, ll = dx*dx + dz*dz || 1;
    let u = ((NR.x - ax)*dx + (NR.z - az)*dz)/ll; u = u < 0 ? 0 : u > 1 ? 1 : u;
    const ex = ax + dx*u - NR.x, ez = az + dz*u - NR.z, d2 = ex*ex + ez*ez; if (d2 < NR.best){ NR.best = d2; NR.k = k; NR.u = u; } } }
function nearestRoad(x, z){
  const P = W3.path, cells = P.cells, cx = Math.floor(x/CELL), cz = Math.floor(z/CELL);
  NR.best = 1e18; NR.k = -1; NR.x = x; NR.z = z; NR.lists.length = 0;
  for (let ring = 0; ring <= 6; ring++){
    if (ring === 0){ const L = cells.get(cx*CK + cz); if (L) nrVisit(L); }
    else { for (let i = -ring; i <= ring; i++){ let L = cells.get((cx + i)*CK + cz - ring); if (L) nrVisit(L); L = cells.get((cx + i)*CK + cz + ring); if (L) nrVisit(L); }
      for (let j = -ring + 1; j <= ring - 1; j++){ let L = cells.get((cx - ring)*CK + cz + j); if (L) nrVisit(L); L = cells.get((cx + ring)*CK + cz + j); if (L) nrVisit(L); } }
    if (NR.k >= 0 && NR.best <= ring*CELL*ring*CELL) break;
  }
  if (NR.k < 0) return null;
  const k = NR.k, u = NR.u, h = P.H[k] + (P.H[k+1] - P.H[k])*u, px = P.X[k] + (P.X[k+1] - P.X[k])*u, pz = P.Z[k] + (P.Z[k+1] - P.Z[k])*u;
  const dist = Math.sqrt(NR.best); let y = P.Y[k] + (P.Y[k+1] - P.Y[k])*u;
  // where a looping route passes near another part of itself, blend the two road heights so the ground slopes between them
  let b2 = 1e18, y2 = 0;
  for (const L of NR.lists) for (let m = 0; m < L.length; m++){ const j = L[m]; if (Math.abs(j - k) < 150) continue;
    const ax = P.X[j], az = P.Z[j], dx = P.X[j+1] - ax, dz = P.Z[j+1] - az, ll = dx*dx + dz*dz || 1;
    let w = ((x - ax)*dx + (z - az)*dz)/ll; w = w < 0 ? 0 : w > 1 ? 1 : w;
    const ex = ax + dx*w - x, ez = az + dz*w - z, d2 = ex*ex + ez*ez; if (d2 < b2){ b2 = d2; y2 = P.Y[j] + (P.Y[j+1] - P.Y[j])*w; } }
  if (b2 < 250*250){ const w1 = 1/Math.pow(Math.max(dist, 0.5), 3), w2 = 1/Math.pow(Math.sqrt(b2), 3); y = (y*w1 + y2*w2)/(w1 + w2); }
  return {dist, side:((x - px)*(-Math.cos(h)) + (z - pz)*Math.sin(h)) >= 0 ? 1 : -1, y, d:(k - P.npre + u)*SP, h};
}
function tileNearRoad(tx, tz){
  const m = 200, a0 = Math.floor((tx*TILE - m)/CELL), a1 = Math.floor((tx*TILE + TILE + m)/CELL), b0 = Math.floor((tz*TILE - m)/CELL), b1 = Math.floor((tz*TILE + TILE + m)/CELL);
  for (let a = a0; a <= a1; a++) for (let b = b0; b <= b1; b++) if (W3.path.cells.has(a*CK + b)) return true;
  return false;
}
function coarseSide(x, z){ const P = W3.path; let best = 1e18, bk = 0;
  for (let k = 0; k < P.n; k += 5){ const dx = P.X[k] - x, dz = P.Z[k] - z, d2 = dx*dx + dz*dz; if (d2 < best){ best = d2; bk = k; } }
  const h = P.H[bk]; return ((x - P.X[bk])*(-Math.cos(h)) + (z - P.Z[bk])*Math.sin(h)) >= 0 ? 1 : -1; }
function terrainH(x, z, q, farSide){
  const th = W3.th, RW = th.roadW, P = W3.path;
  const dist = q ? q.dist : 999, side = q ? q.side : farSide, ry = q ? q.y : P.meanY;
  const base = ry + (P.meanY - ry)*sstep(60, 150, dist);
  let hills = th.hill*(fbm2(x*0.0055 + 11, z*0.0055 + 7) - 0.45)*2*sstep(10, 120, dist);
  const e = Math.max(0, dist - (RW + 4));
  let shape = 0;
  if (th.shape === 'alpine') shape = side < 0 ? Math.min(e*0.65, 95) : -Math.min(e*0.45, 55);
  else if (th.shape === 'coast'){ if (side > 0){ hills *= 0.1; shape = ((W3.sea - 3) - base)*sstep(RW + 6, RW + 34, dist); } else shape = sstep(RW + 6, RW + 40, dist)*3; }
  else if (th.shape === 'country') shape = (fbm2(x*0.02, z*0.02) - 0.5)*4*sstep(RW + 3, RW + 15, dist);
  const natural = base + hills + shape + (fbm2(x*0.05, z*0.05) - 0.5)*1.2*sstep(RW + 4, RW + 20, dist);
  return ry - 0.08 + (natural - (ry - 0.08))*sstep(RW + 2.2, RW + 20, dist);
}
function groundAt(x, z){ const q = nearestRoad(x, z); return terrainH(x, z, q, q ? q.side : 1); }

/* ---------------- terrain tiles ---------------- */
function instanced(geo, mat, arr, shadow){
  const n = arr.length/8; if (!n) return null;
  const im = new THREE.InstancedMesh(geo, mat, n), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color(), up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < n; i++){ const o = i*8; p.set(arr[o], arr[o+1], arr[o+2]); q.setFromAxisAngle(up, arr[o+3]); s.setScalar(arr[o+4]);
    m4.compose(p, q, s); im.setMatrixAt(i, m4); c.setRGB(arr[o+5], arr[o+6], arr[o+7]); im.setColorAt(i, c); }
  im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
  im.computeBoundingSphere(); im.castShadow = !!shadow; im.receiveShadow = true;
  return im;
}
function genTile(tx, tz, Q){
  const th = W3.th, RW = th.roadW, N = TN, st = TILE/N, x0 = tx*TILE, z0 = tz*TILE, M = N + 3;
  const near = tileNearRoad(tx, tz), farSide = near ? 1 : coarseSide(x0 + TILE/2, z0 + TILE/2);
  const Hh = new Float32Array(M*M), D = new Float32Array(M*M), SD = new Int8Array(M*M);
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++){
    const x = x0 + (i - 1)*st, z = z0 + (j - 1)*st, q = near ? nearestRoad(x, z) : null, k = j*M + i;
    Hh[k] = terrainH(x, z, q, farSide); D[k] = q ? q.dist : 999; SD[k] = q ? q.side : farSide; }
  const nv = (N + 1)*(N + 1), pos = new Float32Array(nv*3), nor = new Float32Array(nv*3), spl = new Float32Array(nv*4), tin = new Float32Array(nv*3), NY = new Float32Array(nv);
  const sea = W3.sea, meanY = W3.path.meanY;
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++){
    const v = j*(N + 1) + i, k = (j + 1)*M + (i + 1), x = x0 + i*st, z = z0 + j*st, h = Hh[k];
    let nx = Hh[k - 1] - Hh[k + 1], ny = 2*st, nz = Hh[k - M] - Hh[k + M]; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l; NY[v] = ny;
    pos[v*3] = x; pos[v*3+1] = h; pos[v*3+2] = z; nor[v*3] = nx; nor[v*3+1] = ny; nor[v*3+2] = nz;
    const dist = D[k], slope = 1 - ny;
    const cliff = sstep(0.22, 0.42, slope)*th.cliff;
    let sand = 0; if (th.sandAll) sand = 0.75 + 0.25*sstep(0.4, 0.7, fbm2(x*0.02, z*0.02)); if (th.sea && h < sea + 2.5) sand = 1;
    const snow = th.snowLine ? sstep(meanY + th.snowLine, meanY + th.snowLine + 25, h + vn2(x*0.03, z*0.03)*20)*(1 - cliff*0.6) : 0;
    const wet = th.sea ? 1 - sstep(sea + 0.2, sea + 0.9, h) : 0;
    // near the road the ground is bare earth; further out it turns to meadow, broken up by patches of earth
    const meadow = sstep(RW + 1.6, RW + 7, dist)*(th.meadow ?? 1)*(0.75 + 0.25*sstep(0.25, 0.55, fbm2(x*0.03 + 7, z*0.03 + 3)))*(1 - wet);
    spl[v*4] = cliff; spl[v*4+1] = sand; spl[v*4+2] = snow; spl[v*4+3] = meadow;
    const tv = fbm2(x*0.012 + 3, z*0.012 + 9), t0 = th.tint[0], t1 = th.tint[1], kk = 0.9 + 0.2*vn2(x*0.15, z*0.15);
    for (let c = 0; c < 3; c++) tin[v*3+c] = (t0[c] + (t1[c] - t0[c])*tv)*kk;
  }
  const idx = new Uint16Array(N*N*6); let o = 0;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++){ const a = j*(N + 1) + i, b = a + N + 1; idx[o++] = a; idx[o++] = b; idx[o++] = a + 1; idx[o++] = a + 1; idx[o++] = b; idx[o++] = b + 1; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('aSplat', new THREE.BufferAttribute(spl, 4)); g.setAttribute('aTint', new THREE.BufferAttribute(tin, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  const group = new THREE.Group();
  const terrain = new THREE.Mesh(g, W3.M.terrain); terrain.receiveShadow = true; group.add(terrain);
  // scenery
  const sample = (x, z, arr) => { const fx = clamp((x - x0)/st, 0, N - 0.001), fz = clamp((z - z0)/st, 0, N - 0.001), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, w = fz - j;
    const gg = (ii, jj) => arr[(jj + 1)*M + (ii + 1)]; return (gg(i, j)*(1 - u) + gg(i + 1, j)*u)*(1 - w) + (gg(i, j + 1)*(1 - u) + gg(i + 1, j + 1)*u)*w; };
  const sNY = (x, z) => NY[clamp(Math.round((z - z0)/st), 0, N)*(N + 1) + clamp(Math.round((x - x0)/st), 0, N)];
  const R = rng((tx*73856093) ^ (tz*19349663)), inst = {};
  const put = (e, x, y, z, tint, dist) => { const s = e[2]*(1 - e[3]*0.5 + R()*e[3]);
    if (dist != null && dist < RW + 1.8 + W3.models[e[0]].r*s) return;   // keep branches off the road
    (inst[e[0]] = inst[e[0]] || []).push(x, y, z, R()*Math.PI*2, s, tint, tint*(0.93 + R()*0.14), tint); };
  const grid = 5;
  for (let gz = 0; gz < TILE/grid; gz++) for (let gx = 0; gx < TILE/grid; gx++){
    const x = x0 + (gx + R())*grid, z = z0 + (gz + R())*grid, dist = sample(x, z, D), h = sample(x, z, Hh), ny = sNY(x, z), r1 = R(), r2 = R();
    if (dist < RW + 3.5) continue;
    if (th.sea && h < W3.sea + 0.6) continue;
    const cl = fbm2(x*0.009 + 40, z*0.009 + 17);
    const band = dist < 45 ? 1 : th.forest + 0.1;
    const p = th.density*band*sstep(0.28, 0.66, cl + 0.12)*Q.trees;
    if (r1 < p){
      if (ny < 0.75){ put(pickW(th.bushes, r2), x, h - 0.1, z, 0.85 + R()*0.3, dist); continue; }
      let list = th.trees;
      if (th.snowTrees && h > W3.path.meanY + th.snowLine - 10 && R() < sstep(W3.path.meanY + th.snowLine - 10, W3.path.meanY + th.snowLine + 20, h)) list = th.snowTrees;
      if (th.sea && dist > 40 && R() < 0.6) continue;
      put(pickW(list, r2), x, h - 0.15, z, 0.85 + R()*0.3, dist);
    } else if (r1 < p + 0.12*th.density + 0.02) put(pickW(th.bushes, r2), x, h - 0.08, z, 0.85 + R()*0.3, dist);
  }
  if (th.houses && near) for (let i = 0; i < 3; i++){
    const x = x0 + R()*TILE, z = z0 + R()*TILE, dist = sample(x, z, D);
    if (dist < 24 || dist > 46 || sNY(x, z) < 0.94 || R() > 0.45) continue;
    const q = nearestRoad(x, z); if (!q) continue;
    const y = Math.min(sample(x - 4, z - 4, Hh), sample(x + 4, z + 4, Hh), sample(x - 4, z + 4, Hh), sample(x + 4, z - 4, Hh)) - 0.2;
    (inst.__house = inst.__house || []).push(x, y, z, q.h + q.side*Math.PI/2, 1, 1, 1, 1);
  }
  for (const [name, arr] of Object.entries(inst)){
    const mesh = name === '__house' ? instanced(W3.houseGeo, [W3.M.wall, W3.M.roof, W3.M.trim], arr, Q.shadow > 0) : instanced(W3.models[name].geo, W3.M.nature, arr, Q.shadow > 0);
    if (mesh) group.add(mesh); }
  // grass and small plants near the road
  const small = {}, cards = [];
  if (near && Q.grass > 0){
    const gs = 1.15/Math.sqrt(Q.grass*th.grass);
    for (let gz = 0; gz < TILE/gs; gz++) for (let gx = 0; gx < TILE/gs; gx++){
      const x = x0 + (gx + R())*gs, z = z0 + (gz + R())*gs, dist = sample(x, z, D), r1 = R();
      if (dist < RW + 1.5 || dist > RW + 34) continue;
      if (r1 > 0.95*(1 - sstep(RW + 10, RW + 34, dist)) + 0.05) continue;
      const h = sample(x, z, Hh); if (th.sea && h < W3.sea + 1.2) continue; if (sNY(x, z) < 0.82) continue;
      if (R() < 0.06){ const e = pickW(th.small, R()); const s = e[2]*(1 - e[3]*0.5 + R()*e[3]); (small[e[0]] = small[e[0]] || []).push(x, h - 0.03, z, R()*Math.PI*2, s, 1, 1, 1); continue; }
      const k = 0.8 + R()*0.45, tv = th.sandAll ? [1.0, 0.95, 0.62] : [0.95, 1.05, 0.7];
      cards.push(x, h - 0.04, z, R()*Math.PI*2, 0.7 + R()*0.8, tv[0]*k, tv[1]*k, tv[2]*k);
    }
  }
  const smallG = new THREE.Group();
  for (const [name, arr] of Object.entries(small)){ const m = instanced(W3.models[name].geo, W3.M.nature, arr, false); if (m) smallG.add(m); }
  const cm = instanced(W3.grassGeo, W3.M.grass, cards, false); if (cm) smallG.add(cm);
  group.add(smallG);
  W3.scene.add(group);
  return {tx, tz, cx:x0 + TILE/2, cz:z0 + TILE/2, group, smallG};
}
function freeObj(o){ o.traverse(c => { if (c.isMesh){ if (c.geometry && !c.geometry.userData.shared) c.geometry.dispose(); if (c.isInstancedMesh) c.dispose();
    for (const m of [].concat(c.material)) if (m && !m.userData.shared){ if (m.map) m.map.dispose(); m.dispose(); } } }); o.removeFromParent(); }
function markShared(){ for (const m of Object.values(W3.models)) m.geo.userData.shared = true;
  for (const g of [W3.grassGeo, W3.houseGeo, W3.poleGeo, W3.lampGeo, W3.signPost, W3.archPost]) g.userData.shared = true;
  for (const m of Object.values(W3.M)) if (m && m.isMaterial) m.userData.shared = true; }

/* ---------------- road chunks ---------------- */
function ribbon(d0, d1, l0, l1, y0, y1, uvScale, colorFn){
  const P = [], U = [], Nn = [], C = [], I = []; let k = 0;
  for (let d = d0; d <= d1 + 1e-6; d += SP){
    const p = pathAt(d), rx = -Math.cos(p.h), rz = Math.sin(p.h);
    P.push(p.x + rx*l0, p.y + y0, p.z + rz*l0, p.x + rx*l1, p.y + y1, p.z + rz*l1);
    U.push(l0/uvScale, d/uvScale, l1/uvScale, d/uvScale); Nn.push(0, 1, 0, 0, 1, 0);
    if (colorFn){ const c = colorFn(d); C.push(...c, ...c); }
    if (k > 0){ const a = (k - 1)*2; I.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } k++; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3)); if (colorFn) g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  g.setIndex(I); g.computeBoundingSphere(); return g;
}
function lineGeo(d0, d1, RW, style){
  const P = [], C = [], Nn = [], I = [];
  const Y = [0.9, 0.68, 0.16], Wt = [0.92, 0.92, 0.9];
  const strip = (l0, l1, a, b, col) => { const base = P.length/3, steps = Math.max(1, Math.ceil((b - a)/SP));
    for (let k = 0; k <= steps; k++){ const d = a + (b - a)*k/steps;
      const p = pathAt(d), rx = -Math.cos(p.h), rz = Math.sin(p.h);
      P.push(p.x + rx*l0, p.y + 0.045, p.z + rz*l0, p.x + rx*l1, p.y + 0.045, p.z + rz*l1); C.push(...col, ...col); Nn.push(0, 1, 0, 0, 1, 0);
      if (k > 0){ const o = base + (k - 1)*2; I.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); } } };
  if (style === 'yellow'){ strip(-0.17, -0.06, d0, d1, Y); strip(0.06, 0.17, d0, d1, Y); }
  if (style === 'white'){ for (let d = Math.ceil(d0/9)*9; d < d1; d += 9) strip(-0.07, 0.07, d, Math.min(d + 3, d1), Wt); }
  if (style !== 'gravel'){ strip(-RW + 0.1, -RW + 0.24, d0, d1, Wt); strip(RW - 0.24, RW - 0.1, d0, d1, Wt); }
  if (!P.length) return null;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3)); g.setIndex(I); g.computeBoundingSphere(); return g;
}
function textBoard(txt, bg, w, h){
  const c = mk(txt.length > 5 ? 512 : 256, 128), g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height); g.strokeStyle = '#fff'; g.lineWidth = 6; g.strokeRect(8, 8, c.width - 16, c.height - 16);
  g.fillStyle = '#fff'; g.font = '800 60px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, c.width/2, 68);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({map:t, roughness:0.5, side:THREE.DoubleSide}));
}
function buildChunk(c){
  const th = W3.th, RW = th.roadW, r = S.route, d0 = Math.max(c*CHUNK, -PRE + SP), d1 = Math.min((c + 1)*CHUNK, r.length + POST - 2*SP);
  if (d1 <= d0) return null;
  const group = new THREE.Group(), M = W3.M;
  const road = new THREE.Mesh(ribbon(d0, d1, -RW, RW, 0.03, 0.03, 3.2), th.road === 'gravel' ? M.gravel : M.asphalt); road.receiveShadow = true; group.add(road);
  if (th.road !== 'gravel') for (const [l0, l1, y0, y1] of [[-RW - 0.95, -RW, -0.06, 0.025], [RW, RW + 0.95, 0.025, -0.06]]){ const sh = new THREE.Mesh(ribbon(d0, d1, l0, l1, y0, y1, 2.4), M.shoulder); sh.receiveShadow = true; group.add(sh); }
  const lg = lineGeo(d0, d1, RW, th.road); if (lg){ const lm = new THREE.Mesh(lg, M.lines); lm.receiveShadow = true; group.add(lm); }
  if (th.lamps){ const arr = [];
    for (let d = Math.ceil(d0/32)*32; d < d1; d += 32){ const sd = (Math.round(d/32) & 1) ? 1 : -1, p = pathPos(d, sd*(RW + 0.7)); arr.push(p.x, p.y, p.z, p.h + sd*Math.PI/2, 1, 1, 1, 1); }
    const a = instanced(W3.poleGeo, M.post, arr, true), b = instanced(W3.lampGeo, M.lampHead, arr, false); if (a) group.add(a); if (b) group.add(b); }
  for (let km = Math.ceil(d0/1000)*1000; km < d1; km += 1000){ if (km <= 0 || km >= r.length) continue;
    const p = pathPos(km, -(RW + 1.6)), s = new THREE.Group();
    for (const dx of [-0.7, 0.7]){ const m = new THREE.Mesh(W3.signPost, M.post); m.position.x = dx; m.castShadow = true; s.add(m); }
    const b = textBoard(km/1000 + ' km', '#1f7a4d', 1.7, 0.85); b.position.y = 2.2; b.castShadow = true; s.add(b);
    s.position.set(p.x, p.y, p.z); s.rotation.y = p.h + Math.PI; group.add(s); }
  for (const [d, txt, col] of [[0, 'START', '#2c7be5'], [r.length, 'FINISH', '#e5484d']]) if (d >= d0 && d < d1 + SP){
    const p = pathAt(d), s = new THREE.Group();
    for (const dx of [-(RW + 0.8), RW + 0.8]){ const m = new THREE.Mesh(W3.archPost, M.post); m.position.x = dx; m.castShadow = true; s.add(m); }
    const b = textBoard(txt, col, 2*RW + 2, 1.1); b.position.y = 4.6; b.castShadow = true; s.add(b);
    s.position.set(p.x, p.y, p.z); s.rotation.y = p.h + Math.PI; group.add(s); }
  W3.scene.add(group);
  return {group};
}

/* ---------------- world setup per route ---------------- */
function applySky(){
  const th = W3.th, which = settings.sky === 'golden' ? 'soft' : 'day', sk = W3.sky[which], info = W3.skyInfo[which], sc = W3.scene;
  // rotate the sky so the sun sits where this theme wants it relative to the start of the route
  const phi = (info.sunU - 0.5)*Math.PI*2, lat = (info.sunV - 0.5)*Math.PI;
  const rot = phi - (which === 'soft' ? th.sunAz + 0.35 : th.sunAz);
  sc.background = sk.tex; sc.environment = sk.env;
  sc.backgroundRotation.set(0, rot, 0); sc.environmentRotation.set(0, rot, 0);
  const dir = new THREE.Vector3(Math.cos(lat)*Math.cos(phi), Math.sin(lat), Math.cos(lat)*Math.sin(phi)).applyAxisAngle(new THREE.Vector3(0, 1, 0), rot);
  W3.sunDir = dir.normalize();
  const soft = which === 'soft';
  W3.sun.color.set(soft ? 0xffd2a0 : 0xfff1dc); W3.sun.intensity = soft ? 2.2 : 3.2;
  sc.environmentIntensity = soft ? 0.8 : 1.0; sc.backgroundIntensity = 1;
  W3.renderer.toneMappingExposure = soft ? 0.62 : 0.95;
  const f = info.fog, fk = soft ? 0.85 : 1; W3.fog.color.setRGB(f[0]*fk, f[1]*fk, f[2]*fk, THREE.LinearSRGBColorSpace);
  W3.fogScale = soft ? 0.95 : 1.9;   // the sunset sky gets lighter haze so the sea stays visible
}
function rebuildWorld(Q){
  for (const t of W3.tiles.values()) freeObj(t.group); W3.tiles.clear();
  for (const c of W3.chunks.values()) if (c) freeObj(c.group); W3.chunks.clear(); W3.nearKey = null; W3.nearChunks = new Set();
  if (W3.seaMesh){ W3.seaMesh.removeFromParent(); W3.seaMesh.geometry.dispose(); W3.seaMesh = null; }
  W3.th = THEMES[S.route.theme] || THEMES.country;
  W3.path = buildPath(S.route); W3.sea = W3.path.minY - 2.5;
  applySky();
  if (W3.th.sea){
    const b = W3.path.box, cx = (b[0] + b[1])/2, cz = (b[2] + b[3])/2, size = Math.max(b[1] - b[0], b[3] - b[2]) + 8000;
    W3.seaMesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), W3.M.water); W3.seaMesh.rotation.x = -Math.PI/2;
    W3.seaMesh.position.set(cx, W3.sea, cz); W3.M.waterNormal.repeat.set(size/14, size/14); W3.seaMesh.receiveShadow = true; W3.scene.add(W3.seaMesh);
  }
  W3.fog.density = W3.fogScale/Q.view; W3.camera.far = 6000; W3.camera.updateProjectionMatrix();
  const sm = Q.shadow; W3.sun.castShadow = sm > 0;
  if (sm && W3.sun.shadow.mapSize.x !== sm){ W3.sun.shadow.mapSize.set(sm, sm); if (W3.sun.shadow.map){ W3.sun.shadow.map.dispose(); W3.sun.shadow.map = null; } }
  setupComposer(Q);
  W3.key = S.route.id + '|' + settings.quality + '|' + settings.sky + '|' + S.route.theme; W3.camH = null; W3.fresh = true;
}
function setupComposer(Q){
  const r = W3.renderer;
  if (W3.composer){ W3.composer.dispose(); }
  const rt = new THREE.WebGLRenderTarget(2, 2, {type:THREE.HalfFloatType, samples:Q.msaa});
  const comp = new EffectComposer(r, rt);
  comp.addPass(new RenderPass(W3.scene, W3.camera));
  if (Q.ao){ const ao = new GTAOPass(W3.scene, W3.camera, 2, 2); ao.output = GTAOPass.OUTPUT.Default ?? 0; ao.blendIntensity = 0.8;
    ao.updateGtaoMaterial({radius:0.6, distanceFallOff:1, thickness:1, scale:1}); comp.addPass(ao); }
  if (Q.bloom){ W3.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.12, 0.45, 3.0); comp.addPass(W3.bloom); }
  comp.addPass(new OutputPass());
  W3.composer = comp; W3.compSize = null;
}

/* ---------------- handlebars (ride view) ---------------- */
// Road drop bars seen from the saddle: tops, forward bend to the hoods, drops curving back, brake levers and stem.
function makeHandlebars(){
  const g = new THREE.Group();
  const tape = new THREE.MeshStandardMaterial({color:0x1a1b1e, roughness:0.78, metalness:0});
  const alu = new THREE.MeshStandardMaterial({color:0x2b2d31, roughness:0.35, metalness:0.8});
  const hood = new THREE.MeshStandardMaterial({color:0x111214, roughness:0.62, metalness:0});
  const lever = new THREE.MeshStandardMaterial({color:0x3a3d42, roughness:0.35, metalness:0.85});
  const accent = new THREE.MeshStandardMaterial({color:0xff7a3d, roughness:0.4, metalness:0.2});
  const half = sx => new THREE.CatmullRomCurve3([
    [0.04, 0, 0], [0.12, 0, 0], [0.17, 0.004, -0.004], [0.205, 0.005, -0.035], [0.215, 0.0, -0.085], [0.214, -0.04, -0.11],
    [0.212, -0.095, -0.1], [0.21, -0.13, -0.06], [0.208, -0.142, 0.0], [0.206, -0.143, 0.06]
  ].map(p => new THREE.Vector3(p[0]*sx, p[1], p[2])), false, 'catmullrom', 0.4);
  for (const sx of [-1, 1]){
    const bar = new THREE.Mesh(new THREE.TubeGeometry(half(sx), 90, 0.0125, 14, false), tape); g.add(bar);
    const plug = new THREE.Mesh(new THREE.CylinderGeometry(0.0128, 0.0128, 0.006, 14), accent); plug.rotation.x = Math.PI/2; plug.position.set(0.206*sx, -0.143, 0.063); g.add(plug);
    // brake/shift hood: a rounded body sitting on the front of the bend, pointing forward
    const h = new THREE.Mesh(new THREE.CapsuleGeometry(0.019, 0.07, 6, 14), hood);
    h.rotation.x = -Math.PI/2 + 0.25; h.position.set(0.214*sx, 0.012, -0.12); h.scale.set(0.9, 1, 1.15); g.add(h);
    const horn = new THREE.Mesh(new THREE.SphereGeometry(0.017, 12, 10), hood); horn.position.set(0.214*sx, 0.03, -0.165); horn.scale.set(0.9, 1.1, 1); g.add(horn);
    const lv = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.12, 0.022), lever); lv.position.set(0.213*sx, -0.04, -0.168); lv.rotation.x = 0.28; g.add(lv);
  }
  const tops = new THREE.Mesh(new THREE.CylinderGeometry(0.0159, 0.0159, 0.09, 18), alu); tops.rotation.z = Math.PI/2; g.add(tops);
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.042, 0.012), alu); plate.position.set(0, 0, -0.02); g.add(plate);
  for (const sx of [-1, 1]) for (const sy of [-1, 1]){ const b = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.004, 8), lever); b.rotation.x = Math.PI/2; b.position.set(sx*0.016, sy*0.012, -0.027); g.add(b); }
  const stem = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.034, 0.11), alu); stem.position.set(0, -0.008, 0.06); stem.rotation.x = -0.1; g.add(stem);
  const steer = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.02, 0.05, 20), alu); steer.position.set(0, -0.025, 0.118); g.add(steer);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.006, 20), accent); cap.position.set(0, 0.002, 0.118); g.add(cap);
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.12, 20), new THREE.MeshStandardMaterial({color:0xd94f1a, roughness:0.3, metalness:0.5}));
  head.position.set(0, -0.11, 0.125); g.add(head);
  g.traverse(o => { if (o.isMesh){ o.castShadow = false; o.receiveShadow = false; o.material.fog = false; } });
  // place in front of the rider's eyes (camera space looks down -z)
  g.position.set(0, -0.215, -0.5); g.rotation.x = 0.1;
  return g;
}

/* ---------------- init ---------------- */
async function init(){
  try {
    const canvas = document.getElementById('gl');
    const renderer = new THREE.WebGLRenderer({canvas, antialias:false, powerPreference:'high-performance'});
    if (!renderer.capabilities.isWebGL2) throw new Error('WebGL2 not available');
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
    W3.renderer = renderer;
    W3.scene = new THREE.Scene();
    W3.fog = new THREE.FogExp2(0xbfd1e5, 0.004); W3.scene.fog = W3.fog;
    W3.camera = new THREE.PerspectiveCamera(62, 16/9, 0.15, 6000);
    W3.sun = new THREE.DirectionalLight(0xffffff, 3); W3.sun.shadow.bias = -0.0004; W3.sun.shadow.normalBias = 0.04;
    const sc = W3.sun.shadow.camera; sc.left = -70; sc.right = 70; sc.top = 70; sc.bottom = -70; sc.near = 20; sc.far = 700;
    W3.scene.add(W3.sun, W3.sun.target);
    setLoading(0);
    await loadAll();
    makeMaterials(); markShared();
    // pacer beacons
    W3.beaconGeo = new THREE.ConeGeometry(0.28, 0.5, 4).rotateX(Math.PI);
    W3.bars = makeHandlebars(); W3.camera.add(W3.bars); W3.scene.add(W3.camera);
    W3.ready = true;
    const el = document.getElementById('loading'); if (el) el.remove();
    log('3D world ready (Three.js r' + THREE.REVISION + ').');
  } catch (e) {
    console.error(e); W3.failed = true; log('3D view unavailable: ' + e.message + '. Using the classic view.', 'bad');
    const el = document.getElementById('loading'); if (el) el.remove();
  }
}

/* ---------------- per frame ---------------- */
function render(t, dt){
  const Q = QUALITY[settings.quality] || QUALITY.balanced, r = S.route, R = W3.renderer;
  if (W3.key !== r.id + '|' + settings.quality + '|' + settings.sky + '|' + r.theme) rebuildWorld(Q);
  W3.time.value = t/1000;
  // size
  const cv = R.domElement, dpr = Math.min(window.devicePixelRatio || 1, Q.dpr), w = cv.clientWidth, h = cv.clientHeight;
  if (W3.compSize !== `${w}x${h}x${dpr}`){ R.setPixelRatio(dpr); R.setSize(w, h, false); W3.composer.setPixelRatio(dpr); W3.composer.setSize(w, h);
    W3.camera.aspect = w/h; W3.camera.updateProjectionMatrix(); W3.compSize = `${w}x${h}x${dpr}`; }
  // camera: the runner's eyes
  const th = W3.th, RW = th.roadW, ride = settings.sport === 'ride', lane = th.road === 'gravel' ? 0 : -RW*(ride ? 0.55 : 0.45);   // keep left
  const rp = pathPos(S.dist, lane), ahead = pathAt(S.dist + (ride ? 10 : 6));
  W3.camH = W3.camH == null ? ahead.h : W3.camH + angDiff(ahead.h, W3.camH)*(1 - Math.exp(-dt*(ride ? 3 : 2.5)));
  const moving = S.speed > 0.3, cam = W3.camera;
  // runners bob with each stride; riders sit steady with a slight rock from the pedals
  const bob = !moving ? 0 : ride ? Math.abs(Math.sin(S.legPhase))*0.006 : Math.abs(Math.sin(S.legPhase))*0.045;
  const sway = !moving ? 0 : ride ? Math.sin(S.legPhase)*0.012 : Math.sin(S.legPhase)*0.022;
  const eye = ride ? 1.42 : 1.68;
  cam.position.set(rp.x - Math.cos(rp.h)*sway, rp.y + eye + bob, rp.z + Math.sin(rp.h)*sway);
  const ap = pathPos(S.dist + (ride ? 24 : 16), lane);
  const look = new THREE.Vector3(ap.x, ap.y + (ride ? 1.15 : 1.45), ap.z);
  W3.bars.visible = ride;
  if (ride){ const lean = clamp(angDiff(ahead.h, W3.camH)*1.6, -0.12, 0.12);
    W3.bars.rotation.z = Math.sin(S.legPhase)*0.014 - lean*0.4; W3.bars.rotation.y = lean*0.5; }
  // blend the look target with the smoothed heading so bends feel natural
  const lh = new THREE.Vector3(cam.position.x + Math.sin(W3.camH)*16, ap.y + (ride ? 1.15 : 1.45), cam.position.z + Math.cos(W3.camH)*16);
  look.lerp(lh, 0.5); cam.lookAt(look);
  const fw = [Math.sin(W3.camH), Math.cos(W3.camH)];
  // stream terrain tiles
  const ctr = [cam.position.x + fw[0]*Q.view*0.3, cam.position.z + fw[1]*Q.view*0.3], rad = Q.view*0.8, need = [];
  for (let tz = Math.floor((ctr[1] - rad)/TILE); tz <= Math.floor((ctr[1] + rad)/TILE); tz++)
    for (let tx = Math.floor((ctr[0] - rad)/TILE); tx <= Math.floor((ctr[0] + rad)/TILE); tx++){
      const cx = tx*TILE + TILE/2, cz = tz*TILE + TILE/2; if (Math.hypot(cx - ctr[0], cz - ctr[1]) > rad + TILE*0.7) continue;
      const key = tx*CK + tz; if (!W3.tiles.has(key)) need.push({tx, tz, key, d:Math.hypot(cx - cam.position.x, cz - cam.position.z)}); }
  need.sort((a, b) => a.d - b.d);
  const t0 = performance.now(), budget = W3.fresh ? 4000 : 8;
  for (const n of need){ if (performance.now() - t0 > budget && !(W3.fresh && n.d < 280)) break; W3.tiles.set(n.key, genTile(n.tx, n.tz, Q)); }
  W3.fresh = false;
  for (const [k, tl] of W3.tiles) if (Math.hypot(tl.cx - ctr[0], tl.cz - ctr[1]) > rad + TILE*1.6){ freeObj(tl.group); W3.tiles.delete(k); }
  for (const tl of W3.tiles.values()) tl.smallG.visible = Math.hypot(tl.cx - cam.position.x, tl.cz - cam.position.z) < Q.grassDist + TILE*0.7;
  const c0 = Math.floor((S.dist - 120)/CHUNK), c1 = Math.floor((S.dist + Q.view)/CHUNK);
  for (let c = c0; c <= c1; c++) if (!W3.chunks.has(c)) W3.chunks.set(c, buildChunk(c));
  // other parts of the route that pass close by (the other side of an out-and-back, a loop that comes back)
  const ccx = Math.floor(cam.position.x/CELL), ccz = Math.floor(cam.position.z/CELL), ck = ccx*CK + ccz;
  if (W3.nearKey !== ck){ W3.nearKey = ck; const near = new Set(), P = W3.path, R = 8, last = Math.floor((S.route.length + POST - 2*SP)/CHUNK);
    for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++){ if (a*a + b*b > R*R) continue; const L = P.cells.get((ccx + a)*CK + ccz + b); if (!L) continue;
      for (let m = 0; m < L.length; m++){ const c = Math.floor((L[m] - P.npre)*SP/CHUNK); if (c >= -2 && c <= last) near.add(c); } }
    W3.nearChunks = near; }
  for (const c of W3.nearChunks) if (!W3.chunks.has(c)) W3.chunks.set(c, buildChunk(c));
  for (const [c, ch] of W3.chunks) if ((c < c0 - 1 || c > c1 + 1) && !W3.nearChunks.has(c)){ if (ch) freeObj(ch.group); W3.chunks.delete(c); }
  // sun & shadows follow the runner
  const focus = new THREE.Vector3(cam.position.x + fw[0]*40, rp.y, cam.position.z + fw[1]*40);
  W3.sun.target.position.copy(focus); W3.sun.position.copy(focus).addScaledVector(W3.sunDir, 350);
  // pacers & ghost: floating markers above the road
  const marks = [];
  if (S.phase !== 'setup'){
    S.pacers.forEach((p, i) => marks.push({d:p.dist, lat:lane + (i ? 0.9 : -0.9), col:p.rgb, label:p.name}));
    const gd = ghostDist(); if (gd != null) marks.push({d:gd, lat:lane, col:[235, 238, 245], label:'Best'});
    const rd = raceDist(); if (rd != null) marks.push({d:rd, lat:lane - 0.5, col:[255, 196, 61], label:'Race day ' + fmtTime(S.race.time)});
  }
  while (W3.beacons.length < marks.length){ const m = new THREE.Mesh(W3.beaconGeo, new THREE.MeshStandardMaterial({emissiveIntensity:1.4, roughness:0.4})); W3.scene.add(m); W3.beacons.push(m); }
  W3.labels = [];
  W3.beacons.forEach((b, i) => { const mk2 = marks[i]; b.visible = !!mk2 && mk2.d > S.dist + 2; if (!b.visible) return;
    const p = pathPos(mk2.d, mk2.lat), y = p.y + 1.9 + Math.sin(t/300 + i)*0.08;
    b.position.set(p.x, y, p.z); b.rotation.y = t/700; const c = new THREE.Color(mk2.col[0]/255, mk2.col[1]/255, mk2.col[2]/255);
    b.material.color.copy(c); b.material.emissive.copy(c);
    W3.labels.push({p:new THREE.Vector3(p.x, y + 0.55, p.z), txt:`${mk2.label} · ${Math.round(mk2.d - S.dist)} m`}); });
  // render
  if (th.sea){ W3.M.waterNormal.offset.x += dt*0.012; W3.M.waterNormal.offset.y += dt*0.007; }
  W3.composer.render(dt);
  drawLabels();
}
function drawLabels(){
  const ctx = sx; ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.clearRect(0, 0, W, H);
  if (!W3.labels) return;
  ctx.font = '600 12px system-ui,sans-serif'; ctx.textAlign = 'center';
  const v = new THREE.Vector3();
  for (const L of W3.labels){ v.copy(L.p).project(W3.camera); if (v.z > 1) continue;
    const X = (v.x*0.5 + 0.5)*W, Y = (1 - (v.y*0.5 + 0.5))*H; if (X < -60 || X > W + 60 || Y < 0 || Y > H) continue;
    const wd = ctx.measureText(L.txt).width + 14; ctx.fillStyle = 'rgba(10,15,22,.72)'; roundRect(ctx, X - wd/2, Y - 18, wd, 21, 10); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillText(L.txt, X, Y - 3); }
}

init();
