import * as THREE from 'three';
import { createEnvironment } from './environment.js';
import { createStarflight } from './starflight.js';

const TAU = Math.PI * 2;
const TREE_HEIGHT = 7.40;
const TREE_RADIUS = 3.42;
const STAR_HEIGHT = 7.84;
const INTRO_SECONDS = 6.1;
const MAX_ZOOM = 1.48;
const SPREAD_START = 1.23;
const clamp = THREE.MathUtils.clamp;
const smoothstep = THREE.MathUtils.smoothstep;

export const ORNAMENTS = [
  { y: 4.87, angle: .83, color: '#f7c982', glow: [1, .69, .31], title: '林间的极光', asset: 'aurora' },
  { y: 3.88, angle: 2.25, color: '#f38aa3', glow: [1, .32, .46], title: '雪地里的小屋', asset: 'cabin' },
  { y: 2.85, angle: -.04, color: '#8be8dd', glow: [.37, 1, .84], title: '雪落松林', asset: 'snow' },
  { y: 2.16, angle: 1.94, color: '#f7ce87', glow: [1, .73, .35], title: '白雪松林', asset: 'forest' },
  { y: 1.13, angle: .71, color: '#ef7f9a', glow: [1, .29, .48], title: '圣诞灯火', asset: 'lights' },
  { y: 3.17, angle: 4.38, color: '#b5d6ff', glow: [.62, .77, 1], title: '雪夜里的一棵树', asset: 'snowfield' },
];

const photoDestinations = [
  [.66,.28,-.38],[-.62,.24,.36],[.37,-.54,.40],
  [-.77,-.33,.32],[.82,-.27,-.43],[-.34,.57,.38],
];
const bellDestinations = [
  [.31,.56,-.33],[-.48,.07,.36],[.57,.01,-.42],[-.21,-.47,.40],[-.65,-.61,-.31],
];
const ribbonFlights = [
  { height:.24,x:-.82,y:-.14,arc:.41,delay:.13,color:[.62,.78,1],size:10,glow:.72 },
  { height:.51,x:.82,y:.48,arc:-.43,delay:.09,color:[.72,.81,1],size:11,glow:.76 },
  { height:.75,x:-.46,y:.72,arc:.52,delay:.16,color:[.68,.85,1],size:9,glow:.61 },
];
const starDestination = {
  x:.53,y:.65,arc:-.52,delay:.10,color:[.69,.83,1],size:30,glow:1.10,
};

function randomSource(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function radiusAt(t) {
  return TREE_RADIUS * Math.pow(1 - t, .96) * (.90 + .14 * Math.cos(t * TAU * 7.0 + .9)) + .035;
}

function spiralAt(t) {
  const angle = t * TAU * 6.7 + 1.91;
  const radius = TREE_RADIUS * Math.pow(1 - t, .96) * (1.10 + .032 * Math.cos(t * 11)) + .035;
  return new THREE.Vector3(radius * Math.cos(angle), .25 + t * TREE_HEIGHT, radius * Math.sin(angle));
}

class SpiralCurve extends THREE.Curve {
  getPoint(t, target = new THREE.Vector3()) {
    return target.copy(spiralAt(t));
  }

  // Keep UV x tied to height instead of to the length of each turn.
  getPointAt(t, target = new THREE.Vector3()) {
    return this.getPoint(t, target);
  }

  getTangentAt(t, target = new THREE.Vector3()) {
    return this.getTangent(t, target);
  }
}

const pointVertex = /* glsl */ `
uniform float uTime, uReveal, uPixel, uOpacity, uKind, uReflect;
attribute float aSize, aSeed;
attribute vec3 aColor;
#ifdef STARFIELD
  uniform float uSpread, uFieldAngle;
  attribute vec3 aField;
#endif
varying vec3 vColor;
varying float vAlpha, vSeed;

void main() {
  vec3 p = position;
  float visibility = 1.;
  if (uKind < .5) {
    float progress = position.y / 7.40;
    visibility = smoothstep(progress*.95-.042, progress*.95+.048, uReveal);
    float wake = exp(-abs(progress-uReveal)*25.)*(1.-smoothstep(.89,1.,uReveal));
    p.xz *= 1. + wake*(.14*sin(aSeed*6.283)+.11);
    p.x += .024*sin(uTime*.98 + aSeed*48. + p.z);
    p.z += .019*cos(uTime*.79 + aSeed*72. + p.y);
    p.y += .033*sin(uTime*.74 + aSeed*50.) + wake*.15;
  } else if (uKind < 1.5) {
    float theta = uTime*.08 + length(p.xz)*2.5 + aSeed*16.;
    p.y += sin(theta)*.028;
  } else if (uKind < 2.5) {
    p.y = mod(p.y + 2.5 - uTime*(.26 + .55*aSeed), 14.)-2.5;
    p.x += sin(uTime*.46+ aSeed*51.)*.38;
    p.z += sin(uTime*.25+ aSeed*68.)*.21;
  }

  if (uReflect > .5) {
    p.x += sin(p.y*8.+aSeed*6.+uTime*.46)*.10;
    p.y = -.27*p.y - .04;
    visibility *= .3*exp(position.y*-.28);
  }

  vec4 mv = modelViewMatrix * vec4(p, 1.);
  float depth = clamp(18./(-mv.z), .57, 2.55);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(aSize*uPixel*depth, 1.0, 9.);
  vColor = aColor;
  float wave = .5 + .5*sin(uTime*(.95+mod(aSeed*69.,2.4)) + aSeed*724.);
  float glitter = .41 + .46*wave + .66*pow(wave,14.);
  float distanceShade = 1.-.35*smoothstep(14.5,19.9,-mv.z);
  vAlpha = visibility * glitter * uOpacity * distanceShade;
  vSeed = aSeed;

  #ifdef STARFIELD
    if (uSpread > 0.) {
      // Project the same tree particles onto fixed, depth-layered points across the sky.
      float delay = .18 * aField.z;
      float flow = smoothstep(delay,1.,uSpread);
      float wave = sin(3.14159 * flow);
      float drift = .014 + .033 * aField.z;
      vec2 destination = aField.xy;
      destination += drift * vec2(sin(uTime*.13+aSeed*14.),cos(uTime*.11+aSeed*17.));
      destination.x += sin(uFieldAngle) * drift * 1.6;
      destination.y += cos(uFieldAngle) * drift * .37;
      vec2 arc = vec2(-aField.y, aField.x) * wave * (.14 + .15*aField.z);
      gl_Position.xy = mix(gl_Position.xy,(destination+arc)*gl_Position.w,flow);

      float bright = pow(aSeed,3.4);
      float foreground = smoothstep(.941,.996,aSeed);
      float flare = smoothstep(.996,.9999,aSeed);
      float radius = .97 + bright*2.28 + foreground*.47 + flare*6.1;
      vec3 starColor = mix(vec3(.48,.66,1.),vec3(.95,.92,1.),aField.z);
      starColor = mix(starColor,vec3(1.,.84,.71),smoothstep(.78,.98,aField.z)*.48);
      float power = .075 + .26*pow(aSeed,5.8) + foreground*.15 + flare*.57;
      gl_PointSize = mix(gl_PointSize,max(1.,radius*uPixel),flow) + .7*wave*(.72+bright);
      vColor = mix(vColor,starColor,flow);
      vAlpha = mix(vAlpha,power*(.66 + glitter*.45),flow) + .23*wave*pow(aSeed,4.);
      vSeed = mix(aSeed,aSeed>.997 ? 1. : .5,flow);
    }
  #endif
}
`;

const pointFragment = /* glsl */ `
varying vec3 vColor;
varying float vAlpha, vSeed;
void main() {
  vec2 p = gl_PointCoord - .5;
  float d = dot(p,p);
  float glow = exp(-d*30.)*.79 + exp(-d*100.)*.33;
  glow *= 1.-smoothstep(.14,.25,d);
  if (vSeed > .974) {
    glow += exp(-abs(p.x)*36. - abs(p.y)*10.)*.22;
    glow += exp(-abs(p.y)*36. - abs(p.x)*10.)*.22;
  }
  gl_FragColor = vec4(vColor, clamp(vAlpha*glow, 0., 1.));
}
`;

function pointMaterial(pixelRatio, kind, opacity, reflection = 0, stars = false) {
  return new THREE.ShaderMaterial({
    defines: stars ? { STARFIELD: 1 } : {},
    uniforms: {
      uTime: { value: 0 }, uReveal: { value: 0 }, uPixel: { value: pixelRatio },
      uOpacity: { value: opacity }, uKind: { value: kind }, uReflect: { value: reflection },
      uSpread: { value: 0 }, uFieldAngle: { value: 0 },
    },
    vertexShader: pointVertex,
    fragmentShader: pointFragment,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

function attachStarPositions(geometry) {
  const count = geometry.getAttribute('position').count;
  const positions = new Float32Array(count*3);
  const rng = randomSource(7172026);
  for (let i = 0; i < count; i++) {
    const x = (rng()-.5)*2.26;
    const skyX = (x+1)*.5;
    const band = .53-.44*(skyX-.5)+.032*Math.sin(skyX*10.);
    const y = rng() < .47
      ? 1-2*band+(rng()+rng()+rng()-1.5)*.65
      : (rng()-.5)*2.26;
    positions.set([x,y,rng()],i*3);
  }
  geometry.setAttribute('aField',new THREE.BufferAttribute(positions,3));
}

function pointGeometry(count, sample) {
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const seeds = new Float32Array(count);
  const colors = new Float32Array(count * 3);
  const rng = randomSource(20261201 + count);
  for (let i = 0; i < count; i++) {
    const [x, y, z, size, red, green, blue] = sample(i, rng);
    positions.set([x, y, z], i * 3);
    colors.set([red, green, blue], i * 3);
    sizes[i] = size;
    seeds[i] = rng();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

function treeParticles() {
  const foliageCount = 43400;
  return pointGeometry(65800, (i, rng) => {
    const t = Math.pow(rng(), 1.22);
    let x, y, z;
    if (i < foliageCount) {
      const angle = rng() * TAU;
      const skirt = .97 + .095 * Math.cos(angle * 8. + t * 54.);
      const distance = radiusAt(t) * Math.pow(rng(), .38) * skirt;
      x = distance * Math.cos(angle);
      z = distance * Math.sin(angle);
      y = .17 + t * TREE_HEIGHT;
    } else {
      const spine = spiralAt(t);
      const spread = .095 + .56 * (1 - t);
      const dust = (rng() + rng() + rng() - 1.5) * spread;
      x = spine.x * (.94 + dust * .65) + (rng() - .5) * spread;
      z = spine.z * (.94 + dust * .65) + (rng() - .5) * spread;
      y = spine.y + dust * .92;
    }
    const glint = rng();
    const cool = rng();
    const size = 1.27 + Math.pow(glint, 5.0) * (glint > .993 ? 5.3 : 2.55);
    const light = (.43 + .74 * Math.pow(rng(), 1.64)) * (i < foliageCount ? .87 : 1.07);
    return [x, Math.max(.10, y), z, size, light*(.62+cool*.30), light*(.79+cool*.16), light];
  });
}

function icyRings() {
  return pointGeometry(4300, (i, rng) => {
    const angle = rng() * TAU;
    const along = Math.cos(angle * 6.8 + i % 3 * 2.2);
    const distance = 3.65 + (i % 3) * .96 +(rng()+rng()-1)*(.17+.30*(1-along));
    const light = (.19 + rng() * .48) * (.24 + .76 * Math.pow(Math.max(0, along), 1.1));
    return [Math.cos(angle)*distance, .033 + rng()*.064, Math.sin(angle)*distance, .96+rng()*1.7, light*.63, light*.87, light];
  });
}

function snowParticles() {
  return pointGeometry(490, (i, rng) => {
    const light = .22 + rng() * .38;
    return [(rng() - .5)*38, (rng()-.14)*14, (rng()-.53)*27, 1.5+Math.pow(rng(),3)*5.5,
      light*.65, light*.82, light];
  });
}

function ribbonMesh(curve, radius, opacity, reflection = false) {
  const material = new THREE.ShaderMaterial({
    uniforms: { uReveal: { value: 0 }, uTime: { value: 0 }, uOpacity: { value: opacity }, uSpread: { value: 0 } },
    vertexShader: `
      varying float vProgress, vDepth;
      uniform float uSpread;
      void main() {
        vProgress = uv.x;
        vDepth = (modelMatrix * vec4(position,1.)).z;
        vec3 p = position;
        p.xz *= 1. + uSpread*.42;
        ${reflection ? 'p.y = -.25*p.y - .05;' : ''}
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.);
      }
    `,
    fragmentShader: `
      varying float vProgress, vDepth;
      uniform float uReveal, uTime, uOpacity, uSpread;
      void main() {
        float visible = 1.-smoothstep(uReveal-.006,uReveal+.002,vProgress);
        float tips = smoothstep(0.,.025,vProgress) * (1.-smoothstep(.975,1.002,vProgress));
        float sweep = .65+.35*pow(.5+.5*cos(vProgress*63.-uTime*1.14),3.);
        float nearSide = mix(.24,1.,smoothstep(-1.05,.65,vDepth));
        float spark = exp(-abs(vProgress-uReveal)*70.);
        float dissolving = 1.-smoothstep(.03,.58,uSpread);
        gl_FragColor = vec4(vec3(.71,.89,1.)+vec3(.31)*spark, uOpacity*visible*tips*sweep*nearSide*dissolving);
      }
    `,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  return new THREE.Mesh(new THREE.TubeGeometry(curve, 720, radius, 5, false), material);
}

function starMesh() {
  const vertices = [], colors = [];
  const start = Math.PI / 2;
  const tip = (i) => {
    const radius = i % 2 ? .173 : .40;
    return [Math.cos(start + i * TAU / 10)*radius, Math.sin(start + i * TAU / 10)*radius, 0];
  };
  for (let i = 0; i < 10; i++) {
    const vivid = [1.0, .65, .86, .42, .81, .52, 1.0, .57, .94, .57][i];
    const c = new THREE.Color().setRGB(vivid*.76, vivid*.90, vivid);
    vertices.push(0, 0, .155, ...tip(i), ...tip(i+1));
    colors.push(c.r, c.g, c.b, c.r*.76, c.g*.76, c.b*.76, c.r*.89, c.g*.89, c.b*.89);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
    vertexColors: true, side: THREE.DoubleSide, transparent: true,
  }));
}

function flareMesh() {
  return new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2), new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uOpacity: { value: 1 } },
    vertexShader: `
      varying vec2 vUv;
      void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform float uTime, uOpacity;
      void main() {
        vec2 p = vUv-.5;
        float d = length(p);
        float ray = 0.;
        for (int i=0; i<4; i++) {
          float angle = float(i)*.785398;
          vec2 axis = vec2(cos(angle),sin(angle));
          float parallel = abs(dot(p,axis)), crossAxis = abs(dot(p,vec2(-axis.y,axis.x)));
          float spread = i == 0 ? 6.2 : (i == 2 ? 8.2 : 12.);
          ray += exp(-abs(crossAxis)*(340.+parallel*440.) - parallel*spread)*.80;
        }
        float glow = exp(-d*13.)*.25 + exp(-d*48.)*.96;
        float fade = 1.-smoothstep(.32,.50,max(abs(p.x),abs(p.y)));
        gl_FragColor = vec4(vec3(.67,.85,1.),(glow+ray)*fade*uOpacity*(.76+.17*sin(uTime*2.02)));
      }
    `,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
}

function addBells(tree) {
  const bells = new THREE.Group();
  const bellPoints = [];
  const bellRadius = t => .030 + .119 * (t*t*.73 + t*t*t*.27);
  const bellPoint = (t, phase) => new THREE.Vector3(Math.cos(phase)*bellRadius(t), -t*.225, Math.sin(phase)*bellRadius(t));
  const segment = (a, b) => bellPoints.push(a.x,a.y,a.z,b.x,b.y,b.z);
  for (let rib = 0; rib < 10; rib++) {
    const phase = rib * TAU / 10;
    for (let line = 0; line < 9; line++) segment(bellPoint(line/9, phase), bellPoint((line+1)/9, phase));
  }
  for (const t of [.21, .83, .96, 1.0]) {
    for (let side = 0; side < 28; side++) segment(bellPoint(t,side*TAU/28),bellPoint(t,(side+1)*TAU/28));
  }
  segment(new THREE.Vector3(0, .1, 0), new THREE.Vector3(0, .0, 0));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(bellPoints,3));
  const material = new THREE.LineBasicMaterial({ color: 0xf6bd73, transparent: true, opacity: .56, blending: THREE.AdditiveBlending, depthWrite: false });
  for (const [y, theta] of [[5.88,.93],[5.26,2.48],[4.64,.30],[3.74,1.12],[2.70,2.83]]) {
    const radius = radiusAt(y/TREE_HEIGHT)*1.01;
    const bell = new THREE.LineSegments(geometry, material.clone());
    bell.position.set(Math.cos(theta)*radius,y,Math.sin(theta)*radius);
    bell.rotation.z = Math.sin(theta)*.14;
    bells.add(bell);
  }
  tree.add(bells);
  return bells;
}

export function createScene(container, onFrame, ornamentCount = ORNAMENTS.length) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.autoClear = false;
  const pixelRatio = Math.min(devicePixelRatio, 1.55);
  renderer.setPixelRatio(pixelRatio);
  container.append(renderer.domElement);
  const environment = createEnvironment();
  const scene = new THREE.Scene();
  const tree = new THREE.Group();
  scene.add(tree);
  const camera = new THREE.PerspectiveCamera(36, 1, .05, 90);
  const projection = new THREE.Vector3();
  const materials = [];

  function addPoints(geometry, parent, kind, opacity, reflection = 0, stars = false) {
    const material = pointMaterial(pixelRatio, kind, opacity, reflection, stars);
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    parent.add(points);
    materials.push(material);
    return points;
  }

  const treeGeometry = treeParticles();
  attachStarPositions(treeGeometry);
  const foliage = addPoints(treeGeometry, tree, 0, .84, 0, true);
  const reflection = addPoints(treeGeometry, tree, 0, .25, 1);
  const glimmer = pointGeometry(6600, (i,rng) => {
    const ring = (i % 8 + .65) / 8.8;
    const spread = (rng()+rng()+rng()-1.5)*.066;
    const t = Math.min(.989,Math.max(.016,ring+spread));
    const azimuth = rng()*TAU;
    const width = radiusAt(t)*(.42+.56*Math.pow(rng(),.58));
    const light = .035 + .123*Math.pow(rng(),2.0);
    return [Math.cos(azimuth)*width,.17+t*TREE_HEIGHT,Math.sin(azimuth)*width,
      3.0 + Math.pow(rng(),1.8)*7.6,light*.64,light*.85,light];
  });
  const highlights = addPoints(glimmer, tree, 0, .67);
  const iceRings = addPoints(icyRings(), scene, 1, .94);
  const snow = addPoints(snowParticles(), scene, 2, .67);

  const spiral = new SpiralCurve();
  const ribbons = [ribbonMesh(spiral,.0105,.66),ribbonMesh(spiral,.025,.20),ribbonMesh(spiral,.052,.042),ribbonMesh(spiral,.016,.044,true)];
  for (const ribbon of ribbons) tree.add(ribbon);
  const bells = addBells(tree);

  const star = new THREE.Group();
  const facets = starMesh();
  const flare = flareMesh();
  star.add(facets, flare);
  tree.add(star);
  const bellHomes = bells.children.map(bell => ({ position:bell.position.clone(), tilt:bell.rotation.z }));
  const decorationRoutes = [
    ...bellDestinations.map(([x,y,arc],index) => ({
      x,y,arc,delay:.067+index*.017,color:[1,.69,.38],size:10.5,glow:.80,
    })),
    ...ribbonFlights,
    starDestination,
  ];
  const flightOrigin = new THREE.Vector3();
  let nodes = [];
  let starflight;

  function setOrnamentCount(count) {
    if (starflight && count === nodes.length) return;
    nodes = Array.from({ length:count },(_,index) => {
      const preset = ORNAMENTS[index];
      const angle = count <= ORNAMENTS.length ? preset.angle : .84+index*2.39996;
      const y = count <= ORNAMENTS.length ? preset.y : 5.88-(index+.5)/count*4.85;
      const radius = radiusAt(y/TREE_HEIGHT)*.99;
      return new THREE.Vector3(Math.cos(angle)*radius,y,Math.sin(angle)*radius);
    });
    const photoRoutes = nodes.map((_,index) => {
      const angle = index*2.39996;
      const distance = Math.sqrt((index+.8)/count);
      const [x,y,arc] = count <= ORNAMENTS.length ? photoDestinations[index] :
        [Math.cos(angle)*distance*.9,Math.sin(angle)*distance*.74,index%2 ? -.37 : .37];
      return {
        x,y,arc,delay:.018+(index%8)*.013,color:ORNAMENTS[index%ORNAMENTS.length].glow,size:12.5,glow:.91,
      };
    });
    starflight?.dispose();
    starflight = createStarflight(scene,pixelRatio,[...photoRoutes,...decorationRoutes]);
  }

  setOrnamentCount(ornamentCount);

  const burst = addPoints(pointGeometry(125, (i, rng) => {
    const elevation = rng() * 2 - 1;
    const phase = rng()*TAU;
    const radial = Math.sqrt(1-elevation*elevation);
    const speed = .24 + rng()*.72;
    return [Math.cos(phase)*radial*speed,elevation*speed,Math.sin(phase)*radial*speed,1.4+rng()*2.8,.71,.86,1];
  }), scene, 3, 0);
  burst.visible = false;

  const start = performance.now();
  let width, height, aspect;
  let zoom = 1, renderedZoom = 1;
  let zoomResponse = 12;
  let angle = 0, renderedAngle = 0;
  let handTurnRate = 0, handTurnValidUntil = 0;
  let gestureFocused = false;
  let rotated = false;
  let burstStarted = -100;
  let introSkipped = reduced;
  let introStarted = start;
  let lastTime = start;
  let now = start;
  let intro = 0;
  let spread = 0;

  function resize() {
    width = container.clientWidth;
    height = Math.max(1, container.clientHeight);
    aspect = Math.max(.15,width/height);
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    environment.material.uniforms.uAspect.value = aspect;
    renderer.setSize(width,height,false);
  }

  function project(index) {
    projection.copy(nodes[index]).applyMatrix4(tree.matrixWorld);
    const front = projection.z > -.72 * renderedZoom;
    projection.project(camera);
    return {
      x: (projection.x + 1) * width / 2,
      y: (1 - projection.y) * height / 2,
      visible: intro > .985 && spread < .077 && front && Math.abs(projection.x) < .98 && Math.abs(projection.y) < .95,
    };
  }

  function followFlight(object,flight) {
    object.position.copy(flight.position).unproject(camera);
    tree.worldToLocal(object.position);
  }

  function animateDecorations(time,finish) {
    starflight.start(spread,time);
    bells.visible = intro > .92;
    for (const [index,bell] of bells.children.entries()) {
      const home = bellHomes[index];
      bell.position.copy(home.position);
      bell.rotation.set(0,0,home.tilt);
      bell.scale.setScalar(1);
      bell.material.opacity = .56;
      if (spread > 0) {
        flightOrigin.copy(home.position).applyMatrix4(tree.matrixWorld).project(camera);
        const flight = starflight.draw(nodes.length+index,flightOrigin,spread);
        followFlight(bell,flight);
        bell.rotation.y = flight.progress * (index%2 ? -2.5 : 2.5);
        bell.rotation.z += Math.sin(flight.progress*Math.PI)*.7;
        bell.scale.setScalar(1-.69*flight.progress);
        bell.material.opacity *= 1-smoothstep(flight.progress,.57,.94);
      }
      bell.visible = bell.material.opacity > .003;
    }

    star.scale.setScalar(.58+.42*finish);
    let starOpacity = 1;
    if (spread > 0) {
      for (const [index,node] of nodes.entries()) {
        flightOrigin.copy(node).applyMatrix4(tree.matrixWorld).project(camera);
        starflight.draw(index,flightOrigin,spread);
      }
      for (const [index,route] of ribbonFlights.entries()) {
        flightOrigin.copy(spiralAt(route.height)).applyMatrix4(tree.matrixWorld).project(camera);
        starflight.draw(nodes.length+bells.children.length+index,flightOrigin,spread);
      }
      flightOrigin.copy(star.position).applyMatrix4(tree.matrixWorld).project(camera);
      const flight = starflight.draw(nodes.length+decorationRoutes.length-1,flightOrigin,spread);
      followFlight(star,flight);
      star.rotation.z += Math.sin(flight.progress*Math.PI)*.56;
      star.scale.multiplyScalar(1-.66*flight.progress);
      starOpacity = 1-smoothstep(flight.progress,.36,.98);
    }
    star.visible = starOpacity > .003;
    facets.material.opacity = starOpacity;
    flare.material.uniforms.uOpacity.value = starOpacity;
    starflight.finish();
  }

  function frame(timestamp) {
    now = timestamp;
    const time = (timestamp-start)/1000;
    const dt = Math.min((timestamp-lastTime)/1000,.050);
    lastTime = timestamp;
    intro = introSkipped ? 1 : clamp((timestamp-introStarted)/1000/INTRO_SECONDS,0,1);
    const growth = intro*intro*(3-2*intro);
    if (!rotated && !gestureFocused && !reduced && intro >= 1) angle += dt*.107;
    if (handTurnRate && timestamp < handTurnValidUntil) {
      angle += handTurnRate*dt;
      renderedAngle = angle;
    } else {
      handTurnRate = 0;
      renderedAngle = THREE.MathUtils.lerp(renderedAngle,angle,1-Math.exp(-dt*15));
    }
    renderedZoom = THREE.MathUtils.lerp(renderedZoom,zoom,1-Math.exp(-dt*zoomResponse));
    const spreadTarget = smoothstep(renderedZoom,SPREAD_START,MAX_ZOOM-.008);
    spread = reduced || Math.abs(spread-spreadTarget) < .001
      ? spreadTarget
      : THREE.MathUtils.lerp(spread,spreadTarget,1-Math.exp(-dt*8));

    const distance = 17.9 + Math.max(0,(1.12-aspect))*13.5;
    const heightTarget = aspect < .80 ? 3.45 : 3.68;
    camera.position.set(0,4.64,distance);
    camera.lookAt(0,heightTarget,0);
    camera.updateMatrixWorld();
    tree.rotation.y = renderedAngle;
    const treeScale = Math.min(renderedZoom,SPREAD_START+.035);
    tree.scale.setScalar(treeScale);
    tree.position.y = -3.4*(treeScale-1);
    tree.updateMatrixWorld(true);

    for (const mat of materials) {
      mat.uniforms.uTime.value = time;
      mat.uniforms.uReveal.value = growth;
    }
    for (const mesh of ribbons) {
      mesh.material.uniforms.uTime.value = time;
      mesh.material.uniforms.uReveal.value = growth;
      mesh.material.uniforms.uSpread.value = spread;
      mesh.visible = spread < .58;
    }
    foliage.material.uniforms.uSpread.value = spread;
    foliage.material.uniforms.uFieldAngle.value = renderedAngle;
    reflection.material.uniforms.uOpacity.value = .25*(1-smoothstep(spread,0,.52));
    highlights.material.uniforms.uOpacity.value = .67*(1-smoothstep(spread,.08,.63));
    iceRings.material.uniforms.uOpacity.value = .94*(1-spread);
    snow.material.uniforms.uOpacity.value = .67*(1-spread);
    reflection.visible = spread < .52;
    highlights.visible = spread < .63;
    iceRings.visible = snow.visible = spread < .995;

    const finish = clamp((intro-.82)/.18,0,1);
    star.position.copy(spiralAt(growth));
    star.position.y = THREE.MathUtils.lerp(star.position.y,STAR_HEIGHT,finish);
    star.position.x *= 1-finish;
    star.position.z *= 1-finish;
    star.rotation.y = -renderedAngle;
    star.rotation.z = 0;
    facets.rotation.y = Math.sin(time*.58)*.23;
    facets.rotation.z = Math.sin(time*.33)*.049;
    flare.material.uniforms.uTime.value = time;
    animateDecorations(reduced ? 0 : time,finish);

    const burstTime = (timestamp-burstStarted)/760;
    burst.visible = burstTime >= 0 && burstTime < 1;
    if (burst.visible) {
      burst.scale.setScalar(.10 + burstTime*1.90);
      burst.material.uniforms.uOpacity.value = (1-burstTime)*.88;
    }
    environment.material.uniforms.uTime.value = reduced ? 0 : time;
    environment.material.uniforms.uSpread.value = spread;
    renderer.render(environment.scene, environment.camera);
    renderer.clearDepth();
    renderer.render(scene, camera);
    onFrame(nodes.map((point, index) => project(index)), intro > .985, spread);
  }

  resize();
  new ResizeObserver(resize).observe(container);
  renderer.setAnimationLoop(frame);

  return {
    get zoom() { return zoom; },
    setOrnamentCount,
    replayIntro() {
      zoom = renderedZoom = 1;
      angle = renderedAngle = spread = 0;
      handTurnRate = 0;
      rotated = gestureFocused = false;
      introSkipped = reduced;
      introStarted = performance.now();
    },
    setZoom(value,fromHand = false) {
      zoom = clamp(value,.76,MAX_ZOOM);
      zoomResponse = fromHand ? 34 : 12;
      introSkipped = true;
    },
    freezeZoom() { zoom = renderedZoom; },
    steer(rate) {
      if (!handTurnRate || !rate) angle = renderedAngle;
      handTurnRate = rate;
      if (rate) {
        handTurnValidUntil = performance.now()+115;
        rotated = true;
        introSkipped = true;
      }
    },
    rotateBy(delta) {
      handTurnRate = 0;
      rotated = true;
      angle += delta;
      introSkipped = true;
    },
    focus(value) {
      gestureFocused = value;
      if (value) {
        angle = renderedAngle;
        handTurnRate = 0;
      }
    },
    sparkle(index) {
      burst.position.copy(nodes[index]).applyMatrix4(tree.matrixWorld);
      const { glow } = ORNAMENTS[index%ORNAMENTS.length];
      const color = burst.geometry.getAttribute('aColor');
      for (let i = 0; i < color.count; i++) color.setXYZ(i,...glow);
      color.needsUpdate = true;
      burstStarted = now;
    },
  };
}
