// Refraction-Jacobian technique from https://threejsdemos.com/demos/shaders/caustics
// Both stages sample the same height field in pool-local metres.
const waveField = `
  uniform float uTime;
  uniform float uWaveScale;
  vec3 wave(vec2 p, vec2 k, float amplitude, float phase) {
    k *= uWaveScale;
    float angle = dot(p, k) + phase * uTime;
    return amplitude * vec3(sin(angle), k * cos(angle));
  }
  vec3 waterField(vec2 p) {
    return wave(p, vec2(3.8, 1.1), 0.09, 1.4)
         + wave(p, vec2(-1.2, 4.3), 0.08, -1.7)
         + wave(p, vec2(2.2, -2.9), 0.06, 0.95);
  }
`;

export const waterSurfaceVertex = waveField + `
  varying float vSlope;
  varying float vFresnel;
  void main() {
    vec3 field = waterField(position.xz);
    csm_Position.y += field.x;
    csm_Normal = normalize(vec3(-field.y, 1.0, -field.z));
    vec3 toEye = normalize(-(modelViewMatrix * vec4(csm_Position, 1.0)).xyz);
    vFresnel = pow(1.0 - clamp(dot(toEye, normalize(normalMatrix * csm_Normal)), 0.0, 1.0), 4.0);
    vSlope = dot(csm_Normal, normalize(vec3(-0.4, 0.88, 0.25)));
  }
`;

export const waterSurfaceFragment = `
  varying float vSlope;
  varying float vFresnel;
  uniform float uStrength;
  void main() {
    float glint = pow(max(0.0, vSlope), 90.0);
    csm_DiffuseColor = vec4(diffuse, opacity * (0.1 + 0.42 * vFresnel + 0.32 * glint));
    csm_Emissive = vec3(0.7, 0.92, 1.0) * (glint + 0.35 * vFresnel) * uStrength;
  }
`;

export const receiverVertex = `
  varying vec3 vPoolPosition;
  varying vec3 vPoolNormal;
  void main() { vPoolPosition = position; vPoolNormal = normal; }
`;

export const receiverFragment = waveField + `
  uniform float uStrength;
  varying vec3 vPoolPosition;
  varying vec3 vPoolNormal;
  uniform float uDispersion;
  vec2 landing(vec2 p, float depth, float ior) {
    vec3 f = waterField(p);
    vec3 ray = refract(normalize(vec3(0.26, -1.0, 0.18)),
      normalize(vec3(-f.y, 1.0, -f.z)), 1.0 / ior);
    return p + ray.xz * (depth + f.x) / max(0.1, -ray.y);
  }
  float concentration(vec2 p, float depth, float ior) {
    const float h = 0.012;
    vec2 center = landing(p, depth, ior);
    vec2 dx = (landing(p + vec2(h, 0.0), depth, ior) - center) / h;
    vec2 dz = (landing(p + vec2(0.0, h), depth, ior) - center) / h;
    float determinant = abs(dx.x * dz.y - dx.y * dz.x);
    return max(0.0, min(14.0, 1.0 / max(determinant, 0.07)) - 1.4) * 0.26;
  }
  void main() {
    vec3 n = abs(vPoolNormal);
    vec2 uv = n.y > 0.9 ? vPoolPosition.xz : (n.x > 0.9 ? vPoolPosition.zy : vPoolPosition.xy);
    vec2 seam = abs(fract(uv * 2.0 + 0.5) - 0.5);
    float grout = 1.0 - smoothstep(0.008, 0.028, min(seam.x, seam.y));
    float flatFace = step(0.999, max(n.x, max(n.y, n.z)));
    csm_DiffuseColor.rgb *= 1.0 - 0.24 * grout * flatFace;
    float depth = max(0.0, 0.68 - vPoolPosition.y);
    bool submerged = depth > 0.0 && abs(vPoolPosition.x) < 2.89 && abs(vPoolPosition.z) < 2.39;
    if (submerged) {
      vec2 p = vPoolPosition.xz - vec2(0.19, 0.13) * depth;
      vec3 focus = vec3(concentration(p, depth, 1.333));
      if (uDispersion > 0.0) {
        focus.r = concentration(p, depth, 1.333 - 0.018 * uDispersion);
        focus.b = concentration(p, depth, 1.333 + 0.018 * uDispersion);
      }
      csm_Emissive = mix(diffuse, vec3(1.0), 0.44) * focus * uStrength;
    }
  }
`;
