import * as THREE from 'three';

/** A world-space tool at the contact point, independent of the active player model. */
export class TerrainShovel extends THREE.Group {
  private tool = new THREE.Group();
  private strike = -Infinity;
  constructor() {
    super();
    this.name = 'Pala de excavación';
    const steel = new THREE.MeshStandardMaterial({color:0x71899b,metalness:0.38,roughness:0.4});
    const wood = new THREE.MeshStandardMaterial({color:0xaf6228,roughness:0.82});
    const grip = new THREE.MeshStandardMaterial({color:0xf8a835,roughness:0.57});
    const blade = new THREE.Shape();
    blade.moveTo(-0.17,0.39);
    blade.lineTo(-0.17,0.19);
    blade.quadraticCurveTo(-0.16,0.06,0,0);
    blade.quadraticCurveTo(0.16,0.06,0.17,0.19);
    blade.lineTo(0.17,0.39);
    blade.closePath();
    const spade = new THREE.ExtrudeGeometry(blade,{depth:0.024,bevelSize:0.012,bevelThickness:0.01,bevelSegments:2,curveSegments:6});
    const pos = spade.getAttribute('position');
    for(let i=0;i<pos.count;i++) pos.setZ(i,pos.getZ(i)+pos.getX(i)**2*1.8);
    spade.computeVertexNormals();
    this.tool.add(new THREE.Mesh(spade,steel));
    const rod = (x:number,y:number,length:number,r:number,angle:number,material:THREE.Material) => {
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r,r,length,10),material);
      mesh.position.set(x,y,0.025);
      mesh.rotation.z = angle;
      this.tool.add(mesh);
    };
    rod(0,0.79,0.78,0.032,0,wood);
    rod(0,0.4,0.24,0.044,0,steel);
    rod(0,0.53,0.04,0.041,0,grip);
    for(const side of [-1,1]) rod(side*0.052,1.24,0.21,0.023,-side*0.56,steel);
    rod(0,1.33,0.25,0.036,Math.PI/2,grip);
    this.add(this.tool);
    this.traverse(child => {child.userData.ignorePlacementRaycast=true; child.raycast=()=>{};});
  }
  swing() { this.strike = performance.now(); }
  aim(point: THREE.Vector3,camera: THREE.Camera,radius:number) {
    const t = Math.min(1,(performance.now()-this.strike)/420);
    const swing = Math.sin(t * Math.PI);
    this.position.copy(point);
    this.rotation.y = Math.atan2(camera.position.x-point.x,camera.position.z-point.z);
    this.scale.setScalar(THREE.MathUtils.clamp(radius,0.65,2));
    this.tool.rotation.set(0.38+0.37*swing,0.19,-0.56+0.38*swing);
    this.tool.position.y = 0.08-0.32*swing;
  }
  dispose() {
    const materials = new Set<THREE.Material>();
    this.traverse(child => {
      if (child instanceof THREE.Mesh) { child.geometry.dispose(); materials.add(child.material); }
    });
    for(const m of materials) m.dispose();
    this.removeFromParent();
  }
}
