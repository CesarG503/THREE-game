import type { Point } from "./daySync.js"
import type { Portal } from "./playRoom.js"

// Sweep the player's centre through the portal in local coordinates. Only
// non-members call this. Returning undefined means the move is unobstructed.
export function clipPortal(p:Portal, from:Point, to:Point, margin=0):Point|undefined {
  const o=p.position
  if (to.y<o.y-.3 || to.y>o.y+p.height) return
  const w=p.width/2+margin,h=p.depth/2+margin
  const reach=w+h
  if(Math.min(from.x,to.x)>o.x+reach || Math.max(from.x,to.x)<o.x-reach ||
     Math.min(from.z,to.z)>o.z+reach || Math.max(from.z,to.z)<o.z-reach)return
  const c=Math.cos(p.yaw),s=Math.sin(p.yaw)
  const local=(v:Point)=>({x:(v.x-o.x)*c-(v.z-o.z)*s,z:(v.x-o.x)*s+(v.z-o.z)*c})
  const world=(x:number,z:number)=>({x:o.x+x*c+z*s,y:to.y,z:o.z+z*c-x*s})
  const a=local(from),b=local(to)
  const dx=b.x-a.x,dz=b.z-a.z
  const above=from.y>o.y+p.height || from.y<o.y-.3
  const skin=.005
  if(p.shape==="square") {
    const inside=(v:typeof a)=>Math.abs(v.x)<=w && Math.abs(v.z)<=h
    if(above || inside(a)){
      if(!inside(b))return
      const ref=inside(a)?a:b
      return w-Math.abs(ref.x)<h-Math.abs(ref.z)
        ?world((Math.sign(ref.x)||1)*(w+skin),b.z)
        :world(b.x,(Math.sign(ref.z)||1)*(h+skin))
    }
    if(!dx && Math.abs(a.x)>w || !dz && Math.abs(a.z)>h) return
    const tx=dx?(-Math.sign(dx)*w-a.x)/dx:-Infinity
    const tz=dz?(-Math.sign(dz)*h-a.z)/dz:-Infinity
    const endX=dx?(Math.sign(dx)*w-a.x)/dx:Infinity
    const endZ=dz?(Math.sign(dz)*h-a.z)/dz:Infinity
    if(Math.max(tx,tz,0)>Math.min(1,endX,endZ)) return
    return tx>tz?world(-Math.sign(dx)*(w+skin),b.z):world(b.x,-Math.sign(dz)*(h+skin))
  }
  const x=a.x/w,z=a.z/h,u=dx/w,v=dz/h
  const start=x*x+z*z-1
  if(above || start<=0){
    const r=Math.hypot(b.x/w,b.z/h)
    if(r>1) return
    const ref=start<=0?a:b
    const d=Math.hypot(ref.x/w,ref.z/h)
    return d?world(ref.x*(1+skin/w)/d,ref.z*(1+skin/h)/d):world(w+skin,0)
  }
  const dot=x*u+z*v,len=u*u+v*v,det=dot*dot-len*start
  if(dot>=0 || det<0 || !len)return
  const t=(-dot-Math.sqrt(det))/len
  if(t<0 || t>1)return
  // Keep tangential motion, so walking diagonally slides along the wall.
  const nx=(x+t*u)/w,nz=(z+t*v)/h
  const normal=Math.hypot(nx,nz)
  const amount=skin/normal-(1-t)*(nx*dx+nz*dz)/(normal*normal)
  return world(b.x+nx*amount,b.z+nz*amount)
}
