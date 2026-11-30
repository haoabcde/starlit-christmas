import { Mesh, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial } from 'three';

const fragmentShader = /* glsl */ `
uniform float uTime;
uniform float uAspect;
uniform float uSpread;
varying vec2 vUv;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
             mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
}

float ribbon(float y, float line, float width) {
  float dy = (y-line)/width;
  return exp(-dy*dy);
}

vec3 aurora(vec2 uv, float time) {
  float x = uv.x, y = uv.y;
  float folds = sin(x*15.0 + time*.20) * .043 + sin(x*27.0 - time*.11) * .021;
  float wave = .122 - .018*cos(x*6.0) + folds + .019*noise(vec2(x*9.0, time*.18));
  float side = smoothstep(.15, .70, abs(x-.52)*1.42);
  float right = smoothstep(.48, .82, x);
  float veilWidth = mix(.025,.048,right);
  float veilEdge = wave + .037*sin(x*8.9 + .4) + .083*right + .039*right*sin(x*22.0 + .66 + time*.16);
  float shear = x + .029*(y-veilEdge)*sin(x*19.0+time*.17);
  float fiber = noise(vec2(shear*152.,time*.20))*.48 + noise(vec2(shear*368.,time*.09))*.23;
  float breath = .66 + noise(vec2(x*12.5, time*.22))*.58;
  float bottomEdge = ribbon(y, veilEdge, veilWidth*.49);
  float curtain = exp(-max(0.,veilEdge-y)/(.044+.022*fiber))*smoothstep(-.013,.013,veilEdge-y);
  float green = (bottomEdge*.62 + curtain*(.35+fiber) + ribbon(y,veilEdge-.011,veilWidth*.82)*.25) * (side*.75+.08+right*.14) * breath;
  float blue = ribbon(y, veilEdge+.028+.016*sin(x*20.0), veilWidth*.61) * (right*.50+.11) * side;
  float violet = ribbon(y, wave-.035+.022*sin(x*18.0+1.0), .051) * (.48 + fiber*.74) * (side*.71+.06);
  float mist = ribbon(y, veilEdge, .087) * side;

  return vec3(.037,.68,.40)*green + vec3(.042,.26,.68)*blue
       + mix(vec3(.24,.075,.52),vec3(.53,.093,.42),right)*violet
       + vec3(.047,.054,.108)*mist;
}

float peaks(float x, float frequency, float seed) {
  float sampleX = x*frequency+seed;
  float column = floor(sampleX), t = fract(sampleX);
  return mix(hash(vec2(column,seed)), hash(vec2(column+1.,seed)), t);
}

vec3 mountains(vec3 sky, float x, float y) {
  float sides = .48 + .52*smoothstep(.10,.39,abs(x-.50));
  float distant = .658 - (.009 + peaks(x,10.,3.4)*.040 + peaks(x,29.,.2)*.007)*sides;
  float foreground = .678 - (.008 + peaks(x,13.,8.2)*.045 + peaks(x,33.,7.5)*.009)*sides;
  sky = mix(sky, vec3(.038,.077,.121), smoothstep(distant-.001,distant+.001,y));
  float facets = smoothstep(.38,.78,peaks(x+(y-.65)*.62,24.,6.2));
  vec3 ridgeColor = mix(vec3(.036,.069,.105), vec3(.081,.13,.174), facets*.66);
  float rim = (1.-smoothstep(.0,.034,y-foreground))*.22;
  return mix(sky, ridgeColor + vec3(.045,.060,.074)*rim, smoothstep(foreground-.001,foreground+.001,y));
}

float stars(vec2 p, float time) {
  p *= vec2(uAspect,1.)*136.;
  vec2 c = floor(p), local = fract(p);
  vec2 center = vec2(hash(c+.19),hash(c-.62))*.72+.14;
  float chance = hash(c+1.71);
  float light = smoothstep(.951,.997,chance);
  float d = length(local-center);
  return (exp(-d*d*260.)*.87 + exp(-d*d*36.)*.13)*light*(.73+.27*sin(time*1.1+chance*744.));
}

vec3 galaxy(vec2 p, float time) {
  float band = .53-.44*(p.x-.5)+.032*sin(p.x*10.);
  vec2 scale = vec2(p.x*max(1.,uAspect),p.y)*8.6;
  scale.x -= time*.021;
  vec2 turbulence = vec2(noise(scale*.71),noise(scale*.79+4.5))-.5;
  vec2 warped = scale+turbulence*2.2;
  mat2 twist = mat2(.82,-.57,.57,.82);
  vec2 second = twist*warped*2.24+7.;
  vec2 third = twist*second*2.38+3.7;
  float cloud = .48*noise(warped)+.30*noise(second)
              + .15*noise(third)+.07*noise(twist*third*2.26);
  float center = band+turbulence.y*.073;
  float haze = ribbon(p.y,center,.22);
  float spine = ribbon(p.y,center+.018,.086);
  float rift = ribbon(p.y,center+.025*sin(p.x*18.)-.007,.018) * (.32+.53*noise(warped+18.));
  float density = haze*(.20+.72*cloud*cloud) + spine*(pow(cloud,1.6)*.94);
  density *= 1.-rift*.63;
  vec3 tint = mix(vec3(.15,.28,.56),vec3(.34,.17,.43),smoothstep(.27,.93,p.x));
  vec3 silver = vec3(.16,.23,.39)*spine*pow(cloud,3.)*.67;
  return tint*density*.78 + silver;
}

void main() {
  vec2 p = vec2(vUv.x, 1.-vUv.y);
  float x = p.x, y = p.y, time = uTime;
  vec3 sky = mix(vec3(.018,.034,.071),vec3(.033,.064,.109),smoothstep(.13,.72,y));
  sky += aurora(p,time);
  sky += vec3(.56,.74,.91)*stars(p,time)*.66;
  vec3 highSky = sky;
  sky += vec3(.035,.070,.105)*ribbon(y,.65,.091)*.45;
  sky = mountains(sky,x,y);

  float dy = max(0.,y-.68);
  vec2 rippled = vec2(x+sin(y*116.+time*.32)*.004+noise(vec2(x*14.,y*72.))*.022,
                     .103+(.24-dy)*.51 + .02*noise(vec2(x*9.0, y*32.)));
  vec3 ice = mix(vec3(.060,.110,.159),vec3(.030,.052,.094),smoothstep(.0,.33,dy));
  ice += aurora(rippled,time)*min(.50, dy*2.7)*(.46+.54*noise(vec2(x*9.0,y*119.)));
  ice += vec3(.026,.044,.061)*noise(vec2(x*13.,y*251.))*.41;
  ice += vec3(.042,.077,.103)*ribbon(y,.694,.014)*.40;
  vec3 color = mix(sky,ice,smoothstep(.675,.690,y));
  if (uSpread > .001) {
    vec3 space = highSky*vec3(.74,.79,.92) + galaxy(p,time);
    color = mix(color,space,uSpread);
  }
  float vignette = 1.0-.32*pow(length((p-.50)*vec2(1.32,.94)),1.65);
  gl_FragColor = vec4(color*vignette + vec3((hash(gl_FragCoord.xy)-.5)*.005),1.);
}
`;

export function createEnvironment() {
  const scene = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 2);
  const material = new ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uAspect: { value: 1.78 }, uSpread: { value: 0 } },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0., 1.);
      }
    `,
    fragmentShader,
    depthTest: false,
    depthWrite: false,
  });
  const sky = new Mesh(new PlaneGeometry(2, 2), material);
  sky.frustumCulled = false;
  scene.add(sky);
  return { scene, camera, material };
}
