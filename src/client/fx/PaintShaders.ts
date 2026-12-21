// Both projections share the same seeded brush and pigment model.
export const vanGoghShader = /* glsl */ `
vec3 brushSeed(vec2 p) {
    vec3 q = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973));
    q += dot(q, q.yzx + 33.33);
    return fract((q.xxy + q.yzz) * q.zyx);
}

vec3 paint(vec2 uv, vec3 source) {
    #ifdef WORLD_BRUSH
    // Reconstruct camera-relative coordinates before adding the origin to
    // retain precision in derivatives on large maps. Sky follows direction only.
    float z = readDepth(uv);
    vec4 view = brushProjectionInverse * vec4(vec3(uv,z)*2.0-1.0,1.0);
    bool sky = z >= 1.0;
    vec3 rel = mat3(brushCamera) * view.xyz;
    rel = sky ? normalize(rel)*10.0 : rel/view.w;
    vec3 dx = dFdx(rel), dy = dFdy(rel);
    vec3 axis = abs(cross(dx,dy));
    vec3 point = rel + (sky ? vec3(0.0) : brushCamera[3].xyz);
    // Pick the least foreshortened world plane, including walls and ceilings.
    // Invert the local Jacobian once to look up the colour at each fixed stamp.
    vec2 plane;
    mat2 footprint;
    if (axis.y >= max(axis.x,axis.z)) {
        plane = point.xz;
        footprint = mat2(dx.xz,dy.xz);
    } else if (axis.x >= axis.z) {
        plane = point.zy;
        footprint = mat2(dx.zy,dy.zy);
    } else {
        plane = point.xy;
        footprint = mat2(dx.xy,dy.xy);
    }
    float coverage = max(length(dx),length(dy))/worldSize;
    float detail = 1.0-smoothstep(0.10,0.52,coverage);
    if (abs(determinant(footprint)) < 1e-14) detail = 0.0;
    mat2 toUV = detail > 0.0 ? mat2(texelSize.x,0.0,0.0,texelSize.y)*inverse(footprint)*worldSize : mat2(0.0);
    vec2 px = plane * 100.0;
    float size = worldSize * 100.0;
    float t = 0.0;
    #else
    vec2 px = uv * resolution;
    float size = strokeSize;
    float detail = 1.0;
    mat2 toUV = mat2(texelSize.x,0.0,0.0,texelSize.y)*size;
    float t = time * animationSpeed;
    #endif
    vec2 tile = floor(px / size);
    vec3 sum = vec3(0.0);
    float weight = 0.0;
    float relief = 0.0;
    for (int j = -1; j <= 1 && detail > 0.0; ++j) {
        for (int i = -1; i <= 1; ++i) {
            vec2 cell = tile + vec2(float(i), float(j));
            vec3 seed = brushSeed(cell);
            vec2 anchor = (cell + 0.5 + (seed.xy - 0.5) * 0.63) * size;
            vec2 delta = (px - anchor) / size;
            if (dot(delta, delta) > 1.55) continue;
            vec2 a = uv - toUV*delta;
            vec2 p = anchor / flowScale;
            float wave = sin(p.x * 2.3 + sin(2.7 * p.y + t)) + cos(p.y * 3.1 - p.x + t);
            float angle = radians(brushAngle) + swirl * wave + 0.48 * (seed.z - 0.5);
            vec2 dir = vec2(cos(angle), sin(angle));
            // Follow the tangent to local light/dark transitions, choosing the
            // same hemisphere as the flow to avoid cancellations.
            if (contour > 0.0) {
                vec2 grad = vec2(
                    lumaAt(a + toUV[0]*0.36) - lumaAt(a - toUV[0]*0.36),
                    lumaAt(a + toUV[1]*0.36) - lumaAt(a - toUV[1]*0.36));
                float edge = length(grad);
                vec2 tangent = vec2(-grad.y, grad.x) / max(0.0001, edge);
                if (dot(tangent, dir) < 0.0) tangent = -tangent;
                dir = normalize(mix(dir, tangent, contour * smoothstep(0.015,0.23,edge)));
            }
            float x = dot(dir, delta) / (0.87 + seed.y * 0.33);
            float y = (dot(vec2(-dir.y,dir.x), delta) + 0.14 * swirl * sin(wave) * x*x) / brushWidth;
            float ridge = sin(y * 9.0 + seed.x*17.0 + 0.7*sin(x*4.0));
            float fiber = sin(y * 18.0 + seed.y*38.0 + 1.3*x);
            float d = x*x + y*y;
            float mask = 1.0 - smoothstep(0.55, 1.05, d + 0.13*ridge + 0.09*fiber);
            if (mask <= 0.0) continue;
            vec3 sampleColor = texture2D(inputBuffer, a).rgb;
            vec3 diff = sampleColor - source;
            float keep = 1.0 / (1.0 + 12.0 * contour * dot(diff,diff));
            float w = mask * (0.35 + 1.6*seed.z) * keep;
            vec3 variation = (seed.zxy - 0.5) * vec3(0.44,0.32,0.5);
            sum += w * sampleColor * (1.0 + pigment * (variation + seed.x - 0.5));
            relief += w * (0.24 * ridge + 0.11 * fiber + 0.32*y - 0.14*x);
            weight += w;
        }
    }
    vec3 c = mix(source,(sum + 0.12*source) / (weight + 0.12),detail);
    float lum = dot(c,vec3(0.2126,0.7152,0.0722));
    c = mix(vec3(lum), c, saturation);
    vec3 tint = mix(shadowTint, lightTint, smoothstep(0.01,0.68,lum));
    c = mix(c, tint * (lum + 0.18), toning);
    float weave = 0.25*(sin(px.x*2.6)+sin(px.y*2.1)) + brushSeed(floor(px)).x - 0.5;
    #ifdef WORLD_BRUSH
    // Suppress subpixel fibres and weave rather than shimmering at distance.
    weave *= 1.0-smoothstep(0.008,0.025,max(length(dx),length(dy)));
    relief *= 1.0-smoothstep(0.04,0.18,coverage);
    #endif
    return max(vec3(0.0), c * (1.0 + canvasGrain*weave + impasto*relief/(weight+0.12)));
}
`;

// Four overlapping sectors share a single sample grid. In anisotropic mode
// the local RGB structure tensor stretches the footprint along the edge.
export const kuwaharaShader = /* glsl */ `
vec3 paint(vec2 uv, vec3 source) {
    vec2 axis = vec2(1.0,0.0);
    float stretch = 1.0;
    if (kernelMode > 0.5 && anisotropy > 0.0) {
        vec2 h = texelSize * max(1.0, radiusPx * 0.4);
        vec3 tl = texture2D(inputBuffer,uv+vec2(-h.x,h.y)).rgb;
        vec3 tr = texture2D(inputBuffer,uv+h).rgb;
        vec3 bl = texture2D(inputBuffer,uv-h).rgb;
        vec3 br = texture2D(inputBuffer,uv+vec2(h.x,-h.y)).rgb;
        vec3 gx = tr + br - tl - bl + 2.0*(texture2D(inputBuffer,uv+vec2(h.x,0.0)).rgb - texture2D(inputBuffer,uv-vec2(h.x,0.0)).rgb);
        vec3 gy = tr + tl - br - bl + 2.0*(texture2D(inputBuffer,uv+vec2(0.0,h.y)).rgb - texture2D(inputBuffer,uv-vec2(0.0,h.y)).rgb);
        vec2 tensor = vec2(dot(gx,gx)-dot(gy,gy),2.0*dot(gx,gy));
        if (dot(tensor,tensor) > 0.0000001) {
            float angle = 0.5 * atan(tensor.y,tensor.x);
            axis = vec2(-sin(angle), cos(angle));
            stretch += 1.65 * anisotropy * length(tensor)/(dot(gx,gx)+dot(gy,gy)+0.025);
        }
    }
    vec2 dx = axis * stretch;
    vec2 dy = vec2(-axis.y,axis.x) / stretch;
    vec3 sums[4], squares[4];
    for (int k=0;k<4;k++) { sums[k]=vec3(0.0); squares[k]=vec3(0.0); }
    int n = 2 + int(sampleQuality);
    for (int j=-n;j<=n;++j) {
        for (int i=-n;i<=n;++i) {
            vec2 offsetPx = (dx*float(i) + dy*float(j)) * (radiusPx/float(n));
            vec3 c = texture2D(inputBuffer, uv + offsetPx*texelSize).rgb;
            vec3 sq = c*c;
            if (i<=0 && j<=0) { sums[0]+=c; squares[0]+=sq; }
            if (i>=0 && j<=0) { sums[1]+=c; squares[1]+=sq; }
            if (i<=0 && j>=0) { sums[2]+=c; squares[2]+=sq; }
            if (i>=0 && j>=0) { sums[3]+=c; squares[3]+=sq; }
        }
    }
    float count = float((n+1)*(n+1));
    vec3 result = vec3(0.0);
    float total = 0.0;
    // Subtract the least variance before exponentiation to avoid underflow.
    float variance[4];
    float lowest = 1e10;
    for (int k=0;k<4;++k) {
        sums[k] /= count;
        variance[k] = dot(abs(squares[k]/count - sums[k]*sums[k]),vec3(0.333333));
        lowest = min(lowest,variance[k]);
    }
    for (int k=0;k<4;++k) {
        float w = pow((lowest+0.0006)/(variance[k]+0.0006), sharpness);
        result += sums[k]*w;
        total += w;
    }
    return mix(result/total, source, detail);
}
`;
