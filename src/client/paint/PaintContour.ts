// A coverage field per pigment avoids inventing a third colour between teams.
// The two-cell halo also makes the stencil continuous across streamed tiles.
export const halo = 2;

export const contourFunctions = `
  vec4 inkWeights(float t) {
    float u = 1.0-t;
    vec4 spline = vec4(u*u*u, 4.0-6.0*t*t+3.0*t*t*t, 4.0-6.0*u*u+3.0*u*u*u, t*t*t)/6.0;
    // Keep isolated, one-cell droplets above the 50% threshold.
    return mix(spline, vec4(0.,u*u*(1.+2.*t),t*t*(1.+2.*u),0.),0.25);
  }

  vec4 inkContour(vec2 uv, out float coverage) {
    vec2 grid = uv * (vec2(textureSize(map,0)) - ${halo * 2}.0) + ${halo - 0.5};
    // A tiny periodic displacement breaks up long, ruler-straight rows.
    // Phase wraps exactly at tile edges, with no camera/time dependency.
    vec2 phase=uv*6.28318530718;
    vec2 offset=sin(phase.yx*7.0+sin(phase*3.0))*.079 + sin(phase.yx*13.0)*.034;
    grid+=offset;
    vec2 fraction = fract(grid);
    float aa = clamp(.46*length(fwidth(grid)),.0005,.22);
    ivec2 base = ivec2(floor(grid));
    vec4 a = texelFetch(map,base,0);
    vec4 b = texelFetch(map,base+ivec2(1,0),0);
    vec4 c = texelFetch(map,base+ivec2(0,1),0);
    vec4 d = texelFetch(map,base+ivec2(1,1),0);
    if (a==b && a==c && a==d) {
      coverage = a.a;
      return a;
    }

    vec4 wx = inkWeights(fraction.x), wy = inkWeights(fraction.y);
    vec4 votes = vec4(0.);
    coverage = 0.;
    for(int j=0; j<4; ++j) {
      for(int i=0; i<4; ++i) {
        vec4 ink = texelFetch(map,base+ivec2(i-1,j-1),0);
        float weight = wx[i]*wy[j];
        votes += weight*vec4(ink==a,ink==b,ink==c,ink==d);
        coverage += weight*ink.a;
      }
    }
    // Sort the two strongest DISTINCT candidates. Only the final pixel at a
    // colour boundary needs antialiasing, independent of the camera distance.
    vec4 first = a, second = vec4(0.);
    float best = votes.x, nextBest = 0.;
    for(int k=1;k<4;++k){
      vec4 option = k==1?b:(k==2?c:d);
      if(option==first)continue;
      if(votes[k]>best){
        second=first; nextBest=best; first=option; best=votes[k];
      }else if(votes[k]>nextBest){
        second=option; nextBest=votes[k];
      }
    }
    if(first.a==0.0 || second.a==0.0)return first;
    return mix(second,first,smoothstep(-aa,aa,best-nextBest));
  }
`;
