import { createScene, ORNAMENTS } from './scene.js';
import { createHandTracker, GestureController, steeringCenterWidth } from './gestures.js';
import { createGiftEditor } from './gift-editor.js';

const byId = id => document.getElementById(id);
const stage = byId('scene');
const experience = document.querySelector('.experience');
const cameraButton = byId('camera-toggle');
const cameraLabel = byId('camera-label');
const preview = byId('camera-preview');
const video = byId('camera-video');
const palmMarker = byId('steering-palm');
const cursor = byId('hand-cursor');
const tracking = byId('tracking-status');
const help = byId('help');
const dialog = byId('photo-dialog');
const photo = byId('featured-photo');
const replaceInput = byId('replacement-input');
const replaceButton = byId('replace-photo');
const previewExit = byId('preview-exit');
const message = byId('message');
const defaultHelp = help.innerHTML;
const coarsePointer = matchMedia('(pointer: coarse)').matches;
const touchHelp = '拖动旋转 <span>·</span> 双指缩放 <span>·</span> 点击挂饰';
const cameraHelp = '张掌偏向一侧转树 <span>·</span> 回中停转 <span>·</span> 指尖瞄准 <span>·</span> 捏合开合 <span>·</span> 双手缩放';
const giftConfig = byId('gift-config');
const portable = Boolean(giftConfig);
document.body.classList.toggle('gift-view',portable);
preview.style.setProperty('--steering-width', (steeringCenterWidth * 100) + '%');
video.addEventListener('resize', () => {
  if (video.videoWidth && video.videoHeight) preview.style.setProperty('--camera-ratio', video.videoWidth / video.videoHeight);
});
let messageTimer;
let activeIndex = null;
let highlighted = null;
let projected = [];
let inStarfield = false;

const photoAspects = [1200/1800, 1200/1680, 1200/800, 1200/1799, 1200/801, 1200/1799];
const defaultPhotos = ORNAMENTS.map((ornament,index) => ({
  id:'sample-'+index,
  title: ornament.title,
  url: '/assets/photos/' + ornament.asset + '.jpg',
  aspect: photoAspects[index],
}));
let photos = portable
  ? (JSON.parse(giftConfig.textContent)?.photos ?? []).map((photo,index)=>({...photo,id:'gift-'+index}))
  : defaultPhotos;
let buttons = [];
let editor;

function syncOrnaments() {
  if (buttons.length !== photos.length) {
    const container = byId('ornaments');
    container.replaceChildren();
    buttons = photos.map((_,index) => {
      const button = document.createElement('button');
      button.className = 'ornament';
      button.type = 'button';
      button.style.setProperty('--hue',ORNAMENTS[index%ORNAMENTS.length].color);
      button.addEventListener('click',() => openPhoto(index));
      button.hidden = true;
      container.append(button);
      return button;
    });
  }
  buttons.forEach(updateOrnamentLabel);
}
syncOrnaments();

function updateOrnamentLabel(button,index) {
  const label = '查看照片 ' + photos[index].title;
  button.title = photos[index].title;
  button.setAttribute('aria-label',label);
}

function highlight(index) {
  if (index === highlighted) return;
  if (highlighted !== null) buttons[highlighted].classList.remove('highlight');
  highlighted = index;
  if (index !== null) buttons[index].classList.add('highlight');
}

function updateHelp() {
  const cameraEnabled = cameraButton.getAttribute('aria-pressed') === 'true';
  if (inStarfield) {
    help.textContent = cameraEnabled ? '双手靠拢或向下滚动 · 回到圣诞树' :
      coarsePointer ? '双指靠拢 · 回到圣诞树' : '向下滚动或按 − · 回到圣诞树';
  } else {
    help.innerHTML = cameraEnabled ? cameraHelp : coarsePointer ? touchHelp : defaultHelp;
  }
}

function drawNodes(placements, ready, spread) {
  projected = placements;
  experience.classList.toggle('ready',ready);
  const showStarfield = spread > .71;
  if (inStarfield !== showStarfield) {
    inStarfield = showStarfield;
    experience.classList.toggle('starfield',inStarfield);
    updateHelp();
  }
  for (let index = 0; index < buttons.length; index++) {
    const node = placements[index];
    const button = buttons[index];
    button.hidden = !node.visible;
    if (node.visible) button.style.transform = 'translate3d(' + Math.round(node.x-21) + 'px,' + Math.round(node.y-21) + 'px,0)';
  }
}

function announce(text, duration = 3900) {
  clearTimeout(messageTimer);
  message.textContent = text;
  message.hidden = false;
  if (duration) messageTimer = setTimeout(() => { message.hidden = true; },duration);
}

let scene;
try {
  scene = createScene(stage,drawNodes,photos.length);
  updateHelp();
} catch (error) {
  console.error(error);
  announce('当前浏览器无法开启 WebGL。请在 Chrome 中开启图形加速后重试。',0);
  cameraButton.disabled = true;
}

function setDialogOrigin(index) {
  const node = projected[index];
  if (!node) return;
  dialog.style.setProperty('--from-x',(node.x - innerWidth/2) + 'px');
  dialog.style.setProperty('--from-y',(node.y - innerHeight/2) + 'px');
}

function renderPhoto(index) {
  const { title,url,aspect } = photos[index];
  dialog.style.setProperty('--picture-aspect',aspect);
  photo.src = url;
  photo.alt = title;
  byId('photo-title').textContent = title;
  byId('photo-count').textContent = String(index+1).padStart(2,'0') + ' / ' + String(photos.length).padStart(2,'0');
}

function openPhoto(index) {
  if (!scene || dialog.open || !projected[index]?.visible) return;
  activeIndex = index;
  highlight(null);
  cursor.hidden = true;
  scene.focus(true);
  setDialogOrigin(index);
  renderPhoto(index);
  scene.sparkle(index);
  dialog.showModal();
  byId('close-photo').focus({ preventScroll:true });
}

function closePhoto() {
  if (!dialog.open || dialog.classList.contains('closing')) return;
  if (activeIndex !== null) {
    setDialogOrigin(activeIndex);
    scene.sparkle(activeIndex);
  }
  dialog.classList.add('closing');
  const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 10 : 290;
  setTimeout(() => {
    dialog.close();
    dialog.classList.remove('closing');
    activeIndex = null;
    scene.focus(Boolean(stream));
  },duration);
}

byId('close-photo').addEventListener('click',closePhoto);
dialog.addEventListener('cancel',event => { event.preventDefault(); closePhoto(); });
dialog.addEventListener('click',event => {
  if (event.target === dialog) closePhoto();
});

if (!portable) {
  editor = createGiftEditor({
    defaultPhotos,
    onChange(next) {
      const openedPhoto = photos[activeIndex]?.id;
      highlight(null);
      photos = next;
      projected = [];
      syncOrnaments();
      scene?.setOrnamentCount(photos.length);
      if (openedPhoto && dialog.open) {
        const index = photos.findIndex(photo => photo.id === openedPhoto);
        if (index < 0) {
          activeIndex = null;
          closePhoto();
        } else {
          activeIndex = index;
          renderPhoto(index);
        }
      }
    },
    onOpen() {
      cursor.hidden = true;
      highlight(null);
      gesture.reset();
      scene?.steer(0);
      scene?.freezeZoom();
    },
    onPreview() {
      stopCamera();
      document.body.classList.add('previewing');
      previewExit.hidden = false;
      scene?.replayIntro();
    },
  });
  previewExit.addEventListener('click',() => {
    document.body.classList.remove('previewing');
    previewExit.hidden = true;
    void editor.open();
  });
  replaceButton.addEventListener('click',() => replaceInput.click());
  replaceInput.addEventListener('change',async () => {
    const [file] = replaceInput.files;
    replaceInput.value = '';
    if (file && activeIndex !== null && !await editor.replace(photos[activeIndex].id,file)) {
      replaceButton.textContent = '图片打不开，重新选择';
      setTimeout(() => { replaceButton.textContent = '更换照片'; },3300);
    }
  });
}

const pointers = new Map();
function pointerGap() {
  const [a,b] = pointers.values();
  return a && b ? Math.hypot(a.x-b.x,a.y-b.y) : 0;
}
stage.addEventListener('pointerdown',event => {
  if (!scene || event.button !== 0 || (event.pointerType !== 'touch' && !event.isPrimary)) return;
  pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
  stage.setPointerCapture(event.pointerId);
});
stage.addEventListener('pointermove',event => {
  const before = pointers.get(event.pointerId);
  if (!before) return;
  const previousGap = pointerGap();
  pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
  if (pointers.size > 1) {
    if (previousGap > 12) scene.setZoom(scene.zoom*Math.max(.86,Math.min(1.17,pointerGap()/previousGap)),true);
  } else if (event.clientX !== before.x) {
    scene.rotateBy((event.clientX-before.x)*.008);
  }
});
stage.addEventListener('lostpointercapture',event => pointers.delete(event.pointerId));
experience.addEventListener('wheel',event => {
  if (!scene || dialog.open || editor?.dialog.open) return;
  event.preventDefault();
  let distance = event.deltaY;
  if (event.deltaMode === 1) distance *= 16;
  if (event.deltaMode === 2) distance *= innerHeight;
  scene.setZoom(scene.zoom * Math.exp(-Math.max(-165,Math.min(165,distance))*.0019));
},{ passive:false });
window.addEventListener('keydown',event => {
  if (!scene || dialog.open || editor?.dialog.open || event.ctrlKey || event.metaKey || event.altKey || event.target.closest?.('input')) return;
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault();
    scene.rotateBy(event.key === 'ArrowLeft' ? -.20 : .20);
  }
  if (event.key === '+' || event.key === '-' || event.key === '=') {
    event.preventDefault();
    scene.setZoom(scene.zoom*(event.key === '-' ? .91 : 1.10));
  }
});

const gesture = new GestureController();
let stream = null;
let stopWatching = null;
let handTracker = null;
let cameraRequest = 0;
let priorHandMode = '';
let turningByHand = false;
let zoomingByHand = false;
let cursorPauseTimer;

const gestureStatus = {
  waiting: '等待手势',
  idle: '张掌旋转 · 伸指瞄准',
  point: '瞄准挂饰后捏合',
  pointPaused: '准星暂停',
  pinch: '松开手指后可再次捏合',
  zoom: '拉开或靠拢双手',
  zoomPaused: '缩放已暂停',
  twoHands: '张开双掌开始缩放',
};

function updateCameraGuide(observation) {
  const steering = observation.mode === 'rotate' && !dialog.open;
  preview.classList.toggle('steering', steering);
  preview.classList.toggle('turning', steering && observation.direction !== 0);
  palmMarker.hidden = !steering;
  if (steering) {
    palmMarker.style.left = (observation.palm.x * 100) + '%';
    palmMarker.style.top = (observation.palm.y * 100) + '%';
  }

  let status = gestureStatus[observation.mode];
  if (dialog.open) status = '再次捏合关闭照片';
  else if (steering) {
    if (!observation.turnReady) status = '先将手掌放到中间';
    else if (observation.direction < 0) status = '向左旋转 · 回中停止';
    else if (observation.direction > 0) status = '向右旋转 · 回中停止';
    else status = '已停转 · 张掌偏向一侧继续';
  }
  if (tracking.textContent !== status) tracking.textContent = status;
}

function nearestNode(x,y,stickyIndex) {
  let best = null;
  let bestDistance = innerWidth < 740 ? 31 : 35;
  for (let index = 0; index < projected.length; index++) {
    const node = projected[index];
    if (!node.visible) continue;
    const distance = Math.hypot(node.x-x,node.y-y);
    if (distance < bestDistance) {
      best = index;
      bestDistance = distance;
    }
  }
  const previous = projected[stickyIndex];
  if (previous?.visible) {
    const distance = Math.hypot(previous.x-x,previous.y-y);
    if (distance < 43 && (best === null || distance <= bestDistance+8)) return stickyIndex;
  }
  return best;
}

function handFrame(landmarks,time,aspect) {
  if (editor?.dialog.open) return;
  const observation = gesture.update(landmarks,time,aspect);
  const { mode } = observation;
  clearTimeout(cursorPauseTimer);
  const enteringPoint = mode === 'point' && priorHandMode !== mode;
  priorHandMode = mode;
  const turning = Boolean(observation.turnRate) && !dialog.open;
  const zooming = mode === 'zoom' && !dialog.open;
  if (turning) scene.steer(observation.turnRate);
  else if (turningByHand) scene.steer(0);
  if (enteringPoint) scene.focus(true);
  if (zoomingByHand && !zooming) scene.freezeZoom();
  turningByHand = turning;
  zoomingByHand = zooming;
  updateCameraGuide(observation);

  if (dialog.open) {
    if (observation.tap) closePhoto();
    return;
  }
  if (observation.zoomFactor && observation.zoomFactor !== 1) scene.setZoom(scene.zoom * observation.zoomFactor,true);

  if (observation.cursor) {
    const x = observation.cursor.x*innerWidth;
    const y = observation.cursor.y*innerHeight;
    cursor.hidden = false;
    let target = observation.chosen ?? null;
    if (mode === 'point') {
      target = nearestNode(x,y,highlighted);
      gesture.aim(target,time);
    }
    highlight(target);
    cursor.classList.toggle('locked',target !== null);
    cursor.classList.toggle('paused',mode === 'pointPaused');
    cursor.style.transform = 'translate3d(' + Math.round(x-8) + 'px,' + Math.round(y-8) + 'px,0)';
    if (mode === 'pointPaused') {
      cursorPauseTimer = setTimeout(() => { cursor.hidden = true; },observation.remainingMs);
    }
  } else {
    cursor.hidden = true;
    highlight(null);
  }
  if (observation.tap && observation.chosen !== null) openPhoto(observation.chosen);
}

function stopCamera() {
  cameraRequest++;
  stopWatching?.();
  stopWatching = null;
  clearTimeout(cursorPauseTimer);
  const activeStream = stream;
  stream = null;
  activeStream?.getTracks().forEach(track => track.stop());
  video.srcObject = null;
  preview.hidden = true;
  cursor.hidden = true;
  highlight(null);
  gesture.reset();
  priorHandMode = '';
  if (turningByHand) scene.steer(0);
  turningByHand = false;
  if (zoomingByHand) scene.freezeZoom();
  zoomingByHand = false;
  updateCameraGuide({ mode: 'waiting' });
  scene?.focus(dialog.open);
  cameraLabel.textContent = '开启摄像头';
  cameraButton.setAttribute('aria-pressed','false');
  if (scene) cameraButton.disabled = false;
  updateHelp();
}

async function startCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    announce('请用本地试玩链接在 Chrome 中开启摄像头。');
    return;
  }
  const request = ++cameraRequest;
  cameraButton.disabled = true;
  cameraLabel.textContent = '正在开启…';
  try {
    const newStream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 }, facingMode: 'user' },
      audio: false,
    });
    if (request !== cameraRequest) {
      newStream.getTracks().forEach(track=>track.stop());
      return;
    }
    stream = newStream;
    video.srcObject = stream;
    await video.play();
    if (request !== cameraRequest) return;
    preview.hidden = false;
    tracking.textContent = '正在加载手势识别';
    handTracker ??= await createHandTracker();
    if (request !== cameraRequest) return;
    scene.focus(true);
    cameraLabel.textContent = '关闭摄像头';
    cameraButton.setAttribute('aria-pressed','true');
    updateHelp();
    tracking.textContent = gestureStatus.waiting;
    for (const track of stream.getVideoTracks()) {
      const currentStream = stream;
      track.addEventListener('ended',() => {
        if (currentStream === stream) {
          stopCamera();
          announce('摄像头已断开。');
        }
      },{ once:true });
    }
    stopWatching = handTracker.watch(video,handFrame,error => {
      console.error(error);
      stopCamera();
      announce('手势识别中断，可以重新开启摄像头。');
    });
  } catch (error) {
    if (request !== cameraRequest) return;
    stopCamera();
    if (error.name === 'NotAllowedError') announce('摄像头权限未开启。可以先用鼠标试玩。');
    else if (error.name === 'NotFoundError') announce('未找到摄像头。可以先用鼠标试玩。');
    else {
      console.error(error);
      announce('摄像头或手势模型启动失败，可以重新开启或先用鼠标试玩。');
    }
  } finally {
    if (request === cameraRequest) cameraButton.disabled = false;
  }
}

cameraButton.addEventListener('click',() => stream ? stopCamera() : startCamera());
window.addEventListener('pagehide',stopCamera);
