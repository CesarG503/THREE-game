// Work in display space for ink coverage and palette matching. Return linear
// colour to the composer so the next camera layer sees its usual input.
export const halftoneShader = /* glsl */ `
float printPlate(vec2 px, float degreesOffset, float spacing, float ink) {
    float a = radians(degreesOffset);
    vec2 p = mat2(cos(a),-sin(a),sin(a),cos(a)) * px / spacing;
    vec2 cell = fract(p) - 0.5;
    float coverage = clamp(ink * inkGain, 0.0, 1.0);
    float aa = min(0.24, 0.55 / spacing);
    float line = 1.0 - smoothstep(-aa,aa,abs(cell.y) - 0.5*coverage);
    // Switch to holes in the darks so dots cover the whole square at 100%.
    float dotSize = sqrt(min(coverage,1.0-coverage) / 3.14159265);
    float dots = 1.0 - smoothstep(-aa,aa,length(cell)-dotSize);
    float holes = smoothstep(-aa,aa,length(0.5-abs(cell))-dotSize);
    float mark = patternMode > 0.5 ? line : mix(dots,holes,smoothstep(0.4,0.6,coverage));
    return mix(coverage,mark,printContrast*smoothstep(0.0,0.08,min(coverage,1.0-coverage)));
}
vec3 paint(vec2 uv, vec3 source) {
    vec3 rgb = sRGBTransferOETF(vec4(clamp(source,0.0,1.0),1.0)).rgb;
    vec3 cmy = 1.0-rgb;
    float k = min(cmy.r,min(cmy.g,cmy.b)) * blackInk;
    cmy = (cmy-k)/max(0.0001,1.0-k);
    float distanceToEye = max(0.0,-getViewZ(readDepth(uv)));
    float farFactor = smoothstep(0.0,depthRange,distanceToEye);
    float spacing = max(2.0,spacingPx*mix(1.0,depthScale,farFactor));
    float angle = rotationDeg + farFactor*depthTurn;
    vec2 p = (uv - 0.5)*resolution;
    vec3 plates = vec3(
        printPlate(p+vec2(misprint,0.0),angle+cyanAngle,spacing,cmy.x),
        printPlate(p-vec2(misprint,misprint*0.5),angle+magentaAngle,spacing,cmy.y),
        printPlate(p+vec2(0.0,misprint),angle+yellowAngle,spacing,cmy.z));
    float black = printPlate(p,angle+keyAngle,spacing,k);
    vec3 printed = (1.0-plates)*(1.0-black);
    return paperColor * sRGBToLinear(vec4(printed,1.0)).rgb;
}
`;

export const bayerShader = /* glsl */ `
float bayerThreshold(vec2 pixel) {
    float value = 0.0;
    float cells = 1.0;
    for (int i=0; i<3; ++i) {
        if (float(i) > matrixIndex) break;
        vec2 bitPair = mod(pixel,2.0);
        value = 4.0*value + 2.0*abs(bitPair.x-bitPair.y) + bitPair.y;
        cells *= 4.0;
        pixel = floor(pixel*0.5);
    }
    return (value+0.5)/cells;
}
vec3 paletteMatch(vec3 rgb, float threshold) {
    vec3 swatch[8] = vec3[8](ink0,ink1,ink2,ink3,ink4,ink5,ink6,ink7);
    vec3 first = swatch[0], second = first;
    float d1 = 10.0, d2 = 10.0;
    for (int i=0;i<8;++i) {
        if (float(i) >= colorCount) break;
        vec3 delta = rgb-swatch[i];
        float d = dot(delta*delta,vec3(0.3,0.55,0.15));
        if (d < d1) {
            d2=d1; second=first; d1=d; first=swatch[i];
        } else if (d < d2) {
            d2=d; second=swatch[i];
        }
    }
    vec3 axis = second-first;
    float fraction = clamp(dot(rgb-first,axis)/max(dot(axis,axis),0.00001),0.0,0.5);
    return threshold < fraction*dithering ? second : first;
}
vec3 paint(vec2 uv, vec3 source) {
    vec2 pixel = floor(uv*resolution/pixelSize);
    vec2 center = (pixel+0.5)*pixelSize*texelSize;
    vec3 c = pixelSize > 1.0 ? texture2D(inputBuffer,center).rgb : source;
    vec3 rgb = sRGBTransferOETF(vec4(clamp(c,0.0,1.0),1.0)).rgb;
    float threshold = bayerThreshold(pixel);
    if (colorMode > 1.5) {
        rgb = paletteMatch(rgb, threshold);
    } else {
        if (colorMode > 0.5) rgb = vec3(dot(rgb,vec3(0.2126,0.7152,0.0722)));
        float steps = levels-1.0;
        rgb = floor(rgb*steps + 0.5 + dithering*(0.5-threshold))/steps;
    }
    return sRGBToLinear(vec4(rgb,1.0)).rgb;
}
`;
