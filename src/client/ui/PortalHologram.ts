import * as THREE from "three"
import type { Portal } from "../../../server/shared/playRoom"
import { sideLayout } from "../../../server/shared/portalTeams"

// One mask atlas per portal, built only when the team layout changes.
function teamNames(sides: NonNullable<Portal["sides"]>) {
  const cols = Math.ceil(Math.sqrt(sides.length / 4))
  const rows = Math.ceil(sides.length / cols)
  const width = Math.min(512, Math.floor(2048 / cols))
  const height = Math.floor(width / 4)
  const canvas = document.createElement("canvas")
  canvas.width = cols * width
  canvas.height = rows * height
  const ctx = canvas.getContext("2d")!
  ctx.textAlign = "center"
  ctx.textBaseline = "middle"
  ctx.font = '900 ' + Math.round(height * .57) + 'px system-ui, sans-serif'
  ctx.fillStyle = "#fff"
  sides.forEach(({name}, i) => {
    const title = Array.from(name.toLocaleUpperCase("es"))
    const label = title.length > 16 ? title.slice(0, 15).join("") + "…" : title.join("")
    ctx.fillText(label, (i % cols + .5) * width, (Math.floor(i / cols) + .53) * height, width * .85)
  })
  const texture = new THREE.CanvasTexture(canvas)
  texture.anisotropy = 4
  return { texture, tiles: new THREE.Vector2(cols, rows) }
}

// XY is the portal's floor. All sections share one draw call and the same
// normalized boundaries used by the server to reserve a seat.
export function portalHologram(p: Portal) {
  if (!p.sides?.length) return
  const vertices: number[] = [], colors: number[] = [], panels: number[] = []
  const floors: number[] = [], walls: number[] = []
  const sections = sideLayout(p.sides)
  const names = teamNames(p.sides)
  const ellipse = p.shape === "circle"
  for (const [i, side] of p.sides.entries()) {
    const {left, right, depth} = sections[i]!
    const color = new THREE.Color(side.color).convertLinearToSRGB()
    const start = vertices.length
    const steps = ellipse ? Math.max(4, Math.ceil((right-left)*48)) : 1
    const samples = Array.from({length:steps+1}, (_,k) => left+(right-left)*k/steps)
    if (ellipse) {
      const cut = Math.sqrt(1-depth*depth)
      for (const edge of [-cut,cut]) if (edge>left && edge<right) samples.push(edge)
      samples.sort((a,b) => a-b)
    }
    const edge = (x:number) => p.depth*.5*(ellipse ? Math.min(depth,Math.sqrt(Math.max(0,1-x*x))) : depth)
    const wall = (x:number,y:number,u:number,v:number) => {
      const n = vertices.length/3
      walls.push(n,n+1,n+2,n+3,n+4,n+5)
      vertices.push(x,y,0,u,v,0,u,v,.54,x,y,0,u,v,.54,x,y,.54)
    }
    for (let j=1; j<samples.length; j++) {
      const a=samples[j-1]!, b=samples[j]!, x=a*p.width/2, u=b*p.width/2, y=edge(a), v=edge(b)
      const n = vertices.length/3
      floors.push(n,n+1,n+2,n+3,n+4,n+5)
      vertices.push(x,-y,0,u,-v,0,u,v,0,x,-y,0,u,v,0,x,y,0)
      wall(x,y,u,v)
      wall(x,-y,u,-v)
      if (j===1) wall(x,-y,x,y)
      // Shared seams have a single veil, including unequal section depths.
      if (j===samples.length-1) {
        const other = sections[i+1]
        const shared = other ? Math.min(v,other.depth*p.depth/2) : 0
        if (shared===0) wall(u,-v,u,v)
        else if (shared<v) { wall(u,-v,u,-shared); wall(u,shared,u,v) }
      }
    }
    for (let j=start; j<vertices.length; j+=3) {
      colors.push(color.r,color.g,color.b)
      panels.push((left+right)*p.width/4,(right-left)*p.width/4,depth*p.depth/2,i)
    }
  }
  const geometry = new THREE.BufferGeometry()
  // Draw all translucent walls after the floor, including at oblique angles.
  geometry.setIndex(floors.concat(walls))
  geometry.setAttribute("position",new THREE.Float32BufferAttribute(vertices,3))
  geometry.setAttribute("color",new THREE.Float32BufferAttribute(colors,3))
  geometry.setAttribute("panel",new THREE.Float32BufferAttribute(panels,4))
  const material = new THREE.ShaderMaterial({
    uniforms: {
      time:{value:0}, selected:{value:-1}, labels:{value:names.texture}, tiles:{value:names.tiles},
      radius:{value:new THREE.Vector2(p.width/2,p.depth/2)}, ellipse:{value:ellipse}
    },
    vertexColors:true, transparent:true, depthWrite:false, side:THREE.DoubleSide,
    vertexShader:`attribute vec4 panel;
      varying vec3 tint, local;
      varying vec4 region; varying float facing;
      void main(){
        tint=color; local=position; region=panel;
        facing=dot(cameraPosition-modelMatrix[3].xyz,modelMatrix[1].xyz)>0.?-1.:1.;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`uniform float time,selected;
      uniform vec2 radius,tiles;
      uniform bool ellipse;
      uniform sampler2D labels;
      varying vec3 tint, local;
      varying vec4 region; varying float facing;
      float line(float d,float width){
        float aa=max(.001,fwidth(d)*.65);
        return 1.-smoothstep(width-aa,width+aa,abs(d));
      }
      void main(){
        float team=floor(region.w+.5);
        float mine=1.-step(.1,abs(team-selected));
        vec3 neon=mix(tint,vec3(1.),.22);
        vec3 base=vec3(.018,.042,.085);
        float h=local.z/.54;
        if(h>.0001){
          float fade=(1.-h)*(1.-h);
          float band=line(h-.975,.018);
          float scan=line(h-fract(time*.42),.009);
          gl_FragColor=vec4(mix(tint,neon,band),.02+.27*fade+.46*band+.09*scan+.08*mine);
          return;
        }
        vec2 q=local.xy-vec2(region.x,0.);
        vec2 halfSize=region.yz;
        vec2 inset=halfSize-abs(q);
        float d=min(min(inset.x,inset.y),(inset.x+inset.y-.15)*.7071);
        if(ellipse) d=min(d,(1.-length(local.xy/radius))*min(radius.x,radius.y));
        float unit=min(1.,min(halfSize.x,halfSize.y)*2.);
        float rail=line(d-.075*unit,.018*unit);
        float inner=line(d-.131*unit,.006*unit);
        float glow=exp(-6.*max(d,0.)/unit);
        float field=smoothstep(.028*unit,.06*unit,d);
        float breath=.5+.5*sin(time*2.3);
        float wash=.35+.23*glow+.14*mine+.07*mine*breath;
        vec3 ink=mix(base,tint,wash);
        ink+=.025*tint*cos(3.14*q.y/halfSize.y);
        ink=mix(base,ink,field);
        ink=mix(ink,neon,rail+.36*inner);
        // Stencilled name and two pairs of short inward chevrons.
        float size=min(1.65,min(halfSize.x*.89,halfSize.y*1.16));
        vec2 uv=q*facing/size;
        vec2 tile=vec2(mod(team,tiles.x),tiles.y-1.-floor(team/tiles.x));
        vec2 maskUV=uv*vec2(.5,2.)+.5;
        float text=texture2D(labels,(tile+clamp(maskUV,.01,.99))/tiles).a;
        float chevron=abs(uv.y)+abs(uv.x)*.43-.53+.035*mine*breath;
        float arrows=(line(chevron,.026)+.42*line(chevron-.102,.017))*(1.-smoothstep(.22,.24,abs(uv.x)));
        float dash=line(abs(uv.y)-.42,.011)*(1.-smoothstep(.54,.57,abs(uv.x)))*smoothstep(.33,.37,abs(uv.x));
        ink=mix(ink,neon,(arrows+dash)*field*(.71+.25*mine));
        ink=mix(ink,vec3(1.),text*field);
        gl_FragColor=vec4(ink,.91+.09*max(text,rail));
      }`
  })
  material.forceSinglePass = true
  material.addEventListener("dispose", () => names.texture.dispose())
  const mesh = new THREE.Mesh(geometry,material)
  mesh.userData.ignoreRaycast=true
  mesh.raycast=()=>{}
  mesh.position.z=.012
  mesh.renderOrder=2
  return mesh
}
