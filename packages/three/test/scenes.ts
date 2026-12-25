import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compileMechanism } from '../../core/src/index';
import { parseMechanism } from '../../core/src/yaml';
import { buildSvgScene, mechanismReservation, type SvgScene } from '../../svg/src/index';

const folder = fileURLToPath(new URL('../../../examples', import.meta.url));

/** Every step of every published example. */
export const scenes: { name: string; scene: SvgScene }[] = readdirSync(folder).filter(file => file.endsWith('.yaml')).flatMap(file => {
  const mechanism = compileMechanism(parseMechanism(readFileSync(`${folder}/${file}`, 'utf8'))); const reservation = mechanismReservation(mechanism);
  return Array.from({ length: mechanism.length }, (_, step) => ({ name: `${file.replace('.yaml', '')} ${step + 1}`, scene: buildSvgScene(mechanism.at(step), { reservation }) }));
});
