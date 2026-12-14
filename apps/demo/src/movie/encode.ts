import { compileMechanism, type MechanismDefinition } from '@molecular-motion/core';
import type { ProteinActorVisuals } from '@molecular-motion/svg';
import { prepare, samples, transition, type Clip } from './frames';

export type Format = 'gif' | 'mp4' | 'webm';
export const sizes = {
  gif: { width: 800, height: 450, fps: 10 },
  mp4: { width: 1280, height: 720, fps: 24 },
  webm: { width: 1280, height: 720, fps: 24 },
};

export async function videoFormat(): Promise<'mp4' | 'webm' | null> {
  if (typeof VideoEncoder === 'undefined') return null;
  const { canEncodeVideo, QUALITY_HIGH } = await import('mediabunny');
  const { width, height, fps } = sizes.mp4;
  const options = { width, height, frameRate: fps, quality: QUALITY_HIGH };
  if (await canEncodeVideo('avc', options)) return 'mp4';
  if (await canEncodeVideo('vp9', options)) return 'webm';
  return null;
}

interface Encoder {
  add(start: number, length: number): Promise<void>;
  finish(): Promise<Blob>;
  cancel(): Promise<void>;
}

async function encoder(context: CanvasRenderingContext2D, format: Format, signal: AbortSignal): Promise<Encoder> {
  const { width, height, fps } = sizes[format];
  if (format === 'gif') {
    const { GIFEncoder, quantize, applyPalette } = await import('gifenc');
    const gif = GIFEncoder();
    return {
      async add(_, length) {
        const pixels = context.getImageData(0, 0, width, height).data;
        const palette = quantize(pixels, 256);
        gif.writeFrame(applyPalette(pixels, palette), width, height, { palette, delay: length * 1000 / fps, repeat: 0 });
      },
      async finish() {
        gif.finish();
        return new Blob([gif.bytesView()], { type: 'image/gif' });
      },
      async cancel() {},
    };
  }

  const { Output, Mp4OutputFormat, WebMOutputFormat, BufferTarget, CanvasSource, QUALITY_HIGH } = await import('mediabunny');
  const mp4 = format === 'mp4';
  const output = new Output({ format: mp4 ? new Mp4OutputFormat() : new WebMOutputFormat(), target: new BufferTarget() });
  const source = new CanvasSource(context.canvas, { codec: mp4 ? 'avc' : 'vp9', quality: QUALITY_HIGH });
  output.addVideoTrack(source, { frameRate: fps });
  try { await output.start(); } catch (error) {
    await output.cancel();
    throw error;
  }
  return {
    async add(start, length) {
      // Constant frame rate keeps durations accurate in presentation and video editors.
      for (let frame = start; frame < start + length; frame++) {
        signal.throwIfAborted();
        await source.add(frame / fps, 1 / fps);
      }
    },
    async finish() {
      await output.finalize();
      return new Blob([output.target.buffer!], { type: 'video/' + format });
    },
    async cancel() { await output.cancel(); },
  };
}

type Camera = Awaited<ReturnType<typeof prepare>>['camera'];

async function paint(context: CanvasRenderingContext2D, svg: string, camera: Camera, clip: Clip, index: number, definition: MechanismDefinition) {
  const { width, height } = context.canvas;
  const dark = clip.theme === 'dark';
  const bar = clip.captions ? Math.round(height / 9) : 0;
  // Match the SVG viewport to its viewBox. Geometry outside it must not leak into the margins.
  const scale = Math.min(width / camera.width, (height - bar) / camera.height);
  const w = Math.round(camera.width * scale);
  const h = Math.round(camera.height * scale);
  const markup = svg.replace(/<svg[^>]*>/, tag => tag
    .replace(/width="[^"]+"/, `width="${w}"`)
    .replace(/height="[^"]+"/, `height="${h}"`)
    .replace(/viewBox="[^"]+"/, `viewBox="${camera.viewBox}"`));
  const url = URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml' }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    context.fillStyle = dark ? '#0e1422' : '#f5f7fb';
    context.fillRect(0, 0, width, height);
    context.drawImage(image, Math.round((width - w) / 2), Math.round((height + bar - h) / 2), w, h);
  } finally { URL.revokeObjectURL(url); }

  if (!bar) return;
  context.fillStyle = dark ? '#141b2b' : '#ffffff';
  context.fillRect(0, 0, width, bar);
  context.textBaseline = 'middle';
  context.font = `600 ${bar * 0.32}px system-ui, sans-serif`;
  context.fillStyle = dark ? '#7f9ef0' : '#315ab7';
  const count = `${index + 1} / ${definition.steps.length}`;
  context.fillText(count, bar * 0.4, bar / 2);
  const x = bar * 0.8 + context.measureText(count).width;
  context.fillStyle = dark ? '#e7ecf6' : '#15213b';
  context.font = `600 ${bar * 0.4}px system-ui, sans-serif`;
  context.fillText(definition.steps[index]!.title, x, bar / 2, width - x - bar * 0.4);
}

export async function exportMovie(definition: MechanismDefinition, visuals: ProteinActorVisuals | undefined,
  clip: Clip, format: Format, signal: AbortSignal, progress: (fraction: number) => void) {
  const { width, height, fps } = sizes[format];
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  const context = canvas.getContext('2d', { alpha: false, willReadFrequently: format === 'gif' });
  if (!context) throw new Error('Canvas is unavailable in this browser.');
  const { drawings, camera } = await prepare(compileMechanism(definition), clip, visuals, signal);
  signal.throwIfAborted();
  const writer = await encoder(context, format, signal);
  try {
    let tween: ReturnType<typeof transition> | undefined;
    for (const { index, start, length, progress: t } of samples(drawings.length, clip.seconds, fps)) {
      signal.throwIfAborted();
      const drawing = drawings[index]!;
      if (t < 1) tween ??= transition(drawings[index - 1]!, drawing);
      else tween = undefined;
      await paint(context, tween ? tween(t) : drawing.svg, camera, clip, clip.first + index, definition);
      signal.throwIfAborted();
      await writer.add(start, length);
      progress((start + length) / (drawings.length * clip.seconds * fps));
      // Yield between samples so the dialog can update and cancellation stays responsive.
      await new Promise(resolve => setTimeout(resolve, 0));
    }
    signal.throwIfAborted();
    return await writer.finish();
  } catch (error) {
    await writer.cancel();
    throw error;
  }
}
