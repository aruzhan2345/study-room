import { icon } from './icons.js';
import { clamp, dayKey, esc, formatClock, freshTimer, parseDay, readState, remaining, saveState, uid } from './model.js';
import { collections, MusicPlayer, RoomSound } from './sound.js';
import { apps, meter, times, views, weathers } from './views.js';

const $ = selector => document.querySelector(selector);
const desktop = $('#desktop');
const windows = $('#windows');
const dock = $('#dock');
const musicElement = $('#music');
const state = readState();
const roomSound = new RoomSound();
const narrow = matchMedia('(max-width: 660px)');
const ui = {
  timerOptions: false, radioTab: collections[state.audio.collection]?.live ? 'stations' : 'playlists', taskFilter: 'all',
  editTask: '', taskDate: '', entryType: 'notes', entry: '', entryDate: '', soundReady: false, soundError: false,
  calendarMonth: dayKey().slice(0,7) + '-01', calendarDay: dayKey(), statsRange: 7, statDay: ''
};
const desktopPositions = {
  focus: [.055,.155], radio: [.675,.12], ambience: [.64,.15], planner: [.14,.10],
  journal: [.14,.12], calendar: [.40,.115], stats: [.38,.10], room: [.54,.12]
};
const hotspots = [
  ['window', 'Change window weather', 27,9,11,32], ['lamp','Toggle the desk lamp',49.5,.3,14,8],
  ['speaker','Open the radio',51.7,51,8.1,24], ['monitor','Open the study planner',74,22,19,32],
  ['notes','Open notes',43.6,81,11,11], ['keys','Play the synth',1.6,75,32,21]
];
let activeWindow = '';
let zIndex = 1;
let toastTimeout;
let draftTimeout;
let storageWarning = false;
let mediaSeek = false;
let deleteTarget = null;

function toast(message) {
  $('#toast').textContent = message;
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => { $('#toast').textContent = ''; }, 2600);
}
function persist() {
  if (!saveState(state) && !storageWarning) {
    storageWarning = true;
    toast('Browser storage is unavailable. This session cannot be saved.');
  }
}
function panel(name) {
  return windows.querySelector(`[data-app="${name}"]`);
}
function render(name) {
  const app = panel(name);
  if (!app) return;
  const body = app.querySelector('.window-body');
  const focused = body.contains(document.activeElement) ? document.activeElement : null;
  const oldScroll = body.scrollTop;
  const selector = focused && ['data-action','data-id','data-value','data-input','name'].flatMap(key => {
    const value = focused.getAttribute(key);
    return value === null ? [] : [`[${key}="${CSS.escape(value)}"]`];
  }).join('');
  body.innerHTML = views[name]({ state, ui, music });
  body.scrollTop = oldScroll;
  if (selector) body.querySelector(selector)?.focus({ preventScroll: true });
  if (name === 'radio') updateMediaPosition();
}

function drawDock() {
  dock.innerHTML = Object.entries(apps).map(([app,[label]]) => `<button type="button" class="dock-button" data-open="${app}" aria-pressed="false">${icon(app)}<span>${label}</span></button>`).join('');
  $('[data-action="immersive"].dock-immersive').innerHTML = icon('immersive');
}
function updateDock() {
  for (const button of dock.querySelectorAll('button')) {
    const app = panel(button.dataset.open);
    button.classList.toggle('is-open', Boolean(app && !app.hidden));
    button.classList.toggle('is-minimized', Boolean(app?.hidden));
    button.setAttribute('aria-pressed', String(Boolean(app && !app.hidden)));
  }
}
function raise(app) {
  if (!app || activeWindow === app.dataset.app) return;
  activeWindow = app.dataset.app;
  app.style.zIndex = ++zIndex;
}
function moveWindow(app, x, y) {
  const px = clamp(x, 4, Math.max(4,windows.clientWidth - app.offsetWidth - 4));
  const py = clamp(y, 3, Math.max(3,windows.clientHeight - app.offsetHeight - 3));
  app.style.left = px + 'px';
  app.style.top = py + 'px';
  return [px,py];
}
function placeWindow(app) {
  if (app.hidden) return;
  const name = app.dataset.app;
  const saved = state.positions[name];
  if (narrow.matches) {
    moveWindow(app,(windows.clientWidth-app.offsetWidth)/2,name === 'focus' ? Math.max(12,windows.clientHeight*.135) : 4);
  } else if (saved) {
    moveWindow(app,saved[0],saved[1]);
  } else {
    const [x,y] = desktopPositions[name];
    moveWindow(app,windows.clientWidth*x,windows.clientHeight*y);
  }
}
function addDrag(app) {
  const titlebar = app.querySelector('.window-titlebar');
  let pointer;
  titlebar.addEventListener('pointerdown', event => {
    if (event.target.closest('button') || event.button !== 0) return;
    raise(app);
    pointer = { id: event.pointerId, x: event.clientX - app.offsetLeft, y: event.clientY - app.offsetTop, moved: false };
    titlebar.setPointerCapture(event.pointerId);
  });
  titlebar.addEventListener('pointermove', event => {
    if (pointer?.id !== event.pointerId) return;
    const [x,y] = moveWindow(app,event.clientX-pointer.x,event.clientY-pointer.y);
    if (!narrow.matches) state.positions[app.dataset.app] = [x,y];
    pointer.moved = true;
  });
  const end = () => {
    if (pointer?.moved) persist();
    pointer = null;
  };
  titlebar.addEventListener('pointerup', end);
  titlebar.addEventListener('pointercancel', end);
  titlebar.addEventListener('lostpointercapture', end);
  app.addEventListener('pointerdown', () => raise(app));
  app.addEventListener('focusin', () => raise(app));
}
function open(name, focus = true) {
  if (!apps[name]) return;
  if (name === 'journal') flushEntry();
  let app = panel(name);
  if (narrow.matches) {
    for (const other of windows.children) {
      if (other !== app && !other.hidden) {
        if (other.dataset.app === 'journal') flushEntry();
        other.hidden = true;
      }
    }
  }
  if (!app) {
    app = document.createElement('section');
    app.className = 'app-window';
    app.dataset.app = name;
    app.setAttribute('aria-labelledby', 'title-' + name);
    app.innerHTML = `<header class="window-titlebar">
      ${icon(name,'title-icon')}<h2 id="title-${name}" tabindex="-1">${apps[name][1]}</h2>
      <div class="window-controls"><button class="window-control" type="button" data-action="minimize" aria-label="Minimize ${apps[name][1]}">${icon('minimize')}</button><button class="window-control" type="button" data-action="close" aria-label="Close ${apps[name][1]}">${icon('close')}</button></div>
    </header><div class="window-body"></div>`;
    windows.append(app);
    addDrag(app);
  }
  app.hidden = false;
  render(name);
  placeWindow(app);
  raise(app);
  updateDock();
  if (focus) app.querySelector('h2').focus({ preventScroll: true });
}
function hideApp(app, minimize) {
  if (!app) return;
  const name = app.dataset.app;
  if (name === 'journal') flushEntry();
  if (minimize) app.hidden = true;
  else app.remove();
  activeWindow = '';
  updateDock();
  dock.querySelector(`[data-open="${name}"]`)?.focus({ preventScroll: true });
}
function drawHotspots() {
  $('#hotspots').innerHTML = hotspots.map(([id,label,x,y,w,h]) => `<button type="button" class="hotspot" data-action="object-${id}" aria-label="${label}" style="left:${x}%;top:${y}%;width:${w}%;height:${h}%"><span class="hotspot-tag">${label}</span></button>`).join('');
}
function refreshRoom() {
  const { room } = state;
  desktop.dataset.time = room.time;
  desktop.dataset.weather = room.weather;
  desktop.dataset.lamp = room.lamp ? 'on' : 'off';
  desktop.dataset.frame = room.frame;
  desktop.style.setProperty('--room-light', String(room.brightness / 100));
  $('#conditions').innerHTML = icon(room.weather === 'clear' ? room.time : room.weather) + times[room.time] + ' <span aria-hidden="true">·</span> ' + weathers[room.weather];
  for (const direction of ['left','right']) {
    document.querySelector(`[data-action="frame-${direction}"]`).setAttribute('aria-pressed', String(room.frame === direction));
  }
}
function setRoom(property, value) {
  state.room[property] = value;
  persist();
  refreshRoom();
  render('room');
}
function updateClock() {
  const clock = $('#clock');
  const now = new Date();
  clock.dateTime = now.toISOString();
  clock.textContent = new Intl.DateTimeFormat(undefined, { hour:'2-digit', minute:'2-digit', hour12:false }).format(now);
}
function updateFullscreen() {
  const active = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
  const button = $('.header-fullscreen');
  button.innerHTML = icon(active ? 'unfullscreen' : 'fullscreen');
  button.setAttribute('aria-label', active ? 'Exit fullscreen' : 'Enter fullscreen');
}
async function fullscreen() {
  try {
    if (document.fullscreenElement || document.webkitFullscreenElement) {
      const exit = document.exitFullscreen || document.webkitExitFullscreen;
      await exit.call(document);
    } else {
      const enter = desktop.requestFullscreen || desktop.webkitRequestFullscreen;
      if (!enter) throw new Error('Fullscreen unavailable');
      await enter.call(desktop);
    }
  } catch {
    if (!desktop.classList.contains('is-immersive')) toggleImmerse();
    toast('Using room view in this browser.');
  }
}
function toggleImmerse() {
  const active = desktop.classList.toggle('is-immersive');
  $('.dock-immersive').setAttribute('aria-pressed', String(active));
  if (active) $('.immersive-exit').focus();
  else $('.dock-immersive').focus();
}

function updateMediaPosition() {
  const position = $('#music-position');
  if (!position) return;
  const current = Math.floor(musicElement.currentTime || 0);
  const length = Math.floor(musicElement.duration || 0);
  position.textContent = formatClock(current) + (Number.isFinite(length) && length ? ' / ' + formatClock(length) : '');
  const input = $('[data-input="music-position"]');
  const seekable = Number.isFinite(length) && length > 0;
  input.disabled = !seekable;
  if (!mediaSeek && seekable) input.value = String(Math.round(current / length * 1000));
}
const music = new MusicPlayer(musicElement, state.audio, refreshMusic);
function refreshMusic() {
  desktop.dataset.playing = String(music.status === 'playing');
  const glyph = music.requested ? 'pause' : 'play';
  const action = music.requested ? 'Pause music' : 'Play music';
  const status = { idle: music.selection.live ? 'LIVE' : 'PLAYLIST', loading: 'TUNING', reconnecting: 'RECONNECTING', playing: music.selection.live ? 'ON AIR' : 'PLAYING', paused: 'PAUSED', blocked: 'PRESS PLAY', error: 'RETRY' }[music.status];
  const mini = $('#mini-radio');
  const focusedAction = mini.contains(document.activeElement) ? document.activeElement.dataset.action : '';
  mini.innerHTML = `<button type="button" class="mini-titlebar" data-open="radio">${icon('radio')}<span>${esc(music.track.name)}</span></button>
    <div class="mini-face"><div class="mini-play">
      <button type="button" class="icon-button" data-action="music-prev" aria-label="Previous source or track">${icon('prev')}</button>
      <button type="button" class="bevel" data-action="music-toggle" aria-label="${action}">${icon(glyph)}</button>
      <button type="button" class="icon-button" data-action="music-next" aria-label="Next source or track">${icon('next')}</button>
    </div><div class="mini-meter">${meter}<small>${status}</small></div></div>`;
  if (focusedAction) mini.querySelector(`[data-action="${focusedAction}"]`)?.focus();
  render('radio');
}

function changeTimerMode(mode) {
  if (mode === state.timer.mode) return;
  if (state.timer.run && !window.confirm('Switch mode and reset the current session?')) return;
  state.timer = freshTimer(mode,state.focus[mode]*60,state.timer.cycle,state.timer.task);
  persist();
  render('focus');
}
function timerToggle() {
  const timer = state.timer;
  if (timer.deadline) {
    timer.remaining = remaining(timer);
    timer.deadline = null;
  } else {
    timer.run ||= uid();
    timer.deadline = Date.now() + timer.remaining * 1000;
    void activateSound();
  }
  persist();
  render('focus');
}
function timerReset() {
  const { mode, cycle, task } = state.timer;
  state.timer = freshTimer(mode,state.focus[mode]*60,cycle,task);
  persist();
  render('focus');
}
function nextSession(logged) {
  const timer = state.timer;
  let cycle = timer.cycle;
  if (timer.mode === 'focus' && logged) {
    if (!state.sessions.some(item => item.id === timer.run)) {
      const title = state.tasks.find(task => task.id === timer.task)?.title;
      state.sessions.push({ id: timer.run, finished: timer.deadline, seconds: timer.duration, task: timer.task, title });
    }
    cycle++;
  }
  const nextMode = timer.mode === 'focus' ? (logged && cycle % 4 === 0 ? 'long' : 'short') : 'focus';
  state.timer = freshTimer(nextMode,state.focus[nextMode]*60,cycle,timer.task);
  if (logged && state.focus.auto) {
    state.timer.run = uid();
    state.timer.deadline = Date.now() + state.timer.duration*1000;
  }
  persist();
  for (const name of ['focus','calendar','stats']) render(name);
  if (logged) {
    if (state.focus.chime) roomSound.chime();
    toast(timer.mode === 'focus' ? 'Focus session saved. Time for a break.' : 'Break finished. Ready to focus?');
  } else {
    toast('Session skipped.');
  }
}
function tickTimer() {
  const timer = state.timer;
  if (timer.deadline && !remaining(timer)) {
    nextSession(true);
    return;
  }
  const digits = $('#timer-digits');
  if (digits) {
    const clock = formatClock(remaining(timer));
    if (digits.textContent !== clock) digits.textContent = clock;
  }
}

async function activateSound() {
  ui.soundReady = await roomSound.activate();
  ui.soundError = !ui.soundReady;
  roomSound.sync(state.audio.channels);
  return ui.soundReady;
}
async function toggleAmbience(id) {
  const sound = state.audio.channels[id];
  sound.enabled = !sound.enabled;
  persist();
  if (sound.enabled) await activateSound();
  roomSound.sync(state.audio.channels);
  render('ambience');
}
async function toggleAllAmbience() {
  const enabled = !Object.values(state.audio.channels).some(channel => channel.enabled);
  for (const channel of Object.values(state.audio.channels)) channel.enabled = enabled;
  persist();
  if (enabled) await activateSound();
  roomSound.sync(state.audio.channels);
  render('ambience');
}
function saveTask(form) {
  const values = new FormData(form);
  const title = values.get('title').trim();
  if (!title) { toast('Enter a task name.'); return; }
  const updates = { title, date: values.get('date'), priority: values.get('priority') };
  const existing = state.tasks.find(task => task.id === ui.editTask);
  if (existing) Object.assign(existing, updates);
  else state.tasks.push({ id:uid(), ...updates, created:Date.now(), done:false });
  ui.editTask = '';
  ui.taskDate = '';
  if (!existing) ui.taskFilter = 'all';
  persist();
  refreshTasks();
  toast(existing ? 'Task updated.' : 'Task added.');
}
function refreshTasks() {
  for (const name of ['planner','focus','calendar','stats']) render(name);
}
function handleDelete(kind, id) {
  if (!id) return;
  if (deleteTarget !== kind + id) {
    deleteTarget = kind + id;
    toast('Select delete again, or press Escape to cancel.');
    setTimeout(() => { if (deleteTarget === kind + id) deleteTarget = null; }, 2700);
    return;
  }
  deleteTarget = null;
  if (kind === 'task') {
    state.tasks = state.tasks.filter(task => task.id !== id);
    if (ui.editTask === id) ui.editTask = '';
    if (state.timer.task === id && !state.timer.run) state.timer.task = '';
    refreshTasks();
  } else {
    clearTimeout(draftTimeout);
    state.entries = state.entries.filter(entry => entry.id !== id);
    ui.entry = '';
    ui.entryDate = '';
    refreshEntries();
  }
  persist();
  toast(kind === 'task' ? 'Task deleted.' : 'Entry deleted.');
}
function storeEntry(form, announce) {
  if (!form) return;
  const values = new FormData(form);
  const title = values.get('title').trim();
  const body = values.get('body');
  if (!title && !body.trim()) {
    if (announce) toast('Add a title or some text first.');
    return;
  }
  let entry = state.entries.find(item => item.id === ui.entry);
  const date = values.get('date') || entry?.date || dayKey();
  if (!entry) {
    entry = { id:uid(), type:ui.entryType, date, title, body, updated:Date.now() };
    state.entries.push(entry);
    ui.entry = entry.id;
    persist();
  } else if (entry.title !== title || entry.body !== body || entry.date !== date) {
    Object.assign(entry, { title, body, date, updated:Date.now() });
    persist();
  }
  if (announce) {
    refreshEntries();
    toast('Saved.');
  } else {
    render('calendar');
    render('stats');
  }
}
function flushEntry() {
  if (!draftTimeout) return;
  clearTimeout(draftTimeout);
  draftTimeout = null;
  storeEntry(panel('journal')?.querySelector('form[data-form="entry"]'),false);
}
function refreshEntries() {
  for (const name of ['journal','calendar','stats']) render(name);
}
function setCalendarDay(key) {
  ui.calendarDay = key;
  ui.calendarMonth = key.slice(0,7) + '-01';
  render('calendar');
}
function moveMonth(direction) {
  const next = parseDay(ui.calendarMonth);
  next.setMonth(next.getMonth()+direction);
  setCalendarDay(dayKey(next));
}

function roomObject(id, button, event) {
  button.classList.add('is-active');
  setTimeout(() => button.classList.remove('is-active'), 480);
  if (id === 'keys') {
    const rect = button.getBoundingClientRect();
    const notes = [60,62,64,65,67,69,71,72];
    const index = event.detail ? clamp(Math.floor((event.clientX - rect.left)/rect.width * notes.length),0,notes.length-1) : 0;
    void activateSound().then(active => { if (active) roomSound.note(notes[index]); });
  } else if (id === 'lamp') {
    setRoom('lamp',!state.room.lamp);
    toast(state.room.lamp ? 'Desk lamp on.' : 'Desk lamp off.');
  } else if (id === 'speaker') {
    open('radio');
  } else if (id === 'monitor') {
    $('.crt-light').classList.add('is-active');
    setTimeout(() => $('.crt-light').classList.remove('is-active'), 800);
    open('planner');
  } else if (id === 'notes') {
    open('journal');
  } else if (id === 'window') {
    const choices = Object.keys(weathers);
    setRoom('weather',choices[(choices.indexOf(state.room.weather)+1)%choices.length]);
    toast('Window weather · ' + weathers[state.room.weather]);
  }
}

desktop.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.dataset.open) {
    const app = panel(button.dataset.open);
    if (button.closest('.dock') && app && !app.hidden && activeWindow === button.dataset.open) hideApp(app,true);
    else open(button.dataset.open);
    return;
  }
  const { action, id, value } = button.dataset;
  if (!action) return;
  if (action.startsWith('object-')) {
    roomObject(action.slice(7),button,event);
    return;
  }
  switch (action) {
    case 'minimize': case 'close': hideApp(button.closest('.app-window'),action === 'minimize'); break;
    case 'timer-mode': changeTimerMode(value); break;
    case 'timer-toggle': timerToggle(); break;
    case 'timer-reset': timerReset(); break;
    case 'timer-skip': nextSession(false); break;
    case 'music-toggle': music.toggle(); break;
    case 'music-prev': case 'music-next':
      ui.radioTab = music.selection.live ? 'stations' : 'playlists';
      music.step(action === 'music-next' ? 1 : -1);
      persist();
      break;
    case 'music-mute':
      state.audio.muted = !state.audio.muted;
      music.applyVolume();
      persist();
      render('radio');
      break;
    case 'radio-tab': ui.radioTab = value; render('radio'); break;
    case 'source': music.select(id,0,true); persist(); break;
    case 'track': music.select(state.audio.collection,Number(value),true); persist(); break;
    case 'ambience-toggle': void toggleAmbience(id); break;
    case 'ambience-all': void toggleAllAmbience(); break;
    case 'ambience-resume': void activateSound().then(() => render('ambience')); break;
    case 'task-filter': ui.taskFilter = value; render('planner'); break;
    case 'task-edit': ui.editTask = id; render('planner'); panel('planner').querySelector('[name="title"]').focus(); break;
    case 'task-cancel': ui.editTask = ''; render('planner'); break;
    case 'task-delete': handleDelete('task',id); break;
    case 'entry-type':
      flushEntry();
      ui.entryType = value;
      ui.entry = '';
      ui.entryDate = '';
      render('journal');
      break;
    case 'entry-new':
      flushEntry();
      ui.entry = '';
      ui.entryDate = '';
      render('journal');
      panel('journal').querySelector('[name="title"]').focus();
      break;
    case 'entry-open': flushEntry(); ui.entry = id; render('journal'); break;
    case 'entry-delete': flushEntry(); handleDelete('entry',ui.entry); break;
    case 'calendar-prev': moveMonth(-1); break;
    case 'calendar-next': moveMonth(1); break;
    case 'calendar-today': setCalendarDay(dayKey()); break;
    case 'calendar-day': setCalendarDay(value); break;
    case 'task-from-calendar':
      ui.editTask = '';
      ui.taskDate = ui.calendarDay;
      open('planner');
      panel('planner').querySelector('[name="title"]').focus();
      break;
    case 'journal-from-calendar':
    case 'entry-from-calendar':
      flushEntry();
      ui.entryType = 'journal';
      ui.entry = id || '';
      ui.entryDate = ui.calendarDay;
      open('journal');
      panel('journal').querySelector('[name="title"]').focus();
      break;
    case 'stats-range': ui.statsRange = Number(value); render('stats'); break;
    case 'stats-day': ui.statDay = value; render('stats'); break;
    case 'room-time': setRoom('time',value); break;
    case 'room-weather': setRoom('weather',value); break;
    case 'lamp': setRoom('lamp',!state.room.lamp); break;
    case 'frame-left': case 'frame-right': setRoom('frame',action.slice(6)); break;
    case 'fullscreen': void fullscreen(); break;
    case 'immersive': toggleImmerse(); break;
  }
});

desktop.addEventListener('input', event => {
  const input = event.target;
  const id = input.dataset.id;
  const value = Number(input.value);
  if (input.closest('form[data-form="entry"]')) {
    clearTimeout(draftTimeout);
    draftTimeout = setTimeout(flushEntry,550);
    return;
  }
  switch (input.dataset.input) {
    case 'music-volume':
      state.audio.volume = value;
      music.applyVolume();
      $('#music-volume-value').textContent = value + '%';
      break;
    case 'music-position':
      mediaSeek = true;
      music.seek(value/1000);
      return;
    case 'ambience':
      state.audio.channels[id].level = value;
      $('#level-' + id).textContent = value + '%';
      if (state.audio.channels[id].enabled && !ui.soundReady) void activateSound();
      roomSound.sync(state.audio.channels);
      break;
    case 'brightness':
      state.room.brightness = value;
      $('#room-brightness').textContent = value + '%';
      refreshRoom();
      break;
    default: return;
  }
  persist();
});

desktop.addEventListener('change', event => {
  const input = event.target;
  if (input.dataset.input === 'task-toggle') {
    const task = state.tasks.find(item => item.id === input.dataset.id);
    if (!task) return;
    task.done = input.checked;
    persist();
    refreshTasks();
  } else if (input.dataset.input === 'music-position') {
    mediaSeek = false;
    updateMediaPosition();
  } else if (input.name === 'timerTask' && !state.timer.run) {
    state.timer.task = input.value;
    persist();
  }
});
desktop.addEventListener('toggle', event => {
  if (event.target.id === 'timer-extra') ui.timerOptions = event.target.open;
},true);
desktop.addEventListener('submit', event => {
  const form = event.target;
  if (!form.dataset.form) return;
  event.preventDefault();
  if (form.dataset.form === 'task') {
    saveTask(form);
  } else if (form.dataset.form === 'entry') {
    clearTimeout(draftTimeout);
    draftTimeout = null;
    storeEntry(form,true);
  } else if (form.dataset.form === 'goal') {
    state.focus.goal = Number(new FormData(form).get('goal'));
    persist();
    render('stats');
    toast('Daily goal saved.');
  } else if (form.dataset.form === 'focus-settings') {
    const fields = new FormData(form);
    for (const name of ['focus','short','long']) state.focus[name] = Number(fields.get(name));
    state.focus.auto = fields.has('auto');
    state.focus.chime = fields.has('chime');
    if (!state.timer.run) {
      const { mode, cycle } = state.timer;
      state.timer = freshTimer(mode,state.focus[mode]*60,cycle,fields.get('timerTask') || '');
    }
    persist();
    render('focus');
    toast('Session settings saved.');
  }
});

document.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    if (deleteTarget) { deleteTarget = null; $('#toast').textContent = ''; }
    else if (desktop.classList.contains('is-immersive')) toggleImmerse();
    else if (activeWindow) hideApp(panel(activeWindow),true);
  }
});
document.addEventListener('fullscreenchange', updateFullscreen);
document.addEventListener('webkitfullscreenchange', updateFullscreen);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) flushEntry();
  else { tickTimer(); updateClock(); }
});
window.addEventListener('pagehide', flushEntry);
window.addEventListener('resize', () => {
  for (const app of windows.children) placeWindow(app);
});
for (const event of ['timeupdate','loadedmetadata','durationchange','seeked']) musicElement.addEventListener(event,updateMediaPosition);
musicElement.addEventListener('ended', persist);

drawDock();
drawHotspots();
refreshRoom();
refreshMusic();
updateClock();
updateFullscreen();
tickTimer();
open('focus',false);
setInterval(tickTimer,200);
setInterval(updateClock,10000);
