import { Color, Uniform, type Matrix4, type PerspectiveCamera } from "three";
import { Effect, EffectAttribute, BlendFunction } from "postprocessing";
import { artControls, normalizeArt, type ArtId, type ArtValues } from "./ArtSettings";
import { vanGoghShader, kuwaharaShader } from "./PaintShaders";
import { bayerShader, halftoneShader } from "./PrintShaders";

const fragments = { vanGogh: vanGoghShader, kuwahara: kuwaharaShader, halftone: halftoneShader, dither: bayerShader };

export function createArtEffect(id: ArtId, anchorCamera?: PerspectiveCamera) {
  const uniforms = new Map<string, Uniform<number | Color | Matrix4>>();
  const declarations: string[] = [];
  if (anchorCamera) {
    declarations.push("#define WORLD_BRUSH", "uniform mat4 brushCamera, brushProjectionInverse;");
    uniforms.set("brushCamera", new Uniform(anchorCamera.matrixWorld));
    uniforms.set("brushProjectionInverse", new Uniform(anchorCamera.projectionMatrixInverse));
  }
  for (const [name, control] of Object.entries(artControls[id])) {
    const isColor = control.type === "color";
    declarations.push(`uniform ${isColor ? "vec3" : "float"} ${name};`);
    uniforms.set(name, new Uniform(isColor ? new Color() : control.value));
  }
  const amount = new Uniform(1);
  uniforms.set("artAmount", amount);
  const effect = new Effect(id, `
    uniform float artAmount;
    ${declarations.join("\n")}
    float lumaAt(vec2 pos) {
        return dot(texture2D(inputBuffer,pos).rgb,vec3(0.2126,0.7152,0.0722));
    }
    ${fragments[id]}
    void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        vec3 rgb = mix(inputColor.rgb, paint(uv,inputColor.rgb), artAmount);
        outputColor = vec4(rgb,inputColor.a);
    }
  `, {
    blendFunction: BlendFunction.SRC,
    attributes: EffectAttribute.CONVOLUTION | (id === "halftone" || anchorCamera ? EffectAttribute.DEPTH : 0),
    uniforms
  });
  function set(raw: ArtValues | undefined, strength: number) {
    amount.value = strength;
    for (const [name, value] of Object.entries(normalizeArt(id, raw))) {
      const uniform = uniforms.get(name)!;
      if (typeof value === "number") uniform.value = value;
      else {
        const color = uniform.value as Color;
        color.set(value);
        if (id === "dither") color.convertLinearToSRGB();
      }
    }
  }
  set(undefined, 1);
  return { effect, set };
}
