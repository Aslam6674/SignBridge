import type { InferenceSession } from 'onnxruntime-web';
import { FRAME_SIZE, T, normalize } from '@/lib/features';

export type Classifier = {
  session: InferenceSession;
  labels: string[];
  ort: typeof import('onnxruntime-web');
};

export async function loadClassifier(
  base = '/models/isl_v2'
): Promise<Classifier> {
  const ort = await import('onnxruntime-web');
  ort.env.wasm.wasmPaths = '/ort/';
  ort.env.wasm.numThreads = 1; // avoids needing cross-origin isolation headers
  const [session, labels] = await Promise.all([
    ort.InferenceSession.create(`${base}/model.onnx`, {
      executionProviders: ['wasm'],
    }),
    fetch(`${base}/labels.json`).then((r) => r.json() as Promise<string[]>),
  ]);
  return { session, labels, ort };
}

export async function classify(c: Classifier, frames: number[][]) {
  const x = normalize(frames);
  if (!x) return null;
  const input = new c.ort.Tensor('float32', x, [1, T, FRAME_SIZE]);
  const out = await c.session.run({ input });
  const logits = Array.from(out.logits.data as Float32Array);
  const max = Math.max(...logits);
  const exps = logits.map((v) => Math.exp(v - max));
  const sum = exps.reduce((a, b) => a + b, 0);
  return { logits, probs: exps.map((v) => v / sum) };
}