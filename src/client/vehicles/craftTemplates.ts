import type { VehicleTemplate } from "./vehicleTemplates";
import { part, bar, guard } from "./partKit";
import { DEFAULT_HANDLING, familyProfiles, normalizeVehicle, type Vec3, type VehiclePart, type VehicleController } from "../../../server/shared/vehicleContract";

const ink = "#27343b", cream = "#f4e6c8", glass = "#8fd5df", red = "#f15b4c", light = "#fff2c6", metal = "#b7c9c9";
const p = part;
const profile = (c: VehicleController) => familyProfiles(c).find(x => x.id === "arcade")!;
const seats = (positions: Vec3[]) => positions.map((position, i) => ({ id: ["driver", "passenger", "passenger2", "passenger3"][i], position, pose: "sit" }));
const seatParts = (x: number, y: number, z: number, suffix: string): VehiclePart[] => [
 p(`almohadon-${suffix}`, "Almohadón", "box", [x,y-0.08,z], [0.42,0.14,0.46], ink, "matte", {mirror:true,bevel:0.04}),
 p(`respaldo-${suffix}`, "Respaldo", "box", [x,y+0.23,z+0.25], [0.42,0.62,0.1], ink, "matte", {mirror:true,bevel:0.04}),
 p(`detalle-asiento-${suffix}`, "Costura del asiento", "box", [x,y+0.23,z+0.194], [0.17,0.42,0.015], cream, "matte", {mirror:true})
];
const wheel = (id: string, position: Vec3, radius: number, width: number, steer: boolean, drive = false, handbrake = false) => ({ id, position, radius, width, steer, drive, handbrake, style: "road", color: metal });
const cams = (distance:number, height:number, eye:Vec3, extra:Vec3, name:string) => [
 {id:"seguimiento",name:"Seguimiento",kind:"chase",position:[0,height,distance],pitch:-10,yaw:0,fov:70},
 {id:"cabina",name:"Cabina",kind:"mount",position:eye,pitch:-4,yaw:0,fov:80,seat:"driver"},
 {id:"detalle",name,kind:"mount",position:extra,pitch:-5,yaw:0,fov:78}
];
const logic = (c:VehicleController) => ({...profile(c).drive,jumpForce:0,maxConsumableUse:240,consumableUse:240});
const handling = (c:VehicleController, mass:number) => ({...DEFAULT_HANDLING,...profile(c).handling,mass,...(c === "wheeled" ? {centerOfMass:[0,-0.42,0]} : {})});
const feel = (sound:string,dust=false) => ({camera:0.5,impacts:0.5,dust,sound,soundPitch:1});

const auto: VehiclePart[] = [
 p("piso","Piso","box",[0,-0.52,0],[1.5,0.12,3.55],ink,"matte",{bevel:0.04}),
 p("capo","Capó","box",[0,-0.19,-1.36],[1.68,0.44,1.02],"#e58148","paint",{bevel:0.1}),
 p("baul","Portón inferior","profile",[0,-0.22,1.48],[1.64,0.5,0.68],"#e58148","paint",{points:[[-0.5,-0.5],[0.5,-0.5],[0.5,0.5],[-0.35,0.5],[-0.5,0.25]]}),
 p("puerta","Puerta trasera","box",[0.81,-0.22,0.81],[0.08,0.48,1.06],"#e58148","paint",{mirror:true,bevel:0.025}),p("puerta-der","Puerta del acompañante","box",[0.81,-0.22,-0.43],[0.08,0.48,1.42],"#e58148","paint",{bevel:0.025}),
 p("puerta-izq","Puerta del conductor","box",[-0.81,-0.22,-0.43],[0.08,0.48,1.42],"#e58148","paint",{bevel:0.025,follows:"puerta-conductor"}),
 p("techo","Techo","box",[0,0.69,0.12],[1.45,0.12,1.85],cream,"paint",{bevel:0.06}),
 bar("parante-0","Parante delantero",[0.75,-0.02,-1.18],[0.68,0.66,-0.72],0.055,cream,"metal",{mirror:true}),
 bar("parante-1","Parante central",[0.75,-0.02,0.27],[0.68,0.66,0.3],0.055,cream,"metal",{mirror:true}),
 bar("parante-2","Parante trasero",[0.75,-0.02,1.62],[0.68,0.66,0.92],0.055,cream,"metal",{mirror:true}),
 p("parabrisas","Parabrisas","box",[0,0.32,-0.95],[1.31,0.82,0.025],glass,"glass",{rotation:[34,0,0]}),
 p("luneta","Luneta","box",[0,0.32,1.27],[1.3,0.96,0.025],glass,"glass",{rotation:[-46,0,0]}),
 p("vidrio-del","Vidrio delantero","box",[0.735,0.32,-0.31],[0.018,0.53,0.76],glass,"glass"),p("vidrio-izq","Vidrio del conductor","box",[-0.735,0.32,-0.31],[0.018,0.53,0.76],glass,"glass",{follows:"puerta-conductor"}),
 p("vidrio-tra","Vidrio trasero","box",[0.735,0.32,0.72],[0.018,0.53,0.65],glass,"glass",{mirror:true}),
 p("tablero","Tablero","box",[0,-0.04,-0.79],[1.35,0.14,0.25],ink,"matte",{bevel:0.03}),
 p("volante","Volante","tube",[-0.36,0.03,-0.58],[0.035,0.3,0.3],ink,"rubber",{rotation:[20,90,0],follows:"steering"}),
 ...seatParts(0.36,-0.38,-0.15,"del"), ...seatParts(0.36,-0.38,0.72,"tra"),
 p("parrilla","Parrilla","box",[0,-0.25,-1.885],[0.75,0.16,0.025],ink,"matte"),
 p("faro","Faro","box",[0.59,-0.12,-1.89],[0.33,0.16,0.025],light,"light",{mirror:true,bevel:0.02,signal:"head"}),
 p("piloto","Luz trasera","box",[0.63,-0.08,1.9],[0.25,0.19,0.025],red,"light",{mirror:true,signal:"tail"}),
 p("placa","Placa","box",[0,-0.33,1.91],[0.42,0.1,0.02],cream),
 p("paragolpes-del","Paragolpes delantero","box",[0,-0.43,-1.92],[1.68,0.14,0.14],ink,"rubber",{bevel:0.02}),
 p("paragolpes-tra","Paragolpes trasero","box",[0,-0.43,1.92],[1.68,0.14,0.14],ink,"rubber",{bevel:0.02}),
 p("manija-del","Manija delantera","box",[0.86,-0.02,-0.16],[0.025,0.035,0.18],ink,"matte"),p("manija-izq","Manija del conductor","box",[-0.86,-0.02,-0.16],[0.025,0.035,0.18],ink,"matte",{follows:"puerta-conductor"}),
 p("manija-tra","Manija trasera","box",[0.86,-0.02,0.8],[0.025,0.035,0.18],ink,"matte",{mirror:true}),
 p("espejo","Espejo","box",[0.84,0.17,-0.75],[0.1,0.12,0.16],ink,"matte",{mirror:true,bevel:0.025}),
 ...[-1.22,1.2].map((z,i)=>p(`guardabarros-${i}`,"Borde de rueda","profile",[0.855,-0.42,z],[0.035,0.76,0.76],cream,"paint",{mirror:true,points:guard(20,160,0.045)})),
 ...[-0.15,0.72].map((z,i)=>p(`junta-${i}`,"Junta de puerta","box",[0.857,-0.24,z+0.45],[0.012,0.4,0.018],ink,"matte",{mirror:true})),
 p("franja","Franja del capó","box",[0,-0.0,-1.37],[0.12,0.015,0.75],cream),
];

auto.push(
 p("estribo-oscuro","Banda inferior","box",[0.86,-0.46,0.0],[0.04,0.13,2.25],ink,"matte",{mirror:true,bevel:0.02}),
 ...[-1,1].map((side,i)=>p(`retorno-paragolpes-${i}`,"Esquina de paragolpes","box",[0.78,-0.43,side*1.82],[0.17,0.14,0.3],ink,"rubber",{mirror:true,bevel:0.04})),
 p("marco-faro","Marco de faro","box",[0.59,-0.12,-1.879],[0.39,0.22,0.025],ink,"matte",{mirror:true}),
 p("marco-piloto","Marco de piloto","box",[0.63,-0.08,1.885],[0.31,0.25,0.025],ink,"matte",{mirror:true}),
 p("marco-placa","Marco de placa","box",[0,-0.33,1.895],[0.49,0.16,0.02],ink,"matte"),
 p("reloj", "Instrumento", "cylinder", [-0.36,0.02,-0.64], [0.02,0.1,0.1], "#26333c","matte",{rotation:[0,90,0]}),
 p("aguja", "Aguja", "box", [-0.352,0.03,-0.627], [0.009,0.06,0.005], light,"light",{rotation:[0,0,-28]}),
 p("limpiaparabrisas", "Limpiaparabrisas", "box", [0,0.03,-0.75], [0.8,0.02,0.025], ink,"matte"),
 p("emblema-frontal", "Detalle frontal", "box", [0,-0.11,-1.906], [0.1,0.04,0.012], cream)
);

const heli: VehiclePart[] = [
 p("piso","Piso de cabina","box",[0,-0.65,-0.65],[1.55,0.18,2.7],"#278e91","paint",{bevel:0.06}),
 p("nariz","Nariz redondeada","profile",[0,-0.36,-1.5],[1.48,0.64,1.35],"#278e91","paint",{points:[[0.5,-0.45],[-0.18,-0.5],[-0.35,-0.42],[-0.46,-0.27],[-0.5,-0.06],[-0.48,0.15],[-0.4,0.34],[-0.27,0.46],[-0.08,0.5],[0.5,0.5]],bevel:0.025}),
 p("trasera","Mamparo","box",[0,0,0.73],[1.48,1.4,0.12],"#278e91","paint",{bevel:0.05}),
 p("techo","Techo de cabina","box",[0,0.72,-0.55],[1.48,0.12,2.5],cream,"paint",{bevel:0.06}),
 p("lateral","Umbral","box",[0.76,-0.43,-0.55],[0.08,0.35,2.5],"#278e91","paint",{mirror:true}),
 ...[-1.6,-0.4,0.65].map((z,i)=>bar(`marco-${i}`,"Marco de cabina",[0.75,-0.3,z],[0.68,0.7,z+0.12],0.055,cream,"metal",{mirror:true})),
 p("frente-vidrio","Cristal frontal","box",[0,0.14,-1.68],[1.28,1.08,0.025],glass,"glass",{rotation:[26,0,0]}),
 p("ventana","Ventana lateral","box",[0.72,0.22,-0.91],[0.02,0.88,1.07],glass,"glass",{mirror:true,rotation:[0,0,4]}),
 p("puerta-vidrio","Cristal de puerta","box",[0.72,0.22,0.13],[0.02,0.88,0.91],glass,"glass",{mirror:true,rotation:[0,0,4]}),
 p("tablero","Tablero","box",[0,0.0,-1.24],[1.24,0.2,0.24],ink,"matte",{bevel:0.03}),
 ...seatParts(0.36,-0.47,-0.48,"cabina"),
 bar("mando","Mando",[-0.36,-0.51,-0.95],[-0.36,-0.05,-0.95],0.05,ink,"metal",{follows:"steering"}),
 p("manija","Manija","box",[0.77,0.0,0.32],[0.025,0.04,0.18],ink,"matte",{mirror:true}),
 p("motor","Cubierta del motor","box",[0,0.82,0.21],[0.85,0.25,0.9],"#278e91","paint",{bevel:0.08}),
 p("cola","Brazo de cola","profile",[0,0.06,1.93],[0.42,0.68,2.48],"#278e91","paint",{points:[[-0.5,-0.5],[0.5,-0.21],[0.5,0.19],[-0.5,0.5]]}),
 p("transicion-cola","Transición de cola","profile",[0,0.03,1.02],[0.92,1.1,0.7],"#278e91","paint",{points:[[-0.5,-0.5],[0.5,-0.27],[0.5,0.28],[-0.5,0.5]]}),
 
 p("deriva","Deriva","profile",[0,0.42,3.1],[0.12,1.0,0.65],cream,"paint",{points:[[-0.5,-0.5],[0.25,-0.5],[0.5,0.5],[0.1,0.5]]}),
 p("patin","Patín","cylinder",[0.72,-1.25,-0.35],[3.2,0.1,0.1],ink,"metal",{rotation:[0,90,0],mirror:true}),
 ...[-1.15,0.42].map((z,i)=>bar(`soporte-${i}`,"Soporte de patín",[0.55,-0.65,z],[0.72,-1.22,z],0.07,metal,"metal",{mirror:true})),
 bar("mastil","Mástil",[0,0.84,-0.4],[0,1.2,-0.4],0.1,ink),
 p("buje-principal","Buje principal","sphere",[0,1.25,-0.4],[0.2,0.1,0.2],ink,"metal",{follows:"principal"}),
 p("palas-principales","Palas principales","box",[0,1.25,-0.4],[7.2,0.035,0.22],ink,"matte",{follows:"principal"}),
 p("buje-cola","Buje de cola","sphere",[0.22,0.3,2.9],[0.1,0.15,0.15],ink,"metal",{follows:"cola"}),
 p("palas-cola","Palas de cola","box",[0.22,0.3,2.9],[0.035,1.1,0.12],ink,"matte",{follows:"cola"}),
 p("faro","Faro","box",[0.48,-0.32,-1.93],[0.24,0.13,0.025],light,"light",{mirror:true}),
 p("piloto","Luz de cola","box",[0,0.12,3.24],[0.18,0.1,0.025],red,"light"),
 p("espejo","Espejo","box",[0.79,0.04,-1.45],[0.08,0.14,0.15],ink,"matte",{mirror:true}),
 p("rejilla","Rejilla del motor","box",[0.44,0.83,0.25],[0.02,0.12,0.4],ink,"matte",{mirror:true}),
];

heli.push(
 bar("franja-cabina","Franja lateral naranja",[0.79,-0.38,-1.5],[0.79,-0.38,0.7],0.10,red,"paint",{mirror:true}),
 bar("franja-transicion","Franja de transición",[0.47,0.06,0.84],[0.22,0.06,1.58],0.09,red,"paint",{mirror:true}),
 bar("franja-cola","Franja de cola",[0.22,0.06,1.58],[0.22,0.06,3.08],0.08,cream,"paint",{mirror:true}),
 p("reloj", "Instrumento", "cylinder", [-0.36,0.02,-1.115], [0.02,0.13,0.13], "#26333c","matte",{rotation:[0,90,0]}),
 p("aguja", "Aguja", "box", [-0.352,0.03,-1.1], [0.009,0.074,0.005], light,"light",{rotation:[0,0,-28]}),
 p("franja-nariz", "Franja de nariz", "box", [0,-0.19,-1.94], [0.22,0.08,0.02], cream),
 p("escalon", "Estribo", "box", [0.82,-0.78,0.0], [0.2,0.06,0.8], metal,"metal",{mirror:true})
);

const boat: VehiclePart[] = [
 p("quilla","Casco central","profile",[0,-0.22,-0.18],[0.08,0.92,4.72],"#287c93","paint",{points:[[-0.5,-0.1],[-0.44,-0.26],[-0.3,-0.4],[-0.15,-0.48],[0.5,-0.46],[0.5,0.31],[-0.5,0.5]]}),
 p("casco-medio","Casco medio","profile",[0,-0.22,0.19],[0.72,0.9,3.98],"#287c93","paint",{points:[[-0.5,-0.2],[-0.4,-0.38],[-0.25,-0.48],[0.5,-0.46],[0.5,0.31],[-0.5,0.45]]}),
 p("casco-ancho","Casco de popa","profile",[0,-0.22,0.56],[1.72,0.88,3.22],"#287c93","paint",{points:[[-0.5,-0.28],[-0.35,-0.46],[0.5,-0.46],[0.5,0.31],[-0.5,0.4]]}),
 p("costado-proa","Costado convergente","profile",[0.43,-0.21,-1.76],[0.10,0.84,1.7],"#287c93","paint",{mirror:true,rotation:[0,31,0],points:[[-0.5,-0.12],[0.5,-0.42],[0.5,0.38],[-0.5,0.5]]}),
 bar("borda-del","Borda de proa",[0.03,0.24,-2.52],[0.86,0.16,-1.05],0.11,red,"paint",{mirror:true}),
 bar("borda-tra","Borda lateral",[0.86,0.16,-1.05],[0.86,0.06,2.15],0.11,red,"paint",{mirror:true}),
 p("espejo-pop","Espejo de popa","box",[0,-0.08,2.1],[1.7,0.62,0.12],"#287c93","paint",{bevel:0.03}),
 p("piso","Piso de bañera","box",[0,-0.22,0.35],[1.58,0.1,3.35],cream,"matte"),
 p("proa","Cubierta de proa","profile",[0,0.16,-1.7],[0.08,1.62,1.65],cream,"paint",{rotation:[0,0,90],points:[[-0.5,0],[0.5,-0.5],[0.5,0.5]]}),
 p("tablero","Consola","box",[-0.36,0,-0.91],[0.67,0.42,0.3],ink,"matte",{bevel:0.03}),
 p("volante","Timón","tube",[-0.36,0.25,-0.73],[0.035,0.3,0.3],ink,"rubber",{rotation:[25,90,0],follows:"steering"}),
 p("parabrisas","Parabrisas","box",[0,0.38,-1.13],[1.52,0.52,0.025],glass,"glass",{rotation:[-15,0,0]}),
 bar("marco","Marco del parabrisas",[0.75,0.12,-1.2],[0.75,0.63,-1.06],0.035,metal,"metal",{mirror:true}),
 bar("marco-superior","Marco superior",[-0.75,0.63,-1.06],[0.75,0.63,-1.06],0.035,metal),
 p("base-piloto","Base del asiento","box",[-0.4,-0.12,-0.33],[0.42,0.22,0.45],cream,"matte",{bevel:0.03}),
 p("asiento-piloto","Asiento del piloto","box",[-0.4,0,-0.33],[0.44,0.12,0.46],ink,"matte",{bevel:0.04}),
 p("respaldo-piloto","Respaldo del piloto","box",[-0.4,0.25,-0.08],[0.44,0.52,0.1],ink,"matte",{bevel:0.04}),
 p("base-banco","Base del banco","box",[0,-0.12,0.94],[1.28,0.22,0.47],cream,"matte",{bevel:0.04}),
 p("banco","Banco de popa","box",[0,0,0.94],[1.3,0.12,0.48],ink,"matte",{bevel:0.04}),
 p("respaldo-banco","Respaldo del banco","box",[0,0.25,1.2],[1.3,0.52,0.1],ink,"matte",{bevel:0.04}),
 p("motor","Motor fuera de borda","box",[0,-0.08,2.39],[0.5,0.64,0.48],ink,"paint",{bevel:0.09}),
 p("tapa-motor","Tapa de motor","box",[0,0.27,2.39],[0.53,0.18,0.51],cream,"paint",{bevel:0.05}),
 p("pata-motor","Pata del motor","box",[0,-0.49,2.52],[0.18,0.38,0.22],metal,"metal"),
 p("helice-motor","Hélice sumergida","box",[0,-0.64,2.56],[0.45,0.06,0.08],ink,"metal"),
 p("luz-proa","Luz de proa","box",[0,0.14,-2.35],[0.15,0.07,0.09],light,"light"),
 p("luz-popa","Luz de popa","box",[0.7,0.22,2.1],[0.15,0.08,0.03],red,"light",{mirror:true}),
 p("cornamusa","Cornamusa","box",[0.66,0.27,1.75],[0.2,0.05,0.06],metal,"metal",{mirror:true}),
 bar("pasamanos","Pasamanos",[0.76,0.24,0.2],[0.76,0.24,1.35],0.035,metal,"metal",{mirror:true}),

 ...[0,1,2,3].map(i=>p(`linea-piso-${i}`,"Junta del piso","box",[0,-0.161,-0.55+i*0.65],[1.5,0.012,0.015],"#b89f76","matte")),
 p("indicador", "Indicador", "cylinder", [-0.36,0.23,-0.74], [0.02,0.12,0.12], "#26333c","matte",{rotation:[0,90,0]}),
 p("aguja", "Aguja", "box", [-0.352,0.24,-0.727], [0.009,0.072,0.005], light,"light",{rotation:[0,0,-28]}),
];
boat.push(
 p("franja-proa","Franja crema de proa","profile",[0.5,-0.4,-1.745],[0.025,0.16,1.6],cream,"paint",{mirror:true,rotation:[0,31,0],points:[[0.156,-0.5],[0.5,-0.5],[0.5,0.5],[-0.5,0.5]]}),
 p("franja-casco","Franja crema del casco","box",[0.866,-0.4,0.52],[0.025,0.16,3.17],cream,"paint",{mirror:true}),
 p("pedestal-consola","Pedestal de consola","box",[-0.36,-0.12,-0.91],[0.62,0.26,0.28],cream,"paint",{bevel:0.03}),

 p("manija-motor", "Manija del motor", "box", [0,0.39,2.39], [0.3,0.05,0.06], ink,"matte"),
 p("borde-popa", "Borde de popa", "box", [0,0.26,2.1], [1.65,0.06,0.1], cream),

);

const plane: VehiclePart[] = [
 p("piso","Piso","box",[0,-0.53,-0.6],[0.95,0.14,2.9],"#d9a343","paint",{bevel:0.04}),
 p("nariz","Capó redondeado","lathe",[0,-0.08,-1.94],[1.4,1.05,1.02],"#d9a343","paint",{rotation:[0,-90,0],points:[[0,-0.5],[0.32,-0.5],[0.43,-0.46],[0.49,-0.36],[0.5,-0.2],[0.5,0.5]]}),
 p("cola","Fuselaje trasero","profile",[0,-0.06,1.75],[0.42,1.05,2.35],cream,"paint",{points:[[-0.5,-0.5],[0.5,-0.17],[0.5,0.21],[-0.5,0.5]]}),
 p("cola-base","Transición del fuselaje","profile",[0,-0.12,1.18],[0.86,0.92,1.3],cream,"paint",{points:[[-0.5,-0.5],[0.5,-0.3],[0.5,0.31],[-0.5,0.5]]}),
 p("panel-cola","Panel lateral de cola","profile",[0.32,-0.06,1.73],[0.07,1.04,2.37],cream,"paint",{mirror:true,rotation:[0,-7,0],points:[[-0.5,-0.5],[0.5,-0.17],[0.5,0.21],[-0.5,0.5]]}),
 p("costado","Costado de cabina","box",[0.49,-0.37,-0.25],[0.08,0.34,2.1],"#d9a343","paint",{mirror:true}),
 p("techo","Techo","box",[0,0.82,-0.2],[1.04,0.12,2.16],cream,"paint",{bevel:0.04}),
 ...[-1.1,0.76].map((z,i)=>bar(`parante-${i}`,"Parante de cabina",[0.48,-0.21,z],[0.48,0.78,z+0.1],0.045,cream,"metal",{mirror:true})),
 p("parabrisas","Parabrisas","box",[0,0.32,-1.08],[0.88,0.8,0.025],glass,"glass",{rotation:[-8,0,0]}),
 p("ventana","Ventana lateral","box",[0.49,0.33,-0.2],[0.02,0.78,1.6],glass,"glass",{mirror:true}),
 p("tablero","Tablero","box",[0,-0.08,-0.89],[0.87,0.15,0.22],ink,"matte",{bevel:0.025}),
 ...seatParts(0.24,-0.38,-0.08,"cabina"),
 p("mando","Volante de mando","tube",[-0.24,0.02,-0.7],[0.035,0.22,0.22],ink,"rubber",{rotation:[0,90,0],follows:"steering"}),
 p("ala","Ala alta","box",[2.14,0.9,-0.3],[3.42,0.16,1.5],cream,"paint",{mirror:true,bevel:0.05}),
 p("punta-ala","Punta de ala","sphere",[3.86,0.9,-0.3],[0.38,0.19,1.48],"#b95740","paint",{mirror:true}),
 bar("montante","Montante de ala",[0.46,-0.42,0.5],[2.6,0.82,-0.2],0.055,metal,"metal",{mirror:true}),
 bar("montante-del","Montante delantero",[0.46,-0.42,-0.6],[2.6,0.82,-0.75],0.045,metal,"metal",{mirror:true}),
 p("estabilizador","Estabilizador horizontal","box",[0,0.29,2.48],[2.65,0.1,0.72],cream,"paint",{bevel:0.03}),
 p("deriva","Deriva","profile",[0,0.57,2.43],[0.12,0.93,0.8],"#b95740","paint",{points:[[-0.5,-0.5],[0.5,-0.5],[0.42,0.5],[0.05,0.5]],bevel:0.02}),
 bar("tren-principal","Tren principal",[0.37,-0.48,0.6],[1,-0.85,0.6],0.07,metal,"metal",{mirror:true}),
 bar("tren-delantero","Tren delantero",[0,-0.48,-1.7],[0,-0.85,-1.7],0.07,metal),
 p("buje","Cono de hélice","sphere",[0,0,-2.72],[0.32,0.32,0.4],ink,"metal",{follows:"helice"}),
 p("palas","Palas de hélice","box",[0,0,-2.8],[0.13,1.8,0.045],ink,"matte",{follows:"helice"}),
 p("faro","Faro","box",[0.32,-0.15,-2.55],[0.16,0.13,0.025],light,"light",{mirror:true}),
 p("luz-ala","Luz de punta","box",[3.88,0.91,-1.03],[0.15,0.08,0.03],red,"light",{mirror:true}),
 p("luz-cola","Luz de cola","box",[0,0.32,2.85],[0.12,0.08,0.025],red,"light"),
 p("rejilla","Rejilla de capó","box",[0.48,-0.08,-1.92],[0.02,0.2,0.5],ink,"matte",{mirror:true}),
 p("manija","Manija","box",[0.54,-0.18,0.3],[0.025,0.04,0.17],ink,"matte",{mirror:true}),

];

plane.push(
 p("carenado-rueda","Carenado de rueda principal","sphere",[1,-0.78,0.6],[0.24,0.32,0.58],cream,"paint",{mirror:true}),
 p("carenado-nariz","Carenado de rueda delantera","sphere",[0,-0.78,-1.7],[0.23,0.32,0.55],cream,"paint"),
 p("franja-costado","Franja lateral","box",[0.535,-0.35,-0.22],[0.02,0.10,2.0],ink,"matte",{mirror:true}),
 bar("franja-fuselaje","Franja del fuselaje",[0.46,-0.35,0.75],[0.23,-0.18,2.78],0.08,ink,"matte",{mirror:true}),
 p("reloj", "Instrumento", "cylinder", [-0.24,0,-0.77], [0.02,0.09,0.09], "#26333c","matte",{rotation:[0,90,0]}),
 p("aguja", "Aguja", "box", [-0.232,0.01,-0.757], [0.009,0.054,0.005], light,"light",{rotation:[0,0,-28]}),
 p("franja-ala", "Franja de ala", "box", [2.5,0.99,-0.3], [0.12,0.015,1.3], "#d9a343","paint",{mirror:true}),
 p("estribo", "Estribo", "box", [0.62,-0.56,0.15], [0.28,0.05,0.32], metal,"metal",{mirror:true}),
 p("escape", "Escape", "cylinder", [0.49,-0.35,-1.7], [0.18,0.08,0.08], ink,"metal",{mirror:true}),
 p("placa-cola", "Detalle de cola", "box", [0,0.25,2.88], [0.2,0.08,0.02], cream),

);

export const CRAFT_TEMPLATES: readonly VehicleTemplate[] = [
 {id:"auto",name:"Compacto",hint:"Un hatchback de ciudad para llevar a cuatro",drawing:'<circle cx="23" cy="35" r="7"/><circle cx="73" cy="35" r="7"/><path d="M9 34V23l13-3 10-11h28l12 11 14 4v10M33 10l-5 11h39M48 10v11"/>',logic:logic("wheeled"),definition:normalizeVehicle({name:"Compacto",controller:"wheeled",profile:"arcade",size:[1.8,1.5,3.9],look:{kind:"parts",parts:auto},doors:[{id:"puerta-conductor",name:"Puerta del conductor",hinge:[-0.81,0,-1.14],axis:"y",angle:-62,seat:"driver"}],chassis:{center:[0,0.085,0],size:[1.6,1.33,3.6]},handling:handling("wheeled",1050),wheels:[wheel("del-izq",[-0.76,-0.42,-1.22],0.33,0.24,true,true),wheel("del-der",[0.76,-0.42,-1.22],0.33,0.24,true,true),wheel("tra-izq",[-0.76,-0.42,1.2],0.33,0.24,false,false,true),wheel("tra-der",[0.76,-0.42,1.2],0.33,0.24,false,false,true)],seats:seats([[-0.36,-0.38,-0.15],[0.36,-0.38,-0.15],[-0.36,-0.38,0.72],[0.36,-0.38,0.72]]),cameras:cams(6.2,1.4,[-0.36,0.41,-0.15],[0,0.18,-1.5],"Capó"),feel:feel("car",true)})},
 {id:"helicoptero",name:"Helicóptero liviano",hint:"Volá de paseo con un acompañante",drawing:'<path d="M9 29h41l8-8h12l5 8-5 8H36l-8-4H9zM50 29 84 25M83 18v15M22 40h50M30 36l-3 4M64 36l3 4M50 20v-8M17 12h68"/>',logic:logic("helicopter"),definition:normalizeVehicle({name:"Helicóptero liviano",controller:"helicopter",profile:"arcade",size:[2,2.6,7],look:{kind:"parts",parts:heli},chassis:{center:[0,0,-0.6],size:[1.6,1.5,3]},handling:handling("helicopter",700),craft:{kind:"rotor",...profile("helicopter").craft},rotors:[{id:"principal",axis:"y",position:[0,1.25,-0.4],radius:3.6,speed:6},{id:"cola",axis:"x",position:[0.22,0.3,2.9],radius:0.55,speed:9}],wheels:[],seats:seats([[-0.36,-0.47,-0.48],[0.36,-0.47,-0.48]]),cameras:cams(10,2.6,[-0.36,0.32,-0.48],[0,-0.2,2.8],"Cola"),feel:feel("helicopter")})},
 {id:"lancha",name:"Lancha",hint:"Salí a pasear por el agua con tres acompañantes",drawing:'<path d="M7 27h82l-8 12H25L7 27zM25 27l7-11h24l8 11M36 16v11M75 28v-9h9v15"/>',logic:logic("boat"),definition:normalizeVehicle({name:"Lancha",controller:"boat",profile:"arcade",size:[2.1,1.4,5.4],look:{kind:"parts",parts:boat},chassis:{center:[0,-0.25,0],size:[1.9,0.8,5]},handling:handling("boat",700),craft:{kind:"hull",...profile("boat").craft,draft:0.35,propeller:[0,-0.7,2.6]},wheels:[],seats:seats([[-0.4,-0.05,-0.33],[0.4,-0.05,-0.33],[-0.4,-0.05,0.94],[0.4,-0.05,0.94]]),cameras:cams(7.5,1.8,[-0.4,0.74,-0.33],[0,0.35,-2.2],"Proa"),feel:feel("boat",true)})},
 {id:"avioneta",name:"Avioneta",hint:"Ala alta y dos plazas para recorrer el cielo",drawing:'<path d="M7 27h69l12 5-12 4H20L7 27zM38 26 27 11h24l11 15M50 36l-7 8h15l9-8M75 27l5-9h7l-2 12"/>',logic:logic("plane"),definition:normalizeVehicle({name:"Avioneta",controller:"plane",profile:"arcade",size:[8,2.2,6],look:{kind:"parts",parts:plane},chassis:{center:[0,0,0],size:[1,1.1,5]},contacts:[{center:[-2.325,0.9,-0.3],size:[3.45,0.17,1.5]},{center:[2.325,0.9,-0.3],size:[3.45,0.17,1.5]},{center:[0,0.29,2.48],size:[2.65,0.1,0.72]}],handling:handling("plane",700),craft:{kind:"wing",...profile("plane").craft},rotors:[{id:"helice",axis:"z",position:[0,0,-2.8],radius:0.9,speed:10}],wheels:[wheel("nariz",[0,-0.85,-1.7],0.25,0.16,true),wheel("izquierda",[-1,-0.85,0.6],0.25,0.16,false),wheel("derecha",[1,-0.85,0.6],0.25,0.16,false)],seats:seats([[-0.24,-0.38,-0.08],[0.24,-0.38,-0.08]]),cameras:cams(11,2.4,[-0.24,0.41,-0.08],[3.2,1,-0.3],"Ala"),feel:feel("plane",true)})}
];
