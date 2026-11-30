// 도구 3D 모델: 주걱, 밀대. 단순한 Geometry 조합 (무광 나무 재질)
import * as THREE from 'three';

const mat = c => new THREE.MeshLambertMaterial({ color: c });

export function createSpatula() {
  const g = new THREE.Group(), inner = new THREE.Group();
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.075, 2.0, 10), mat('#B5804A'));
  handle.position.y = 1.05;
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.6, 0.07), mat('#E0A862'));
  head.position.y = 0.3;
  [handle, head].forEach(m => { m.castShadow = true; inner.add(m); });
  inner.rotation.x = 0.55; // 사용자 쪽으로 기울임
  g.add(inner); g.visible = false; g.scale.setScalar(1.5);   // 주걱 1.5배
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
