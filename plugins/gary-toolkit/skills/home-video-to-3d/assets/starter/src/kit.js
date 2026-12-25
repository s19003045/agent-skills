// 卡通風的積木工具：把很多圓角小零件併成一個 mesh，套上四階色的卡通材質與深棕色描邊
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { H } from './plan.js';

export const INK = '#4b342b'; // 描邊用深棕色，比純黑柔和
// 剖切面：y 高於 constant 的部分不畫。模型與平面圖把牆切低，走進去時升到天花板
export const cut = new THREE.Plane(new THREE.Vector3(0, -1, 0), H + 0.01);

// 卡通材質的明暗分階。一定要 NearestFilter 與 needsUpdate，否則會變成平滑漸層或全黑
const ramp = new THREE.DataTexture(new Uint8Array([120, 120, 205, 255]), 4, 1, THREE.RedFormat);
ramp.minFilter = ramp.magFilter = THREE.NearestFilter; ramp.needsUpdate = true;
const clip = { clippingPlanes: [cut], clipShadows: true };
const toon = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: ramp });
const toonCut = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: ramp, ...clip });

// 描邊：同一個形狀沿法線往外推一點、只畫背面。粗細跟距離成正比但有上限，遠看不會糊成一團。
// 自己寫的 shader 要被剖切，除了 clippingPlanes 還要 clipping: true 與那四個 #include；
// 少了 colorspace_fragment，描邊顏色會比材質暗一截
const outline = (extra) => new THREE.ShaderMaterial({
  side: THREE.BackSide,
  uniforms: { ink: { value: new THREE.Color(INK) }, k: { value: 0.0021 }, most: { value: 0.0095 } },
  vertexShader: `
    uniform float k; uniform float most;
    #include <clipping_planes_pars_vertex>
    void main() {
      vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
      mvPosition.xyz += normalize(normalMatrix * normal) * min(-mvPosition.z * k, most);
      gl_Position = projectionMatrix * mvPosition;
      #include <clipping_planes_vertex>
    }`,
  fragmentShader: `
    uniform vec3 ink;
    #include <clipping_planes_pars_fragment>
    void main() {
      #include <clipping_planes_fragment>
      gl_FragColor = vec4(ink, 1.0);
      #include <colorspace_fragment>
    }`,
  ...extra,
});
const ink = outline({}), inkCut = outline({ clipping: true, clippingPlanes: [cut] });

const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), col = new THREE.Color();

// 座標慣例：x、z 是中心，y 是底部（球是中心）；物件正面朝 +z
export class Builder {
  parts = [];
  add(geo, color, x = 0, y = 0, z = 0, { rx = 0, ry = 0, rz = 0, scale } = {}) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
    g.applyMatrix4(m4.compose(p.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), scale ? new THREE.Vector3(...scale) : one));
    col.set(color); const n = g.attributes.position.count, c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.set([col.r, col.g, col.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(c, 3)); this.parts.push(g); return this;
  }
  box(w, h, d, color, x, y = 0, z, o = {}) { const r = Math.min(o.r ?? 0.018, Math.min(w, h, d) * 0.49); return this.add(r < 0.004 ? new THREE.BoxGeometry(w, h, d) : new RoundedBoxGeometry(w, h, d, r > 0.03 ? 3 : 1, r), color, x, y + h / 2, z, o); }
  cyl(top, bottom, h, color, x, y = 0, z, o = {}) { return this.add(new THREE.CylinderGeometry(top, bottom, h, o.seg ?? 16), color, x, y + h / 2, z, o); }
  ball(r, color, x, y, z, o = {}) { return this.add(new THREE.SphereGeometry(r, o.seg ?? 16, 12), color, x, y, z, o); }
  capsule(r, len, color, x, y, z, o = {}) { return this.add(new THREE.CapsuleGeometry(r, len, 4, 12), color, x, y, z, o); }
  build({ cut: c = false, line = true, cast = true } = {}) {
    const g = mergeGeometries(this.parts, false); this.parts.forEach((x) => x.dispose());
    const mesh = new THREE.Mesh(g, c ? toonCut : toon); mesh.castShadow = cast; mesh.receiveShadow = true; mesh.userData.bake = `${+c}${+line}${+cast}`;
    if (line) { const o = new THREE.Mesh(g, c ? inkCut : ink); o.raycast = () => {}; mesh.add(o); }
    return mesh;
  }
}

export const glass = (color = '#c9f0e6', opacity = 0.3) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, clippingPlanes: [cut] });

// 把不會動的零件依位置併成大塊，畫面上幾百次繪製可以降到幾十次。
// 兩個陷阱：會動的東西（門、窗簾、人）一定要列在 keep，否則會被併進去再也動不了；
// 被併掉的 mesh 會從原本的 group 移走，所以之後不要用 children[1] 這種順序去找零件，要留變數
export function bake(scene, keep, cell = 3.6) {
  scene.updateMatrixWorld(true);
  const skip = new Set(); keep.forEach((o) => o.traverse((c) => skip.add(c)));
  const bins = new Map(), gone = [];
  scene.traverse((m) => {
    if (!m.userData.bake || skip.has(m)) return;
    const g = m.geometry.clone().applyMatrix4(m.matrixWorld); g.computeBoundingBox();
    const c = g.boundingBox.getCenter(new THREE.Vector3()), k = `${m.userData.bake}|${Math.floor(c.x / cell)}|${Math.floor(c.z / cell)}`;
    if (!bins.has(k)) bins.set(k, []); bins.get(k).push(g); gone.push(m);
  });
  for (const m of gone) { m.parent.remove(m); m.geometry.dispose(); }
  for (const [k, list] of bins) {
    const [c, line, cast] = k, g = mergeGeometries(list, false); list.forEach((x) => x.dispose());
    const mesh = new THREE.Mesh(g, c === '1' ? toonCut : toon); mesh.castShadow = cast === '1'; mesh.receiveShadow = true; scene.add(mesh);
    if (line === '1') scene.add(new THREE.Mesh(g, c === '1' ? inkCut : ink));
  }
}
