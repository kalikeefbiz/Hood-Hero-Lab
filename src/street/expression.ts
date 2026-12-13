import {
  MeshStandardMaterial,
  SkinnedMesh,
  Vector3,
  Vector4,
  type Object3D,
} from "three";
import { clamp, damp, smooth } from "./space";

// The source atlases have eyes painted looking in different directions.
// Evaluate the wet, moving part of the eye on the curved socket itself,
// in bind coordinates. Skin outside the lid margin keeps its own albedo.
// Scales here are anatomical millimetres, independent of texture resolution.
const features = /* glsl */ `
varying vec3 facePoint;
varying float throat;
uniform vec3 complexion;
uniform vec4 focusFace;
uniform vec4 sockets;
uniform vec4 speech;
float disc(float d,float r,float w){return 1.-smoothstep(r-w,r+w,d);}
void articulate(inout vec3 tint){
  vec3 p=facePoint;
  if(throat>0.){
    float collar=.28+.72*smoothstep(-35.,29.,p.y+0.26*(p.z-76.));
    float chin=1.-.4*smoothstep(14.,86.,p.y);
    float grain=fract(52.982*fract(dot(floor(p*1.4),vec3(.0671,.00584,.0369))))-.5;
    float warmth=.75+.016*sin(p.x*.24+p.y*.13+p.z*.17)+grain*.104;
    tint=mix(tint,complexion*warmth*collar*chin,throat);
  }
  float x=abs(p.x);
  if(p.z<102.||x>61.||p.y<119.||p.y>235.)return;
  if(p.y<165.){
    float shape=x/speech.x;
    float edge=1.-smoothstep(.7,1.,shape);
    float dy=p.y-sockets.w+1.6*shape*shape-.72*sin(5.2*shape);
    float gap=max(.02,speech.y*1.94*(1.-shape*shape));
    float mouth=disc(abs(dy),gap,.47)*smoothstep(.05,.28,speech.y)*edge;
    vec3 inside=mix(vec3(.014,.003,.003),vec3(.21,.138,.096),smoothstep(.44,1.83,dy)*edge);
    tint=mix(tint,inside,mouth);
    return;
  }
  vec2 local=vec2(x-sockets.x,p.y-sockets.y);
  float u=local.x/sockets.z;
  if(abs(u)>1.18||abs(local.y)>10.)return;
  float t=clamp(1.-u*u,0.,1.);
  float arc=pow(t,.79);
  float horizon=local.y-.48*u+.63*u*u;
  float blink=focusFace.z;
  float narrow=focusFace.w;
  float upper=(4.45-.82*narrow-1.3*blink)*arc;
  float lower=(-4.05+.81*narrow+1.4*blink)*arc;
  float mask=smoothstep(.01,.21,t);
  float opening=smoothstep(lower-.29,lower+.26,horizon)*(1.-smoothstep(upper-.35,upper+.25,horizon));
  vec2 iris=vec2(local.x*sign(p.x)-focusFace.x,local.y-focusFace.y);
  float radius=length(iris);
  float fibers=.85+.14*sin(31.*atan(iris.x,iris.y)+radius*1.3)+.1*cos(7.*radius);
  vec3 brown=mix(vec3(.085,.033,.016)*fibers,vec3(.009,.005,.004),smoothstep(3.3,6.,radius));
  brown=mix(brown,vec3(.003,.0018,.0016),disc(radius,2.46,.32));
  vec3 sclera=vec3(.276,.215,.188)*(.31+.69*t);
  vec3 wet=mix(sclera,brown,disc(radius,6.5,.37));
  wet*=.39+.61*smoothstep(.3,5.7,upper-horizon);
  wet+=vec3(.67,.59,.46)*disc(length(iris-vec2(-1.67,1.88)),.58,.32);
  wet+=vec3(.24,.22,.19)*disc(length(iris-vec2(2.31,.88)),.36,.17);
  wet+=vec3(.062,.041,.037)*disc(abs(horizon-lower-.4),.24,.23);
  tint=mix(tint,wet,mask*opening*(1.-blink*blink)*.963);
  float rim=disc(abs(horizon-upper),.62,.4)+.37*disc(abs(horizon-lower),.41,.38);
  tint=mix(tint,vec3(.02,.008,.006),min(1.,rim*mask));
}
`;

export class Expression {
  private eyes = new Vector4();
  private speech = new Vector4();
  private sinceBlink = -0.8 - Math.random() * 3;
  private nextLook = 0;
  private glance = 0;
  private lift = 0;
  private timer = 0;
  private line = 0;
  private jaw = 0;
  private brow = 0;
  private wince = 0;
  private mesh: SkinnedMesh;
  constructor(mesh: SkinnedMesh) {
    this.mesh = mesh;
    const material = mesh.material as MeshStandardMaterial;
    const [ex, ey, width, lip, mouth] = material.userData.face;
    const anchors = new Vector4(ex, ey, width, lip);
    this.speech.x = mouth;
    material.customProgramCacheKey = () => "streetFace3";
    material.onBeforeCompile = (shader) => {
      shader.uniforms.sockets = { value: anchors };
      shader.uniforms.complexion = {
        value: new Vector3().fromArray(material.userData.complexion),
      };
      shader.uniforms.focusFace = { value: this.eyes };
      shader.uniforms.speech = { value: this.speech };
      shader.vertexShader =
        "attribute float _throat;\nvarying float throat;\nattribute vec3 _landmark;\nvarying vec3 facePoint;\n" +
        shader.vertexShader.replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\nfacePoint=_landmark;throat=_throat;",
        );
      shader.fragmentShader =
        features +
        shader.fragmentShader
          .replace(
            "#include <normal_fragment_maps>",
            "vec3 neckNormal=normal;\n#include <normal_fragment_maps>\nnormal=normalize(mix(normal,neckNormal,throat));",
          )
          .replace(
            "#include <map_fragment>",
            "#include <map_fragment>\narticulate(diffuseColor.rgb);",
          );
    };
  }
  static on(root: Object3D) {
    let found: Expression | undefined;
    root.traverse((o) => {
      if (o instanceof SkinnedMesh && o.material.userData?.face)
        found = new Expression(o);
    });
    return found;
  }
  say(seconds: number) {
    this.timer = 0;
    this.line = seconds;
  }
  update(
    dt: number,
    look: number,
    concern: number,
    flinch: number,
    down: number,
  ) {
    this.timer += dt;
    this.sinceBlink += dt;
    this.nextLook -= dt;
    if (this.nextLook <= 0) {
      this.nextLook = 0.31 + Math.random() * 1.61;
      this.glance = (Math.random() - 0.5) * (concern > 0.51 ? 1.6 : 4.3);
      this.lift = (Math.random() - 0.5) * 1.42;
    }
    if (this.sinceBlink > 0.19) this.sinceBlink = -2.16 - Math.random() * 3.4;
    const speaking = this.timer < this.line && !down;
    const emphasis = speaking
      ? smooth((this.line - this.timer) * 4) *
        Math.max(0, Math.sin(this.timer * 5.8 + 0.66))
      : 0;
    const syllable = clamp(
      0.45 +
        0.32 * Math.sin(20.3 * this.timer) +
        0.23 * Math.sin(32 * this.timer - 1) +
        0.19 * Math.sin(8 * this.timer + 0.3),
    );
    this.jaw = damp(this.jaw, speaking ? syllable : flinch * 0.48, 23, dt);
    this.brow = damp(this.brow, concern, 6, dt);
    this.wince = damp(this.wince, clamp(flinch + down * 0.3), 11, dt);
    const blink = Math.max(
      Math.sin(clamp(this.sinceBlink / 0.19) * Math.PI),
      smooth((down - 0.26) * 2.8),
      0.51 * this.wince,
    );
    this.eyes.x = damp(
      this.eyes.x,
      clamp(look * 6.5 + this.glance, -4.9, 4.9),
      26,
      dt,
    );
    this.eyes.y = damp(this.eyes.y, this.lift + 0.55 - 0.77 * concern, 17, dt);
    this.eyes.z = blink;
    this.eyes.w = this.brow;
    this.speech.y = this.jaw;
    const values = this.mesh.morphTargetInfluences!;
    values[0] = blink;
    values[1] = this.brow;
    values[2] = this.jaw;
    values[3] = this.wince;
    values[4] = emphasis;
  }
}
