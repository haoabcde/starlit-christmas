import * as THREE from 'three';

const tailLength = 19;
const samplesPerFlight = tailLength+1;
const clamp = THREE.MathUtils.clamp;
const smoothstep = THREE.MathUtils.smoothstep;

export function createStarflight(scene,pixelRatio,routes) {
  const count = routes.length*samplesPerFlight;
  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array(count*3);
  const colors = new Float32Array(count*3);
  const sizes = new Float32Array(count);
  const strengths = new Float32Array(count);
  const heads = new Float32Array(count);

  for (const [index,route] of routes.entries()) {
    for (let sample = 0; sample < samplesPerFlight; sample++) {
      const at = index*samplesPerFlight+sample;
      colors.set(route.color,at*3);
      heads[at] = sample === 0 ? 1 : 0;
    }
  }

  const position = new THREE.BufferAttribute(positions,3).setUsage(THREE.DynamicDrawUsage);
  const size = new THREE.BufferAttribute(sizes,1).setUsage(THREE.DynamicDrawUsage);
  const strength = new THREE.BufferAttribute(strengths,1).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position',position);
  geometry.setAttribute('aSize',size);
  geometry.setAttribute('aStrength',strength);
  geometry.setAttribute('aTint',new THREE.BufferAttribute(colors,3));
  geometry.setAttribute('aHead',new THREE.BufferAttribute(heads,1));

  const material = new THREE.ShaderMaterial({
    uniforms:{ uPixel:{ value:pixelRatio }, uTime:{ value:0 } },
    vertexShader:`
      attribute float aSize, aStrength, aHead;
      attribute vec3 aTint;
      uniform float uPixel;
      varying float vStrength, vHead;
      varying vec3 vTint;
      void main() {
        gl_Position = vec4(position.xy,0.,1.);
        gl_PointSize = max(1.,aSize*uPixel);
        vStrength = aStrength;
        vHead = aHead;
        vTint = aTint;
      }
    `,
    fragmentShader:`
      uniform float uTime;
      varying float vStrength, vHead;
      varying vec3 vTint;
      void main() {
        vec2 p = gl_PointCoord-.5;
        float d = dot(p,p);
        float core = exp(-d*205.);
        float halo = exp(-d*32.)*.58;
        float rays = exp(-abs(p.x)*188.-abs(p.y)*10.)
                   + exp(-abs(p.y)*188.-abs(p.x)*10.);
        float twinkle = .87+.13*sin(uTime*1.8+vTint.g*12.);
        float fade = 1.-smoothstep(.12,.25,d);
        float glow = (core+halo+rays*vHead*.49)*fade*vStrength*twinkle;
        gl_FragColor = vec4(mix(vTint,vec3(1.),core*.68),clamp(glow,0.,1.));
      }
    `,
    transparent:true,
    depthTest:false, depthWrite:false,
    blending:THREE.AdditiveBlending,
  });
  const trails = new THREE.Points(geometry,material);
  trails.frustumCulled = false;
  trails.renderOrder = 9;
  trails.visible = false;
  scene.add(trails);

  let time = 0;
  let direction = 1;
  let previousSpread = 0;
  const head = new THREE.Vector3();

  return {
    start(spread,now) {
      if (Math.abs(spread-previousSpread) > .0001) direction = spread > previousSpread ? 1 : -1;
      previousSpread = spread;
      time = now;
      trails.visible = spread > 0;
      material.uniforms.uTime.value = now;
    },
    draw(index,origin,spread) {
      const route = routes[index];
      const progress = smoothstep(spread,route.delay,1);
      const lift = Math.sin(Math.PI*progress);
      const endX = route.x + Math.sin(time*.22+index*1.7)*.014;
      const endY = route.y + Math.cos(time*.18+index*2.1)*.009;
      const dx = endX-origin.x;
      const dy = endY-origin.y;
      head.set(origin.x+dx*progress-dy*route.arc*lift,
               origin.y+dy*progress+dx*route.arc*lift,origin.z);

      if (trails.visible) {
        const glow = smoothstep(spread,route.delay,route.delay+.10) * route.glow;
        for (let sample = 0; sample < samplesPerFlight; sample++) {
          const at = index*samplesPerFlight+sample;
          const lag = sample/tailLength;
          const along = clamp(progress-direction*lag*.21,0,1);
          const bend = Math.sin(Math.PI*along)*route.arc;
          const curl = Math.sin(lag*11.+index)*lag*lift*.013;
          position.setXYZ(at,origin.x+dx*along-dy*bend+curl,origin.y+dy*along+dx*bend-curl,0);
          size.setX(at,sample === 0 ? route.size*(.72+progress*.28) : 1.5+(1-lag)*5.5);
          strength.setX(at,sample === 0 ? glow*(.65+.35*progress) : glow*lift*Math.pow(1-lag,1.35)*.78);
        }
      }

      return { position:head, progress };
    },
    finish() {
      if (!trails.visible) return;
      position.needsUpdate = size.needsUpdate = strength.needsUpdate = true;
    },
    dispose() {
      scene.remove(trails);
      geometry.dispose();
      material.dispose();
    },
  };
}
