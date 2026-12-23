import {
  FilesetResolver,
  HandLandmarker,
  PoseLandmarker,
  type HandLandmarkerResult,
  type PoseLandmarkerResult,
} from '@mediapipe/tasks-vision';

// One frame = left hand (21x3) + right hand (21x3) + upper body pose (25x3)
export const POSE_POINTS = 25;
export const FRAME_SIZE = 63 + 63 + POSE_POINTS * 3; // 201 numbers

export type Trackers = { hands: HandLandmarker; pose: PoseLandmarker };
export type Detection = { hands: HandLandmarkerResult; pose: PoseLandmarkerResult };

type Delegate = 'GPU' | 'CPU';

async function create(
  vision: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>,
  delegate: Delegate
): Promise<Trackers> {
  const hands = await HandLandmarker.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath: '/mediapipe/models/hand_landmarker.task',
      delegate,
    },
    runningMode: 'VIDEO',
    numHands: 2,
  });
  const pose = await PoseLandmarker.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath: '/mediapipe/models/pose_landmarker_lite.task',
      delegate,
    },
    runningMode: 'VIDEO',
    numPoses: 1,
  });
  return { hands, pose };
}

export async function loadTrackers(): Promise<Trackers> {
  const vision = await FilesetResolver.forVisionTasks('/mediapipe/wasm');
  try {
    return await create(vision, 'GPU');
  } catch {
    return await create(vision, 'CPU');
  }
}

export function detect(
  trackers: Trackers,
  video: HTMLVideoElement,
  timestampMs: number
): Detection {
  return {
    hands: trackers.hands.detectForVideo(video, timestampMs),
    pose: trackers.pose.detectForVideo(video, timestampMs),
  };
}

const round = (n: number) => Math.round(n * 10000) / 10000;

/**
 * Turns a detection into one flat frame of numbers.
 * The "Left"/"Right" labels may be swapped relative to the real hands, but that
 * does not matter as long as recording and recognition use this same function.
 */
export function toFrame(d: Detection): { frame: number[]; handsSeen: number } {
  const frame: number[] = new Array(FRAME_SIZE).fill(0);
  const labels =
    (d.hands as unknown as { handedness?: { categoryName: string }[][] })
      .handedness ?? [];
  const used = [false, false];
  let handsSeen = 0;

  d.hands.landmarks.forEach((points, i) => {
    let slot = labels[i]?.[0]?.categoryName === 'Left' ? 0 : 1;
    if (used[slot]) slot = 1 - slot;
    if (used[slot]) return;
    used[slot] = true;
    handsSeen++;
    points.forEach((p, j) => {
      const o = slot * 63 + j * 3;
      frame[o] = round(p.x);
      frame[o + 1] = round(p.y);
      frame[o + 2] = round(p.z);
    });
  });

  d.pose.landmarks[0]?.slice(0, POSE_POINTS).forEach((p, j) => {
    const o = 126 + j * 3;
    frame[o] = round(p.x);
    frame[o + 1] = round(p.y);
    frame[o + 2] = round(p.z);
  });

  return { frame, handsSeen };
}

export function draw(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  d: Detection
) {
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#22c55e';
  d.hands.landmarks.forEach((points) =>
    points.forEach((p) => {
      ctx.beginPath();
      ctx.arc(p.x * w, p.y * h, 5, 0, Math.PI * 2);
      ctx.fill();
    })
  );
  ctx.fillStyle = '#facc15';
  d.pose.landmarks[0]?.slice(0, POSE_POINTS).forEach((p) => {
    ctx.beginPath();
    ctx.arc(p.x * w, p.y * h, 4, 0, Math.PI * 2);
    ctx.fill();
  });
}
export type FastState = { n: number; pose: PoseLandmarkerResult | null };

/** Like detect(), but runs the pose model only every `poseEvery` frames. */
export function detectFast(
  trackers: Trackers,
  state: FastState,
  video: HTMLVideoElement,
  timestampMs: number,
  poseEvery = 1
): Detection {
  const hands = trackers.hands.detectForVideo(video, timestampMs);
  if (!state.pose || state.n % poseEvery === 0) {
    state.pose = trackers.pose.detectForVideo(video, timestampMs);
  }
  state.n++;
  return { hands, pose: state.pose };
}