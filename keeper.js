// Realistic goalkeeper: Microsoft Rocketbox avatar (MIT licence), posed procedurally.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const V = () => new THREE.Vector3();
const Q = () => new THREE.Quaternion();
const texLoader = new THREE.TextureLoader();
function tex(url, srgb) { const t = texLoader.load(url); t.flipY = false; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }

function aimDir(root, bone, child, dir) {
  root.updateMatrixWorld(true);
  const cur = child.getWorldPosition(V()).sub(bone.getWorldPosition(V())).normalize();
  const des = dir.clone().normalize().applyQuaternion(root.getWorldQuaternion(Q()));
  const nw = Q().setFromUnitVectors(cur, des).multiply(bone.getWorldQuaternion(Q()));
  bone.quaternion.copy(bone.parent.getWorldQuaternion(Q()).invert().multiply(nw));
  root.updateMatrixWorld(true);
}
function rotWorld(root, bone, axisLocal, angle) {
  const ax = axisLocal.clone().applyQuaternion(root.getWorldQuaternion(Q())).normalize();
  const nw = Q().setFromAxisAngle(ax, angle).multiply(bone.getWorldQuaternion(Q()));
  bone.quaternion.copy(bone.parent.getWorldQuaternion(Q()).invert().multiply(nw));
}

export async function loadKeeper(base, height) {
  // glTF json with embedded buffer -> GLB in memory
  const j = await (await fetch(base + '.json')).json();
  const b64 = j.buffers[0].uri.split(',')[1]; delete j.buffers[0].uri;
  const bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  const js = new TextEncoder().encode(JSON.stringify(j));
  const jl = Math.ceil(js.length / 4) * 4, bl = Math.ceil(bin.length / 4) * 4;
  const glb = new Uint8Array(28 + jl + bl), dv = new DataView(glb.buffer);
  dv.setUint32(0, 0x46546C67, true); dv.setUint32(4, 2, true); dv.setUint32(8, glb.length, true);
  dv.setUint32(12, jl, true); dv.setUint32(16, 0x4E4F534A, true); glb.fill(0x20, 20, 20 + jl); glb.set(js, 20);
  dv.setUint32(20 + jl, bl, true); dv.setUint32(24 + jl, 0x004E4942, true); glb.set(bin, 28 + jl);
  const g = await new GLTFLoader().parseAsync(glb.buffer, '');
  const model = g.scene;
  const mats = {
    body: new THREE.MeshStandardMaterial({ map: tex(base + '_body_color.jpg', true), normalMap: tex(base + '_body_normal.jpg'), roughness: .78 }),
    head: new THREE.MeshStandardMaterial({ map: tex(base + '_head_color.jpg', true), normalMap: tex(base + '_head_normal.jpg'), roughness: .55 }),
    opacity: new THREE.MeshStandardMaterial({ map: tex(base + '_opacity_color.png', true), transparent: true, alphaTest: .35, side: THREE.DoubleSide, roughness: .8 })
  };
  mats.body.normalScale.set(1, -1); mats.head.normalScale.set(1, -1);
  model.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = true; o.frustumCulled = false;
    const pick = m => m.name.endsWith('_opacity') ? mats.opacity : m.name.endsWith('_head') ? mats.head : mats.body;
    o.material = Array.isArray(o.material) ? o.material.map(pick) : pick(o.material);
  });
  const B = {};
  model.traverse(o => { if (o.name.startsWith('Bip01')) B[o.name.replace(/_/g, ' ').replace('Bip01 ', '').replace('Bip01', 'Root')] = o; });

  const root = new THREE.Group(), hip = new THREE.Group(), holder = new THREE.Group();
  root.add(hip); hip.add(holder); holder.add(model);
  root.updateMatrixWorld(true);
  const s = height / Math.abs(B['Head'].getWorldPosition(V()).y - B['L Foot'].getWorldPosition(V()).y);
  holder.scale.setScalar(s); root.updateMatrixWorld(true);
  const nd = B['MNose'].getWorldPosition(V()).sub(B['Head'].getWorldPosition(V())); nd.y = 0; nd.normalize();
  holder.rotation.y = -Math.atan2(nd.x, nd.z); root.updateMatrixWorld(true);
  const lx = Math.sign(B['L UpperArm'].getWorldPosition(V()).x - B['R UpperArm'].getWorldPosition(V()).x) || 1;
  // bigger hands read as gloves
  for (const S of ['L', 'R']) B[S + ' Hand'].scale.setScalar(1.25);

  const NAMES = ['Pelvis', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'L Clavicle', 'L UpperArm', 'L Forearm', 'L Hand',
    'R Clavicle', 'R UpperArm', 'R Forearm', 'R Hand', 'L Thigh', 'L Calf', 'L Foot', 'R Thigh', 'R Calf', 'R Foot'];
  const bind = {}; NAMES.forEach(n => bind[n] = B[n].quaternion.clone());
  const reset = () => NAMES.forEach(n => B[n].quaternion.copy(bind[n]));
  const snap = () => { const o = {}; NAMES.forEach(n => o[n] = B[n].quaternion.clone()); return o; };
  const v = (x, y, z) => new THREE.Vector3(x * lx, y, z);
  const lp = n => root.worldToLocal(B[n].getWorldPosition(V()));
  const limbs = (fn) => { for (const S of ['L', 'R']) fn(S, S === 'L' ? 1 : -1); };
  const footMin = () => Math.min(lp('L Toe0').y, lp('R Toe0').y, lp('L Foot').y - .02 * height, lp('R Foot').y - .02 * height);

  function pose(fn) { reset(); hip.position.set(0, 0, 0); holder.position.set(0, 0, 0); root.updateMatrixWorld(true); fn(); root.updateMatrixWorld(true); }
  // ready stance: knees bent, chest forward, hands out in front
  const ready = () => pose(() => {
    aimDir(root, B['Spine'], B['Spine1'], v(0, 1, .32));
    aimDir(root, B['Spine1'], B['Spine2'], v(0, 1, .22));
    aimDir(root, B['Spine2'], B['Neck'], v(0, 1, .05));
    aimDir(root, B['Neck'], B['Head'], v(0, 1, -.15));
    limbs((S, sx) => {
      aimDir(root, B[S + ' Thigh'], B[S + ' Calf'], v(sx * .28, -1, .55));
      aimDir(root, B[S + ' Calf'], B[S + ' Foot'], v(sx * .06, -1, -.32));
      aimDir(root, B[S + ' Foot'], B[S + ' Toe0'], v(sx * .15, -.25, 1));
      aimDir(root, B[S + ' UpperArm'], B[S + ' Forearm'], v(sx * .62, -.55, .55));
      aimDir(root, B[S + ' Forearm'], B[S + ' Hand'], v(sx * .25, .15, 1));
      aimDir(root, B[S + ' Hand'], B[S + ' Finger2'], v(sx * .1, .9, .5));
    });
  });
  // full stretch: body long, arms overhead, one leg trailing
  const stretch = () => pose(() => {
    aimDir(root, B['Spine'], B['Spine1'], v(0, 1, 0));
    aimDir(root, B['Spine1'], B['Spine2'], v(0, 1, -.05));
    aimDir(root, B['Spine2'], B['Neck'], v(0, 1, 0));
    aimDir(root, B['Neck'], B['Head'], v(0, 1, .05));
    limbs((S, sx) => {
      aimDir(root, B[S + ' Thigh'], B[S + ' Calf'], v(sx * .22, -1, S === 'L' ? .25 : -.05));
      aimDir(root, B[S + ' Calf'], B[S + ' Foot'], v(sx * .12, -1, S === 'L' ? -.35 : -.1));
      aimDir(root, B[S + ' Foot'], B[S + ' Toe0'], v(0, -.8, .6));
      aimDir(root, B[S + ' UpperArm'], B[S + ' Forearm'], v(sx * .3, 1, .18));
      aimDir(root, B[S + ' Forearm'], B[S + ' Hand'], v(sx * .12, 1, .22));
      aimDir(root, B[S + ' Hand'], B[S + ' Finger2'], v(0, 1, .35));
    });
  });
  ready(); const P_ready = snap(); const readyFoot = footMin(); const readyPelvis = lp('Pelvis').y - readyFoot;
  stretch(); const P_stretch = snap(); const stretchPelvis = lp('Pelvis').y - footMin();

  // pivot the whole body at the pelvis
  reset(); root.updateMatrixWorld(true);
  const bindPelvis = lp('Pelvis');
  hip.position.y = readyPelvis; holder.position.set(-bindPelvis.x, -bindPelvis.y, -bindPelvis.z);

  // hit markers (radii in goal units)
  const mk = {};
  const marker = (name, bone, r) => { const o = new THREE.Object3D(); o.userData.r = r; B[bone].add(o); mk[name] = o; };
  marker('handL', 'L Finger2', .085); marker('handR', 'R Finger2', .085);
  marker('elbowL', 'L Forearm', .06); marker('elbowR', 'R Forearm', .06);
  marker('head', 'Head', .09); marker('chest', 'Spine2', .12); marker('belly', 'Pelvis', .12);
  marker('kneeL', 'L Calf', .07); marker('kneeR', 'R Calf', .07); marker('footL', 'L Foot', .07); marker('footR', 'R Foot', .07);

  const blink = [];
  for (const S of ['L', 'R']) { const t = B[S + 'EyeBlinkTop'], b = B[S + 'EyeBlinkBottom']; if (t && b && t.parent === b.parent) blink.push({ t, open: t.position.clone(), shut: t.position.clone().lerp(b.position, .85) }); }
  let time = 0, blinkT = 2, lastUp = 0, lastT = 0;

  return {
    root, hip, mk, hipY: readyPelvis, model: true,
    // up: 0 = ready stance, 1 = full stretch. look: target point in goal-local coords
    pose(up, dt, look, tilt) {
      time += dt; lastUp = up;
      for (const n of NAMES) B[n].quaternion.copy(P_ready[n]).slerp(P_stretch[n], up);
      // stretched body stands taller: lift so feet stay on the floor when upright
      return (stretchPelvis - readyPelvis) * up * Math.max(0, 1 - Math.abs(tilt) / .7);
    },
    finish(look) {
      if (lastUp < .5) rotWorld(root, B['Spine2'], new THREE.Vector3(1, 0, 0), Math.sin(time * 1.8) * .02);
      if (look) {
        root.updateMatrixWorld(true);
        const hp = root.worldToLocal(B['Head'].getWorldPosition(V()));
        const d = look.clone().sub(root.position).sub(hp);
        const yaw = THREE.MathUtils.clamp(Math.atan2(d.x, d.z), -.9, .9);
        rotWorld(root, B['Head'], new THREE.Vector3(0, 1, 0), yaw * .7);
      }
      blinkT -= time - lastT; lastT = time; const shut = blinkT < .12; blink.forEach(b => b.t.position.copy(shut ? b.shut : b.open)); if (blinkT < 0) blinkT = 2 + Math.random() * 4;
    }
  };
}
