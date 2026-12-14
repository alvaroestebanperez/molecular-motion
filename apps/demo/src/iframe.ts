import { parseMechanism } from '@molecular-motion/core/yaml';
import { openShare, type ShareExample } from './share';

export interface FrameOptions {
  theme: 'auto' | 'light' | 'dark';
  autoplay: boolean;
  controls: boolean;
}

export function frameOptions(query: string): FrameOptions {
  const params = new URLSearchParams(query);
  const theme = params.get('theme');
  return {
    theme: theme === 'light' || theme === 'dark' ? theme : 'auto',
    autoplay: params.get('autoplay') === '1',
    controls: params.get('controls') !== '0',
  };
}

// Reuse the exact shared payload, including the selected step. Only display options go in the query.
export function frameUrl(shareLink: string, options: FrameOptions) {
  const link = new URL(shareLink);
  const frame = new URL('/embed/', link);
  if (options.theme !== 'auto') frame.searchParams.set('theme', options.theme);
  if (options.autoplay) frame.searchParams.set('autoplay', '1');
  if (!options.controls) frame.searchParams.set('controls', '0');
  frame.hash = link.hash.replace(/^#\/playground\/(example\/)?/, '#/');
  return frame.href;
}

export function frameCode(url: string, name: string) {
  // The title can come from arbitrary YAML. Serialize it as data, never as HTML.
  const iframe = document.createElement('iframe');
  iframe.title = name;
  iframe.src = url;
  iframe.width = '100%';
  iframe.height = '500';
  iframe.setAttribute('loading', 'lazy');
  iframe.style.border = '0';
  iframe.style.borderRadius = '14px';
  return iframe.outerHTML;
}

export async function openFrame(hash: string, examples: readonly ShareExample[]) {
  const path = hash.replace(/^#\//, '');
  if (path.startsWith('share/')) {
    const { source, stepIndex } = await openShare(path, examples);
    return { definition: parseMechanism(source), stepIndex, edit: '/app/#/playground/' + path };
  }
  // The short form /embed/#/gene-expression starts at the first step.
  const [id, step, ...extra] = path.split('/');
  const example = examples.find(item => item.id === id);
  const stepIndex = step === undefined ? 0 : example?.definition.steps.findIndex(item => item.id === step);
  if (!example || extra.length || stepIndex === undefined || stepIndex < 0) throw new Error('This example or step is unavailable.');
  const { definition } = example;
  const edit = '/app/#/playground/example/' + id + '/' + definition.steps[stepIndex]!.id;
  return { definition, stepIndex, edit };
}
