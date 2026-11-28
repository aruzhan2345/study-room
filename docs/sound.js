const tracks = (...names) => names.map(name => ({ name, url: './assets/music/' + name.toLowerCase().replaceAll(' ', '-') + '.mp3' }));
const raxxla = (name, detail, id) => ({
  name, detail, live: true, tracks: [{ name, url: 'https://live.radioraxxla.com/listen/' + id + '/radio.mp3' }]
});

export const collections = {
  raxxlaLofi: raxxla('Raxxla Lo-fi','Slow lo-fi beats','rr_lofi'),
  raxxlaJazz: raxxla('Raxxla Night Jazz','Late-night jazz','rr_night_jazz'),
  raxxlaAmbient: raxxla('Raxxla Long Range','Quiet space ambient','rr_deep_space'),
  desk: { name: 'Desk Beats', detail: 'Warm keys & soft drums', tracks: tracks('Paper Lanterns', 'Pencil Marks', 'Soft Focus') },
  night: { name: 'Night Transit', detail: 'Late-night jazzhop', tracks: tracks('Blue Hour', 'Last Train', 'Window Reflections') },
  still: { name: 'Still Air', detail: 'Ambient keys & gentle textures', tracks: tracks('After the Rain', 'Slow Clouds', 'First Light') },
};
export const sounds = { rain: 'Rain', thunder: 'Thunder', vinyl: 'Vinyl', fan: 'Desk fan' };

export class MusicPlayer {
  constructor(element, options, onChange) {
    this.element = element;
    this.options = options;
    this.onChange = onChange;
    this.status = 'idle';
    this.revision = 0;
    this.applyVolume();
    element.addEventListener('playing', () => {
      if (!this.requested) return;
      clearTimeout(this.connectionTimeout);
      this.canReconnect = true;
      this.update('playing');
    });
    element.addEventListener('waiting', () => {
      if (!this.requested || this.status !== 'playing') return;
      this.watchConnection(this.revision);
      this.update('loading');
    });
    element.addEventListener('pause', () => {
      if (this.status === 'playing' && !element.ended) {
        this.requested = false;
        this.update('paused');
      }
    });
    element.addEventListener('error', () => { if (this.requested && element.error) this.fail(); });
    element.addEventListener('ended', () => {
      if (!this.selection.live) this.step(1, true);
      else if (this.requested) this.fail();
    });
  }
  get selection() { return collections[this.options.collection] || collections.raxxlaLofi; }
  get track() { return this.selection.tracks[this.options.track] || this.selection.tracks[0]; }
  update(status) {
    if (this.status === status) return;
    this.status = status;
    this.onChange();
  }
  watchConnection(revision) {
    clearTimeout(this.connectionTimeout);
    this.connectionTimeout = setTimeout(() => {
      if (this.requested && revision === this.revision) this.fail();
    }, 15000);
  }
  fail(blocked = false) {
    if (this.selection.live && this.canReconnect && !blocked) {
      this.canReconnect = false;
      this.clearSource();
      void this.connect('reconnecting');
      return;
    }
    this.requested = false;
    this.clearSource();
    this.update(blocked ? 'blocked' : 'error');
  }
  applyVolume() {
    this.element.volume = this.options.volume / 100;
    this.element.muted = this.options.muted || this.options.volume === 0;
  }
  select(collection, track = 0, autoplay = this.requested) {
    if (this.options.collection === collection && this.options.track === track) {
      if (autoplay && !this.requested) void this.play();
      return;
    }
    this.options.collection = collection;
    this.options.track = track;
    this.reset();
    if (autoplay) void this.play();
    else this.onChange();
  }
  step(delta, autoplay = this.requested) {
    if (this.selection.live) {
      const stations = Object.keys(collections).filter(key => collections[key].live);
      const i = stations.indexOf(this.options.collection);
      this.select(stations[(i + delta + stations.length) % stations.length], 0, autoplay);
      return;
    }
    const count = this.selection.tracks.length;
    this.select(this.options.collection, (this.options.track + delta + count) % count, autoplay);
  }
  reset() {
    this.requested = false;
    this.status = 'idle';
    this.clearSource();
  }
  clearSource() {
    this.revision++;
    clearTimeout(this.connectionTimeout);
    this.url = null;
    this.element.pause();
    this.element.removeAttribute('src');
    this.element.load();
  }
  toggle() {
    if (this.requested) {
      this.requested = false;
      this.revision++;
      clearTimeout(this.connectionTimeout);
      if (this.status !== 'playing') this.clearSource();
      this.update('paused');
      this.element.pause();
    } else {
      void this.play();
    }
  }
  play() {
    this.canReconnect = true;
    return this.connect('loading');
  }
  async connect(status) {
    const url = this.track.url;
    const revision = ++this.revision;
    const player = this.element;
    this.requested = true;
    this.update(status);
    this.watchConnection(revision);
    try {
      if (url !== this.url) {
        this.url = url;
        player.src = url;
      }
      await player.play();
      if (!this.requested || revision !== this.revision) return;
      clearTimeout(this.connectionTimeout);
      this.update('playing');
    } catch (error) {
      if (this.requested && revision === this.revision && error.name !== 'AbortError') {
        this.fail(error.name === 'NotAllowedError');
      }
    }
  }
  seek(fraction) {
    if (!this.selection.live && Number.isFinite(this.element.duration)) {
      this.element.currentTime = fraction * this.element.duration;
    }
  }
}

function noiseValue(name, sample, random, filters) {
  const white = random() * 2 - 1;
  filters.low = .988 * filters.low + .012 * white;
  filters.mid = .86 * filters.mid + .14 * white;
  if (name === 'rain') {
    if (random() > .9986) filters.click = white * .38;
    filters.click *= .936;
    return filters.mid * .72 + white * .105 + filters.click;
  }
  if (name === 'thunder') {
    const phase = (sample + .37) % 10.5;
    const swell = Math.min(1, phase * 5) * Math.exp(-phase * .54);
    return (filters.low * 3.8 + Math.sin(sample * 2 * Math.PI * 34) * .08) * swell;
  }
  if (name === 'vinyl') {
    if (random() > .99915) filters.click = white * .42;
    filters.click *= .64;
    return white * .035 + filters.mid * .055 + filters.click;
  }
  return filters.mid * .17 + filters.low * .22 + Math.sin(sample * 2 * Math.PI * 59) * .025;
}

export class RoomSound {
  constructor() {
    this.channels = new Map();
  }
  async activate() {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return false;
    try {
      this.context ||= new Context();
      if (this.context.state !== 'running') await this.context.resume();
      return this.context.state === 'running';
    } catch {
      return false;
    }
  }
  sync(settings) {
    if (!this.context || this.context.state !== 'running') return;
    for (const [id, options] of Object.entries(settings)) {
      let channel = this.channels.get(id);
      if (!channel && options.enabled) {
        const context = this.context;
        const rate = context.sampleRate;
        const samples = Math.round(rate * (id === 'thunder' ? 21 : 5));
        const buffer = context.createBuffer(1, samples, rate);
        const data = buffer.getChannelData(0);
        const filters = { low: 0, mid: 0, click: 0 };
        for (let i = 0; i < samples; i++) {
          const fade = Math.min(1, i / (rate * .02), (samples - 1 - i) / (rate * .02));
          data[i] = noiseValue(id, i / rate, Math.random, filters) * fade;
        }
        const gain = context.createGain();
        gain.gain.value = 0;
        gain.connect(context.destination);
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        source.connect(gain);
        source.start();
        channel = { gain, source };
        this.channels.set(id, channel);
      }
      if (channel) {
        const level = options.enabled ? (options.level / 100) * .7 : 0;
        channel.gain.gain.setTargetAtTime(level, this.context.currentTime, .08);
      }
    }
  }
  note(midi, at = 0, length = .8, volume = .18) {
    if (!this.context || this.context.state !== 'running') return;
    const context = this.context;
    const start = context.currentTime + at;
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(.0001, start);
    envelope.gain.exponentialRampToValueAtTime(volume, start + .018);
    envelope.gain.exponentialRampToValueAtTime(.0001, start + length);
    envelope.connect(context.destination);
    for (const [ratio, strength] of [[1, .74], [2, .16], [3, .07]]) {
      const oscillator = context.createOscillator();
      const partial = context.createGain();
      oscillator.frequency.value = 440 * (2 ** ((midi - 69) / 12)) * ratio;
      partial.gain.value = strength;
      oscillator.connect(partial).connect(envelope);
      oscillator.start(start);
      oscillator.stop(start + length + .02);
      oscillator.onended = () => { oscillator.disconnect(); partial.disconnect(); if (ratio === 3) envelope.disconnect(); };
    }
  }
  chime() {
    [72, 76, 79].forEach((note, i) => this.note(note, .13 * i, .85, .15));
  }
}
