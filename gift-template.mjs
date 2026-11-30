import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import { build } from 'esbuild';

const compress = promisify(gzip);
const visionRoot = 'node_modules/@mediapipe/tasks-vision/';
const packedAssets = [
  ['gift-vision',visionRoot+'vision_bundle.mjs'],
  ['gift-model','assets/hand_landmarker.task'],
  ['gift-wasm-loader',visionRoot+'wasm/vision_wasm_internal.js'],
  ['gift-wasm-binary',visionRoot+'wasm/vision_wasm_internal.wasm'],
  ['gift-wasm-loader-nosimd',visionRoot+'wasm/vision_wasm_nosimd_internal.js'],
  ['gift-wasm-binary-nosimd',visionRoot+'wasm/vision_wasm_nosimd_internal.wasm'],
];
let packed;

const escapeScript = source => source.replace(/<\/script/gi,tag=>'<\\/'+tag.slice(2));

async function encodeAssets(root) {
  const results = await Promise.all(packedAssets.map(async ([id,file]) => {
    const compressed = await compress(await readFile(resolve(root,file)),{level:9});
    return '<script type="application/octet-stream" id="'+id+'">'+compressed.toString('base64')+'</script>';
  }));
  return results.join('\n');
}

export async function buildGiftTemplate(root) {
  packed ??= encodeAssets(root).catch(error=>{ packed = undefined; throw error; });
  const [html,css,font,fontLicense,threeLicense,mediaPipeLicense,cameraAssets,bundle] = await Promise.all([
    readFile(resolve(root,'index.html'),'utf8'),
    readFile(resolve(root,'src/styles.css'),'utf8'),
    readFile(resolve(root,'assets/great-vibes.woff2')),
    readFile(resolve(root,'assets/great-vibes-OFL.txt'),'utf8'),
    readFile(resolve(root,'node_modules/three/LICENSE'),'utf8'),
    readFile(resolve(root,'assets/mediapipe-APACHE-2.0.txt'),'utf8'),
    packed,
    build({
      absWorkingDir:root,
      entryPoints:['src/app.js'],
      bundle:true,
      format:'iife',
      minify:true,
      legalComments:'inline',
      target:['chrome108','safari16.4'],
      write:false,
    }),
  ]);
  const style = css.replace('/assets/great-vibes.woff2','data:font/woff2;base64,'+font.toString('base64'));
  const notices = ['Great Vibes',fontLicense,'Three.js',threeLicense,'Google MediaPipe',mediaPipeLicense].join('\n\n');
  const runtime = [
    '<script type="application/json" id="gift-config">null</script>',
    '<script type="text/plain" id="gift-notices">'+escapeScript(notices)+'</script>',
    cameraAssets,
    '<script>'+escapeScript(bundle.outputFiles[0].text)+'</script>',
  ].join('\n');
  return html
    .replace(/<link rel="stylesheet" href="\/src\/styles\.css">/,()=>'<style>'+style+'</style>')
    .replace(/<script type="importmap">[^\n]*<\/script>\s*/, '')
    .replace(/<script type="module" src="\/src\/app\.js"><\/script>\s*/, '')
    .replace('</body>',()=>runtime+'\n</body>');
}
