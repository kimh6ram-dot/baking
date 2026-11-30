// 도구 3D 모델: 주걱, 밀대. 단순한 Geometry 조합 (무광 나무 재질)
import * as THREE from 'three';

const mat = c => new THREE.MeshLambertMaterial({ color: c });

export function createSpatula() {
  // 끝(tip)이 원점. 둥근 사각 헤드(납작한 판) → 짧은 목 → 약간 굵어지는 손잡이. 실제 나무 주걱 비율.
  const g = new THREE.Group(), inner = new THREE.Group(), wood = mat('#C69A63'), dark = mat('#9A6B3E');
  const W = 0.4, L = 0.62, r = 0.14, s = new THREE.Shape();
  s.moveTo(-W / 2 + r * 1.6, 0); s.lineTo(W / 2 - r * 1.6, 0); s.quadraticCurveTo(W / 2, 0, W / 2, r * 1.6);       // 아래쪽(끝)은 더 둥글게
  s.lineTo(W / 2, L - r); s.quadraticCurveTo(W / 2, L, W / 2 - r, L); s.lineTo(-W / 2 + r, L); s.quadraticCurveTo(-W / 2, L, -W / 2, L - r);
  s.lineTo(-W / 2, r * 1.6); s.quadraticCurveTo(-W / 2, 0, -W / 2 + r * 1.6, 0);
  const headGeo = new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 1 }); headGeo.translate(0, 0, -0.025);
  const head = new THREE.Mesh(headGeo, wood);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.2, 10), wood); neck.position.y = L + 0.08;
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.075, 1.25, 12), dark); handle.position.y = L + 0.18 + 0.625;
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.076, 10, 8), dark); cap.position.y = L + 0.18 + 1.25;
  [head, neck, handle, cap].forEach(m => { m.castShadow = true; inner.add(m); });
  inner.rotation.x = 0.5;                                  // 사용자 쪽으로 기울임
  g.add(inner); g.visible = false; g.scale.setScalar(1.5);   // 주걱 1.5배
  g.userData.inner = inner;
  return g;
}

export function createRollingPin() {
  const g = new THREE.Group(), inner = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 2.2, 20), mat('#DDB57C'));
  const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 3.2, 12), mat('#B5804A'));
  [body, hl].forEach(m => { m.rotation.z = Math.PI / 2; m.castShadow = true; inner.add(m); });
  inner.position.y = 0.24;   // 밀대 바닥이 그룹 원점 높이에 닿도록
  g.add(inner); g.visible = false; g.userData.inner = inner;
  return g;
}
