import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { extname, resolve, sep } from 'node:path';
import { spawn } from 'node:child_process';
import { buildGiftTemplate } from './gift-template.mjs';

const root = fileURLToPath(new URL('.',import.meta.url));
const port = Number(process.env.CHRISTMAS_PORT || 4188);
const origin = 'http://localhost:' + port;
const openBrowser = process.argv.includes('--open');
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.task': 'application/octet-stream',
};
const paths = ['/src/','/assets/','/node_modules/three/build/','/node_modules/@mediapipe/tasks-vision/'];
const appId = 'starlit-christmas-local';

function launchChrome() {
  const child = spawn('/usr/bin/open',['-a','Google Chrome',origin],{ detached:true, stdio:'ignore' });
  child.on('error',() => process.stderr.write('请在 Chrome 打开 ' + origin + '\n'));
  child.unref();
}

const server = createServer(async (request,response) => {
  if (!['GET','HEAD'].includes(request.method)) {
    response.writeHead(405).end();
    return;
  }
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url,origin).pathname);
  } catch {
    response.writeHead(400).end();
    return;
  }
  if (pathname === '/healthz') {
    response.writeHead(200, { 'Content-Type':'text/plain' }).end(appId);
    return;
  }
  if (pathname === '/gift-template.html') {
    try {
      const html = await buildGiftTemplate(root);
      response.writeHead(200,{
        'Content-Type':'text/html; charset=utf-8',
        'Content-Length':Buffer.byteLength(html),
        'Cache-Control':'no-cache',
      });
      response.end(request.method === 'HEAD' ? undefined : html);
    } catch (error) {
      console.error(error);
      response.writeHead(500).end('Gift template could not be built');
    }
    return;
  }
  const allowedRoot = paths.find(prefix => pathname.startsWith(prefix));
  const file = resolve(root,'.' + (pathname === '/' ? '/index.html' : pathname));
  const permitted = pathname === '/index.html' || pathname === '/' ||
    (allowedRoot && file.startsWith(resolve(root,'.' + allowedRoot) + sep));
  if (!permitted) {
    response.writeHead(404).end();
    return;
  }
  try {
    const info = await stat(file);
    if (!info.isFile()) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200,{
      'Content-Type': types[extname(file)] || 'application/octet-stream',
      'Content-Length': info.size,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    if (request.method === 'HEAD') response.end();
    else {
      const stream = createReadStream(file);
      stream.on('error',() => response.destroy());
      response.on('close',() => stream.destroy());
      stream.pipe(response);
    }
  } catch {
    response.writeHead(404).end();
  }
});

server.on('error',async error => {
  if (error.code === 'EADDRINUSE' && openBrowser) {
    try {
      const running = await fetch(origin + '/healthz',{ signal:AbortSignal.timeout(1200) });
      if (running.ok && await running.text() === appId) {
        launchChrome();
        return;
      }
    } catch { /* Report the bind error below. */ }
  }
  process.stderr.write('启动失败 ' + error.message + '\n');
  process.exitCode = 1;
});

server.listen(port,'127.0.0.1',() => {
  process.stdout.write('极光下的圣诞树已启动 ' + origin + '\n');
  if (openBrowser) launchChrome();
});
