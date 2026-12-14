import { frameCode } from './frame-code';

const normalize = (value: string) => value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

function filters(tools: HTMLElement) {
  const search = tools.querySelector('input')!;
  const buttons = Array.from(tools.querySelectorAll<HTMLButtonElement>('[data-filter]'));
  const cards = Array.from(document.querySelectorAll<HTMLElement>('[data-search]'), card => ({
    card, text: normalize(card.dataset.search!),
  }));
  const status = document.getElementById('matches')!;
  const empty = document.querySelector<HTMLElement>('.gallery-empty')!;
  const url = new URL(location.href);
  search.value = url.searchParams.get('q') ?? '';
  let category = buttons.find(item => item.dataset.filter === url.searchParams.get('category'))?.dataset.filter ?? '';

  function update() {
    const terms = normalize(search.value).split(' ');
    let count = 0;
    for (const { card, text } of cards) {
      card.hidden = Boolean(category && card.dataset.category !== category) || !terms.every(term => text.includes(term));
      if (!card.hidden) count++;
    }
    for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.filter === category));
    status.textContent = count === 0 ? 'No matching mechanisms' : count + (count === 1 ? ' mechanism' : ' mechanisms');
    empty.hidden = count !== 0;
    const url = new URL(location.href);
    for (const [key, value] of Object.entries({ q: search.value.trim(), category })) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    if (url.href !== location.href) history.replaceState(null, '', url);
  }

  search.addEventListener('input', update);
  for (const button of buttons) button.onclick = () => { category = button.dataset.filter!; update(); };
  empty.querySelector('button')!.onclick = () => { category = search.value = ''; update(); search.focus(); };
  tools.hidden = false;
  update();
}

const tools = document.querySelector<HTMLElement>('.gallery-tools');
if (tools) filters(tools);

// Keep browsing and downloading functional even when this enhancement is unavailable.
const dialog = document.querySelector<HTMLDialogElement>('.gallery-dialog')!;
const title = dialog.querySelector('h2')!;
const preview = dialog.querySelector<HTMLElement>('[data-preview]')!;
const copy = dialog.querySelector<HTMLElement>('[data-copy]')!;
const field = copy.querySelector('textarea')!;
const status = copy.querySelector<HTMLElement>('[role=status]')!;
dialog.onclose = () => preview.replaceChildren();

for (const link of document.querySelectorAll<HTMLAnchorElement>('[data-play]')) {
  link.onclick = event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const player = document.createElement('iframe');
    player.title = link.getAttribute('aria-label')!;
    player.src = '/embed/?autoplay=1#/' + link.dataset.play;
    title.textContent = 'Play mechanism';
    preview.replaceChildren(player);
    copy.hidden = true;
    dialog.showModal();
  };
}

for (const button of document.querySelectorAll<HTMLButtonElement>('[data-action]')) {
  button.hidden = false;
  button.onclick = () => {
    const { path, name, embed } = button.closest<HTMLElement>('.gallery-actions')!.dataset;
    const code = button.dataset.action === 'embed';
    title.textContent = code ? 'Embed mechanism' : 'Share mechanism';
    field.rows = code ? 5 : 2;
    field.value = code ? frameCode(new URL(embed!, location.href).href, name!) : new URL(path!, location.href).href;
    copy.querySelector('button')!.textContent = code ? 'Copy code' : 'Copy link';
    status.textContent = '';
    copy.hidden = false;
    dialog.showModal();
  };
}

field.onfocus = () => field.select();
copy.querySelector('button')!.onclick = async () => {
  try {
    await navigator.clipboard.writeText(field.value);
    status.textContent = 'Copied.';
  } catch {
    field.focus();
    field.select();
    status.textContent = 'Copy the selected text manually.';
  }
};
