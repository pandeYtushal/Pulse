// A silent, local demonstration. No browser permissions or system APIs are used.
(() => {
  const root = document.querySelector('.preview');
  if (!root) return;
  const get = selector => root.querySelector(selector);
  const notch = get('.pv-notch');
  const song = get('.pv-song');
  const player = get('.pv-player');
  const activity = get('.pv-event');
  const status = get('[role="status"]');
  const action = get('.pv-action');
  const tabs = get('.pv-tabs');
  const modes = get('.pv-modes');
  const description = get('.pv-description');
  const samples = {
    download: ['Portfolio.zip', '78% · 12 MB/s', 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5'],
    message: ['Gmail', 'Notification', 'M3 5h18v14H3zM3 6l9 7 9-7'],
    battery: ['Plugged in', '82%', 'M2 6h18v12H2zM23 10v4M5 9h10v6H5z'],
    devices: ['Headphones', 'Connected', 'M3 16v-4a9 9 0 0 1 18 0v4M3 13h4v7H3zM17 13h4v7h-4z'],
    privacy: ['Camera', 'In use', 'M2 6h13v12H2zM15 10l7-4v12l-7-4'],
    clipboard: ['Copied', 'Preview hidden', 'M8 5H4v16h16V5h-4M8 3h8v5H8z'],
  };
  const tracks = [['Night Drive', 'North Avenue'], ['Daybreak', 'West Pier'], ['Coastline', 'June Lake']];
  let mode = 'music';
  let expanded = false;
  let drag = null;
  let track = 0;
  let skipClick = false;

  function render() {
    const music = mode === 'music';
    for (const button of modes.children) button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
    const copy = modes.querySelector('[aria-pressed="true"]').dataset.description;
    if (description.textContent !== copy) description.textContent = copy;
    song.hidden = !music;
    player.hidden = !expanded;
    activity.hidden = music;
    notch.classList.remove('line', 'dragging', 'armed');
    notch.classList.toggle('open', expanded);
    notch.style.height = '';
    song.setAttribute('aria-expanded', String(expanded));
    song.setAttribute('aria-label', expanded ? 'Close preview player' : 'Open preview player');
    action.textContent = music ? (expanded ? 'Close player' : 'Open player') : 'Back to music';
    status.textContent = expanded ? 'Drag the title up or press Esc to close.' : 'Try switching tabs under the notch.';
    if (!music) {
      const [title, detail, path] = samples[mode];
      activity.dataset.kind = mode;
      activity.querySelector('strong').textContent = title;
      activity.querySelector('span').textContent = detail;
      activity.querySelector('path').setAttribute('d', path);
      status.textContent = title + ' · ' + detail;
    }
  }

  modes.onclick = event => {
    const button = event.target.closest('button[data-mode]');
    if (!button) return;
    drag = null;
    mode = button.dataset.mode;
    expanded = false;
    render();
  };
  action.onclick = () => {
    drag = null;
    expanded = mode === 'music' && !expanded;
    mode = 'music';
    render();
  };
  tabs.onclick = event => {
    const tab = event.target.closest('button');
    if (!tab) return;
    for (const button of tabs.children) button.setAttribute('aria-pressed', String(button === tab));
    get('.pv-address span').textContent = tab.textContent.toLowerCase() + '.example';
    get('.pv-wall span').textContent = tab.textContent;
    status.textContent = tab.textContent + ' tab selected.';
  };

  get('.pv-screen').onpointermove = event => {
    if (mode !== 'music' || expanded || drag || event.pointerType === 'touch') return;
    notch.classList.toggle('line', event.clientY <= tabs.getBoundingClientRect().bottom + 4);
  };
  get('.pv-screen').onpointerleave = () => {
    if (!drag) notch.classList.remove('line');
  };
  song.onpointerdown = event => {
    if (event.button !== 0 || !event.isPrimary) return;
    skipClick = false;
    drag = { id: event.pointerId, y: event.clientY, moved: false };
    song.setPointerCapture(event.pointerId);
  };
  const distance = event => (event.clientY - drag.y) * (expanded ? -1 : 1);
  song.onpointermove = event => {
    if (event.pointerId !== drag?.id) return;
    const dy = distance(event);
    if (!drag.moved && Math.abs(dy) < 4) return;
    drag.moved = true;
    const fraction = Math.max(0, Math.min(1, dy / (expanded ? 26 : 52)));
    notch.classList.remove('line');
    notch.classList.add('dragging', 'open');
    notch.classList.toggle('armed', fraction === 1);
    notch.style.height = (3 + 187 * (expanded ? 1 - fraction : fraction)) + 'px';
    player.hidden = false;
  };
  song.onpointerup = event => {
    if (event.pointerId !== drag?.id) return;
    skipClick = drag.moved;
    if (drag.moved && distance(event) >= (expanded ? 26 : 52)) expanded = !expanded;
    drag = null;
    if (skipClick) render();
  };
  song.onlostpointercapture = song.onpointercancel = () => {
    if (drag) { drag = null; render(); }
  };
  song.onclick = event => {
    if (skipClick && event.detail) { skipClick = false; return; }
    expanded = !expanded;
    render();
  };
  root.onkeydown = event => {
    if (event.key === 'Escape' && (expanded || drag)) {
      expanded = false;
      drag = null;
      render();
      song.focus();
    }
  };

  const [prev, play, next] = get('.pv-controls').children;
  const slider = get('.pv-player input');
  function seek(value) {
    slider.value = value;
    get('.pv-times span').textContent = Math.floor(value / 60) + ':' + String(value % 60).padStart(2, '0');
  }
  slider.oninput = () => seek(slider.valueAsNumber);
  play.onclick = () => {
    const paused = notch.classList.toggle('paused');
    play.textContent = paused ? '▶' : 'Ⅱ';
    play.setAttribute('aria-label', paused ? 'Play preview' : 'Pause preview');
  };
  function changeTrack(step) {
    track = (track + step + tracks.length) % tracks.length;
    get('.pv-song strong').textContent = tracks[track][0];
    get('.pv-artist').textContent = tracks[track][1];
    seek(0);
  }
  prev.onclick = () => changeTrack(-1);
  next.onclick = () => changeTrack(1);
  setInterval(() => {
    if (!expanded || document.hidden || notch.classList.contains('paused') || slider.matches(':active')) return;
    if (slider.valueAsNumber >= 210) changeTrack(1);
    else seek(slider.valueAsNumber + 1);
  }, 1000);
  render();
})();
