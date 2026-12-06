const tuning = {
  pinchOn: .29,
  pinchOff: .47,
  pinchFirm: .20,
  pinchFirmHoldMs: 30,
  pinchHoldMs: 55,
  pinchReleaseMs: 70,
  targetMemoryMs: 260,
  pinchTargetReach: .20,
  turnDeadZone: .10,
  turnFullSpeedOffset: .235,
  turnMaxRadiansPerSecond: 2.10,
  pointerMinHz: 3.4,
  pointerSpeedGain: 16,
  pointerMarginX: .14,
  pointerTop: .15,
  pointerBottom: 2/3,
  pointerPauseMs: 120,
  twoHandGap: .16,
  zoomToSingleHandMs: 165,
  zoomMinHz: 4.2,
  zoomSpeedGain: 6.0,
  zoomDeadZone: .016,
  zoomMaxLogStep: .12,
  zoomSensitivity: .92,
  trackingGapMs: 240,
  detectionIntervalMs: 48,
};

export const steeringCenterWidth = tuning.turnDeadZone * 2;

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const smooth = (a, b, strength) => a + (b - a) * strength;
const distance = (a, b, aspect) => Math.hypot((a.x - b.x) * aspect, a.y - b.y);

// 1€ speed-adaptive filter, with time in seconds and normalized input values.
class AdaptiveMotion {
  constructor(minHz, speedGain) {
    this.minHz = minHz;
    this.speedGain = speedGain;
    this.reset();
  }

  reset() {
    this.time = null;
    this.speed = 0;
  }

  next(value,time) {
    if (this.time === null) {
      this.time = time;
      this.raw = this.filtered = value;
      return value;
    }
    const seconds = Math.max(.001,(time-this.time)/1000);
    const alpha = hz => 1 / (1 + 1 / (2*Math.PI*hz*seconds));
    this.speed = smooth(this.speed,(value-this.raw)/seconds,alpha(4));
    this.filtered = smooth(this.filtered,value,alpha(this.minHz+this.speedGain*Math.abs(this.speed)));
    this.raw = value;
    this.time = time;
    return this.filtered;
  }
}

function fingerExtended(points, pip, dip, tip, aspect) {
  const a = points[pip], b = points[dip], c = points[tip];
  const ax = (b.x - a.x) * aspect, ay = b.y - a.y;
  const bx = (c.x - b.x) * aspect, by = c.y - b.y;
  const straight = (ax * bx + ay * by) / Math.max(.0001,Math.hypot(ax,ay) * Math.hypot(bx,by));
  return straight > .55 && distance(points[0],c,aspect) > distance(points[0],a,aspect)*1.20;
}

function handPose(points, aspect) {
  const palmSize = Math.max(.025, (distance(points[0],points[9],aspect) + distance(points[5],points[17],aspect))*.5);
  const extended = [[6,7,8],[10,11,12],[14,15,16],[18,19,20]]
    .map(([pip,dip,tip]) => fingerExtended(points,pip,dip,tip,aspect));
  const palm = { x: 1 - (points[0].x + points[5].x + points[9].x + points[17].x)*.25,
    y: (points[0].y + points[5].y + points[9].y + points[17].y)*.25 };
  const pinch = distance(points[4],points[8],aspect) / palmSize;
  const midpoint = { x:(points[4].x + points[8].x)*.5, y:(points[4].y + points[8].y)*.5 };
  return { palm, midpoint, pointer: extended[0], spread: extended.filter(Boolean).length >= 3, pinch };
}

function pointerPosition(point) {
  const normalize = (coordinate, min, max) => clamp((coordinate-min)/(max-min),.015,.985);
  const { pointerMarginX, pointerTop, pointerBottom } = tuning;
  return { x:normalize(1-point.x,pointerMarginX,1-pointerMarginX), y:normalize(point.y,pointerTop,pointerBottom) };
}

export class GestureController {
  constructor() {
    this.pointerX = new AdaptiveMotion(tuning.pointerMinHz,tuning.pointerSpeedGain);
    this.pointerY = new AdaptiveMotion(tuning.pointerMinHz,tuning.pointerSpeedGain);
    this.zoomMotion = new AdaptiveMotion(tuning.zoomMinHz,tuning.zoomSpeedGain);
    this.reset();
  }

  reset() {
    this.resetSingleHand();
    this.resetZoom();
    this.lastTwoHandsTime = null;
    this.lastObservationTime = null;
    this.pausedPointer = null;
  }

  resetSingleHand() {
    this.turnReady = false;
    this.resetPointer();
    this.pinchStarted = null;
    this.pinchReleasedAt = null;
    this.pinchArmed = false;
    this.pinchTarget = null;
    this.target = null;
  }

  resetPointer() {
    this.cursor = null;
    this.pointerX.reset();
    this.pointerY.reset();
  }

  resetZoom() {
    this.zoomReference = null;
    this.zoomMotion.reset();
  }

  aim(index, time) {
    this.target = index === null || !this.cursor ? null : { index, time, cursor: this.cursor };
  }

  holdPointer(time) {
    if (this.pausedPointer === null) return null;
    const remainingMs = this.pausedPointer.until-time;
    if (remainingMs > 0) return { mode:'pointPaused', cursor:this.pausedPointer.cursor, remainingMs };
    this.pausedPointer = null;
    return null;
  }

  update(hands, time, aspect = 4/3) {
    if (this.lastObservationTime !== null && time-this.lastObservationTime > tuning.trackingGapMs) this.reset();
    this.lastObservationTime = time;

    if (hands.length >= 2) {
      const [left,right] = hands.slice(0,2).map(points => handPose(points,aspect));
      const gap = distance(left.palm,right.palm,aspect);
      this.resetSingleHand();
      this.pausedPointer = null;
      this.lastTwoHandsTime = time;
      if (!left.spread || !right.spread || gap < tuning.twoHandGap) {
        this.resetZoom();
        return { mode: 'twoHands' };
      }
      const filtered = this.zoomMotion.next(Math.log(gap),time);
      this.zoomReference ??= filtered;
      const change = filtered-this.zoomReference;
      const moving = Math.abs(change) >= tuning.zoomDeadZone;
      if (moving) this.zoomReference = filtered;
      const step = moving ? clamp(change,-tuning.zoomMaxLogStep,tuning.zoomMaxLogStep) : 0;
      return { mode: 'zoom', zoomFactor: Math.exp(step*tuning.zoomSensitivity) };
    }

    this.resetZoom();
    if (this.lastTwoHandsTime !== null && time-this.lastTwoHandsTime <= tuning.zoomToSingleHandMs) {
      return { mode: 'zoomPaused' };
    }
    this.lastTwoHandsTime = null;
    if (hands.length === 0) {
      const displayedPointer = this.cursor;
      if (displayedPointer && this.pausedPointer === null) {
        this.pausedPointer = { cursor:displayedPointer, until:time+tuning.pointerPauseMs };
      }
      this.resetSingleHand();
      return this.holdPointer(time) ?? { mode:'waiting' };
    }

    const hand = handPose(hands[0],aspect);
    const paused = this.holdPointer(time);
    if (paused && (hand.pinch <= tuning.pinchOn || (!hand.pointer && !hand.spread))) return paused;
    this.pausedPointer = null;
    if (hand.pinch >= tuning.pinchOff) {
      this.pinchStarted = null;
      this.pinchTarget = null;
      this.pinchReleasedAt ??= time;
      if (time-this.pinchReleasedAt >= tuning.pinchReleaseMs) this.pinchArmed = true;
    } else {
      this.pinchReleasedAt = null;
    }
    if (hand.pinch <= tuning.pinchOn || this.pinchStarted !== null) {
      const { x,y } = pointerPosition(hand.midpoint);
      this.cursor = { x:this.pointerX.next(x,time), y:this.pointerY.next(y,time) };
      if (this.pinchStarted === null) {
        this.pinchStarted = time;
        const target = this.target;
        if (target && time-target.time <= tuning.targetMemoryMs &&
            distance(target.cursor,pointerPosition(hand.midpoint),1) <= tuning.pinchTargetReach) {
          this.pinchTarget = target;
        }
      }
      this.turnReady = false;
      const hold = hand.pinch <= tuning.pinchFirm ? tuning.pinchFirmHoldMs : tuning.pinchHoldMs;
      const tap = this.pinchArmed && time-this.pinchStarted >= hold;
      if (tap) this.pinchArmed = false;
      return { mode: 'pinch', cursor: this.cursor, tap, chosen: this.pinchTarget?.index ?? null };
    }

    if (hand.spread) {
      const offset = hand.palm.x - .5;
      const displacement = Math.abs(offset);
      if (displacement <= tuning.turnDeadZone) this.turnReady = true;
      const strength = clamp((displacement - tuning.turnDeadZone) /
        (tuning.turnFullSpeedOffset - tuning.turnDeadZone), 0, 1);
      const direction = this.turnReady && strength > 0 ? Math.sign(offset) : 0;
      this.resetPointer();
      this.target = null;
      const eased = strength * strength * (3 - 2 * strength);
      const speed = (strength+eased)*.5*tuning.turnMaxRadiansPerSecond;
      return { mode: 'rotate', palm: hand.palm, turnReady: this.turnReady, direction, turnRate: direction*speed };
    }

    this.turnReady = false;
    if (hand.pointer) {
      const { x,y } = pointerPosition(hand.midpoint);
      this.cursor = { x:this.pointerX.next(x,time), y:this.pointerY.next(y,time) };
      return { mode: 'point', cursor: this.cursor };
    }

    this.resetPointer();
    return { mode: 'idle' };
  }
}

async function unpackEmbedded(id) {
  const encoded = document.getElementById(id).textContent;
  const bytes = Uint8Array.fromBase64 ? Uint8Array.fromBase64(encoded) : Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function buildLandmarker() {
  const embedded = Boolean(document.getElementById('gift-vision'));
  const objectUrls = [];
  const urlFor = (bytes,type) => {
    const url = URL.createObjectURL(new Blob([bytes],{type}));
    objectUrls.push(url);
    return url;
  };
  try {
    const entry = embedded
      ? urlFor(await unpackEmbedded('gift-vision'),'text/javascript')
      : '/node_modules/@mediapipe/tasks-vision/vision_bundle.mjs';
    const { FilesetResolver, HandLandmarker } = await import(entry);
    let fileset;
    let model;
    if (embedded) {
      const suffix = await FilesetResolver.isSimdSupported() ? '' : '-nosimd';
      const [loader,binary,asset] = await Promise.all([
        unpackEmbedded('gift-wasm-loader'+suffix),
        unpackEmbedded('gift-wasm-binary'+suffix),
        unpackEmbedded('gift-model'),
      ]);
      fileset = {
        wasmLoaderPath:urlFor(loader,'text/javascript'),
        wasmBinaryPath:urlFor(binary,'application/wasm'),
      };
      model = { modelAssetBuffer:asset };
    } else {
      fileset = await FilesetResolver.forVisionTasks('/node_modules/@mediapipe/tasks-vision/wasm');
      model = { modelAssetPath:'/assets/hand_landmarker.task' };
    }
    return await HandLandmarker.createFromOptions(fileset,{
      baseOptions:{...model,delegate:'CPU'},
      runningMode:'VIDEO',
      numHands:2,
      minHandDetectionConfidence:.53,
      minHandPresenceConfidence:.50,
      minTrackingConfidence:.48,
    });
  } finally {
    objectUrls.forEach(url=>URL.revokeObjectURL(url));
  }
}

export async function createHandTracker() {
  const landmarker = await buildLandmarker();

  return {
    watch(video, receive, onError) {
      let frameId;
      let lastFrameTime = -1;
      let lastDetection = -Infinity;
      function tick(time) {
        if (video.readyState >= 2 && video.currentTime !== lastFrameTime &&
            time-lastDetection >= tuning.detectionIntervalMs) {
          lastFrameTime = video.currentTime;
          lastDetection = time;
          try {
            const { landmarks } = landmarker.detectForVideo(video,time);
            receive(landmarks,time,video.videoWidth/video.videoHeight);
          } catch (error) {
            onError(error);
            return;
          }
        }
        frameId = requestAnimationFrame(tick);
      }
      frameId = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(frameId);
    },
  };
}
