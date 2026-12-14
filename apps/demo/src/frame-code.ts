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
