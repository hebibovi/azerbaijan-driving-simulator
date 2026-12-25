import * as THREE from 'three';

/** What the car's materials need to draw damage: 0..1 for front, rear, left, right, and where the car ends. One set per car. */
export const dentUniforms = () => ({ uDmg: { value: new THREE.Vector4() }, uEnd: { value: new THREE.Vector2(-2.3, 2.3) } });
export type DentUniforms = ReturnType<typeof dentUniforms>;
/** Crushed ends and pushed-in doors, worked out in the vertex shader from the undamaged shape: no second mesh, nothing to upload after a crash. `crush` below repeats the front and rear part. */
const SHAPE = `uniform vec4 uDmg;uniform vec2 uEnd;varying vec3 vDp;
vec4 dW(vec3 p){float s=smoothstep(.5,.85,abs(p.x))*smoothstep(.18,.4,p.y)*(1.-smoothstep(.95,1.15,p.y))*(1.-smoothstep(.75,1.2,abs(p.z)));return uDmg*vec4(1.-smoothstep(uEnd.x+.05,uEnd.x+.75,p.z),smoothstep(uEnd.y-.75,uEnd.y-.05,p.z),p.x<0.?s:0.,p.x<0.?0.:s);}
`, MOVE = `vec3 dent(vec3 p){vec4 w=dW(p);float n=.13+.17*(1.+sin(p.x*2.6+1.)*sin(p.y*6.1)),up=smoothstep(.55,.8,p.y);vec3 q=p;
q.z+=(w.x-w.y)*n;q.y+=(w.x+w.y)*up*.1*sin(p.x*3.1+p.z*5.+.6);q.x+=(w.z-w.w)*(.05+.05*(1.+sin(p.z*3.7+p.y*3.)));return q;}
`, NOISE = `float dH(vec3 p){p=fract(p*.3183+vec3(.71,.113,.419));p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float dN(vec3 p){vec3 i=floor(p),f=fract(p);f*=f*(3.-2.*f);return mix(mix(mix(dH(i),dH(i+vec3(1,0,0)),f.x),mix(dH(i+vec3(0,1,0)),dH(i+vec3(1,1,0)),f.x),f.y),mix(mix(dH(i+vec3(0,0,1)),dH(i+vec3(1,0,1)),f.x),mix(dH(i+vec3(0,1,1)),dH(i+vec3(1,1,1)),f.x),f.y),f.z);}
`;
/** Bare metal and dirt where the car was hit, more of it the harder the hit. */
const SCRATCH = `vec4 dw=dW(vDp);float dk=max(max(dw.x,dw.y),max(dw.z,dw.w));if(dk>.01){float dv=dN(vDp*vec3(19.,21.,11.))*.45+dN(vDp*vec3(11.,95.,4.))*.55,dt=.82-.26*dk,ds=smoothstep(dt,dt+.07,dv);diffuseColor.rgb*=1.-(.2+.4*dN(vDp*3.))*dk;diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.13,.132,.138)+diffuseColor.rgb*.12,ds*.75);rfl*=1.-.8*max(ds,dk*.5);}
`;
/** Crumpled sheet metal: noise as a height map, turned into a slope with screen derivatives. */
const BUMP = `if(dk>.01){float h=dk*(.075*dN(vDp*vec3(4.5,5.5,4.))+.022*dN(vDp*13.));vec3 X=dFdx(vViewPosition),Y=dFdy(vViewPosition),A=cross(Y,normal),B=cross(normal,X);float e=dot(X,A);normal=normalize(abs(e)*normal+sign(e)*(dFdx(h)*A+dFdy(h)*B));}`;
/** Star cracks: windscreen, rear window or side windows, whichever side was hit hard. */
const CRACK = `float dk=0.;{bool md=abs(vDp.x)<.62;float am=md?(vDp.z<.3?uDmg.x:uDmg.y):(vDp.x<0.?uDmg.z:uDmg.w);am=smoothstep(.35,.9,am);if(am>0.){vec2 c=md?(vDp.z<.3?vec2(vDp.x+.2,vDp.z+.6):vec2(vDp.x-.15,vDp.z-1.3)):vec2(vDp.z-.1,vDp.y-1.1);float r=length(c)+.001,g=atan(c.y,c.x),wob=dN(vec3(c*9.,3.))-.5,k=fract(g*2.0690+.5*wob*min(1.,r*4.)),l=abs(k-.5)*r*.483,o=abs(fract(r*6.+.9*wob+.5*step(.5,fract(g*1.035)))-.5)*.167,w=.0006+.55*fwidth(r);float ln=max(1.-smoothstep(w*.4,w*1.6,l),.55*step(r,am*.32)*(1.-smoothstep(w*.4,w*1.6,o)))*(1.-smoothstep(am*.45,am*.8,r+wob*.25));ln=max(ln,.75*(1.-smoothstep(.012,.05*am,r)));diffuseColor=mix(diffuseColor,vec4(.6,.64,.66,.9),clamp(ln,0.,1.)*.75);}}
`;
/** Adds the vertex half to any material of the car body. */
export function dentVertex(s: THREE.WebGLProgramParametersWithUniforms, U: DentUniforms) { Object.assign(s.uniforms, U); s.vertexShader = SHAPE + MOVE + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvDp=position;transformed=dent(transformed);'); }
/** The whole thing for the glossy materials, after their own changes. */
export function dentGloss(s: THREE.WebGLProgramParametersWithUniforms, U: DentUniforms, glass: boolean) {
  dentVertex(s, U); s.fragmentShader = SHAPE + NOISE + s.fragmentShader.replace('float specularStrength=rfl;', (glass ? CRACK : SCRATCH) + 'float specularStrength=rfl;').replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + BUMP);
}
const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** How far the body behind a number plate or a pair of lamps has moved in, metres: the least of it over the places `wide`, so nothing sinks into it. */
export function crush(d: number, y: number, inset: number, wide = [-0.26, -0.13, 0, 0.13, 0.26]) { let n = 9; for (const x of wide) n = Math.min(n, 0.13 + 0.17 * (1 + Math.sin(x * 2.6 + 1) * Math.sin(y * 6.1))); return d * (1 - smooth(0.05, 0.75, inset)) * n; }
