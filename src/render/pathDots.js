// 그리는 경로/외곽선 미리보기를 작은 구 인스턴스로 표시 (얇은 라인 대신 모바일에서도 잘 보이게)
import * as THREE from 'three';

export class PathDots {
  constructor(scene, max = 1500) {
    this.max = max;
    this.mat = new THREE.MeshBasicMaterial({ color: '#FF8A1F', depthTest: false, transparent: true });
    this.mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), this.mat, max);
    this.mesh.renderOrder = 20; this.mesh.frustumCulled = false; this.mesh.count = 0; scene.add(this.mesh);
    this.dummy = new THREE.Object3D(); this.timer = 0;
  }
  set(points, radius = 0.035, hold = 0) {
    const n = Math.min(points.length, this.max), o = this.dummy;
    for (let i = 0; i < n; i++) { o.position.copy(points[i]); o.scale.setScalar(radius); o.updateMatrix(); this.mesh.setMatrixAt(i, o.matrix); }
    this.mesh.count = n; this.mesh.instanceMatrix.needsUpdate = true; this.mat.opacity = 1; this.timer = hold;
  }
  clear() { this.mesh.count = 0; this.timer = 0; }
  update(dt) {
    if (this.timer > 0) { this.timer -= dt; this.mat.opacity = Math.min(1, this.timer / 0.5); if (this.timer <= 0) this.mesh.count = 0; }
  }
}
