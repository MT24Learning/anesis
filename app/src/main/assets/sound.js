// The listening modes, and the calibration that evens out a pair of headphones.
//
// low / high: shelf frequency (Hz) and gain (dB). ear: gain (dB) of a wide dip centred on 3.2 kHz,
// where hearing is most sensitive. threshold / ratio: how firmly sudden loud passages are held back.
// lift: dB given back afterwards. cross: how much of each side is also let through to the other ear.
// All values are at full softness; the slider scales them down to nothing.
export const MODES = {
  comfort: { low: [120, 0], ear: -6, high: [9000, -4], threshold: -24, ratio: 2, lift: 3, cross: 0 },
  warm: { low: [220, 4], ear: -4, high: [6000, -8], threshold: -22, ratio: 1.8, lift: 0, cross: 0 },
  calm: { low: [150, 1.5], ear: -6, high: [7000, -7], threshold: -32, ratio: 3.5, lift: 9, cross: 0.45 },
  night: { low: [110, -6], ear: -6, high: [6500, -8], threshold: -32, ratio: 3, lift: 9, cross: 0 },
  original: { low: [120, 0], ear: 0, high: [9000, 0], threshold: 0, ratio: 1, lift: 0, cross: 0 },
};

const KNEE = 12; // dB
const ROOM = 1.2; // dB kept free in every mode, so that the loudest moments never clip
const SHARED = 600; // Hz: below this, sound from a loudspeaker reaches both ears almost equally

export function createChain(context) {
  const low = new BiquadFilterNode(context, { type: 'lowshelf' });
  const ear = new BiquadFilterNode(context, { type: 'peaking', frequency: 3200, Q: 0.8 });
  const high = new BiquadFilterNode(context, { type: 'highshelf' });
  const stereo = new GainNode(context, { channelCount: 2, channelCountMode: 'explicit' });
  const split = new ChannelSplitterNode(context, { numberOfOutputs: 2 });
  const merge = new ChannelMergerNode(context, { numberOfInputs: 2 });
  const even = new BiquadFilterNode(context, { type: 'lowshelf', frequency: 220 });
  const compressor = new DynamicsCompressorNode(context, { threshold: 0, ratio: 1, knee: KNEE, attack: 0.003, release: 0.25 });
  const level = new GainNode(context);

  low.connect(ear).connect(high).connect(stereo).connect(split);
  // Headphones keep the two sides strictly apart, which loudspeakers never do. Letting a little of
  // each side reach the other ear, softened and a moment later, moves the music out of the head.
  const crossings = [0, 1].map((side) => {
    const delay = new DelayNode(context, { delayTime: 0.0002, maxDelayTime: 0.001 });
    const dull = new BiquadFilterNode(context, { type: 'lowpass', frequency: SHARED, Q: -9 });
    const amount = new GainNode(context, { gain: 0 });
    split.connect(merge, side, side);
    split.connect(delay, side).connect(dull).connect(amount).connect(merge, 0, 1 - side);
    return amount;
  });
  merge.connect(even).connect(compressor).connect(level);

  // A short glide, so changing a setting mid-song never clicks.
  const glide = (param, value) => param.setTargetAtTime(value, context.currentTime, 0.03);

  return {
    input: low,
    output: level,

    set(modeName, softness) {
      const mode = MODES[modeName];
      const threshold = mode.threshold * softness;
      const ratio = 1 + (mode.ratio - 1) * softness;
      const cross = mode.cross * softness;
      glide(low.frequency, mode.low[0]);
      glide(low.gain, mode.low[1] * softness);
      glide(ear.gain, mode.ear * softness);
      glide(high.frequency, mode.high[0]);
      glide(high.gain, mode.high[1] * softness);
      for (const amount of crossings) glide(amount.gain, cross);
      glide(even.gain, -20 * Math.log10(1 + cross)); // what both ears now share would otherwise add up
      glide(compressor.threshold, threshold);
      glide(compressor.ratio, ratio);
      // The browser's compressor also raises the overall level (its "makeup gain"). Replace that
      // with our own lift, measured on ordinary music so that changing the mode does not make it louder.
      // Quiet recordings do rise in Calm and Night: that is what those two are for.
      const makeup = 0.6 * Math.max(0, -threshold - KNEE / 2) * (1 - 1 / ratio);
      glide(level.gain, 10 ** ((mode.lift * softness ** 2 - makeup - ROOM) / 20));
    },
  };
}

function responseOf(filters, frequencies) {
  const context = new OfflineAudioContext(1, 1, 48000);
  const total = new Float32Array(frequencies.length);
  const magnitude = new Float32Array(frequencies.length);
  const phase = new Float32Array(frequencies.length);
  for (const options of filters) {
    new BiquadFilterNode(context, options).getFrequencyResponse(frequencies, magnitude, phase);
    magnitude.forEach((value, i) => { total[i] += 20 * Math.log10(value); });
  }
  return total;
}

// The average change between 2 and 5 kHz, in dB.
export function softening(modeName, softness) {
  const mode = MODES[modeName];
  const range = Float32Array.from({ length: 30 }, (_, i) => 2000 * 2.5 ** (i / 29));
  const curve = responseOf([
    { type: 'lowshelf', frequency: mode.low[0], gain: mode.low[1] * softness },
    { type: 'peaking', frequency: 3200, Q: 0.8, gain: mode.ear * softness },
    { type: 'highshelf', frequency: mode.high[0], gain: mode.high[1] * softness },
  ], range);
  return curve.reduce((sum, db) => sum + db, 0) / curve.length;
}

// ---------- Calibration ----------

// Five sound ranges. hz: where a range is tested and corrected. loud: dB that makes its pulse
// about as easy to hear as the others.
export const BANDS = [
  { name: 'Deepest', hz: 90, loud: 8, filter: { type: 'lowshelf', frequency: 165 } },
  { name: 'Low', hz: 320, loud: 2, filter: { type: 'peaking', frequency: 320, Q: 0.9 } },
  { name: 'Middle', hz: 1000, loud: 0, filter: { type: 'peaking', frequency: 1000, Q: 0.9 } },
  { name: 'High', hz: 3200, loud: -5, filter: { type: 'peaking', frequency: 3200, Q: 0.9 } },
  { name: 'Highest', hz: 9000, loud: -1, filter: { type: 'highshelf', frequency: 5200 } },
];
const CENTRES = Float32Array.from(BANDS, (band) => band.hz);

// Neighbouring filters overlap. Find the filter gains whose sum is what was asked for in each range.
function gainsFor(wanted) {
  const gains = wanted.slice();
  for (let round = 0; round < 12; round++) {
    const got = responseOf(BANDS.map((band, i) => ({ ...band.filter, gain: gains[i] })), CENTRES);
    wanted.forEach((db, i) => { gains[i] = Math.min(3, gains[i] + db - got[i]); });
  }
  return gains;
}

// profile: one number per range, in dB. Above 0 the right side is the weaker one, below 0 the left.
// The stronger side is turned down, never the weaker one up, so nothing gets louder or distorts.
export function createCalibration(context) {
  const input = new GainNode(context, { channelCount: 2, channelCountMode: 'explicit' }); // mono songs reach both sides
  const split = new ChannelSplitterNode(context, { numberOfOutputs: 2 });
  const output = new ChannelMergerNode(context, { numberOfInputs: 2 });
  input.connect(split);
  const sides = [0, 1].map((side) => {
    const filters = BANDS.map((band) => new BiquadFilterNode(context, band.filter));
    const whole = new GainNode(context);
    split.connect(whole, side);
    whole.connect(filters[0]);
    filters.reduce((from, to) => from.connect(to)).connect(output, 0, side);
    return { whole, filters };
  });
  return {
    input,
    output,
    set(profile) {
      [1, -1].forEach((sign, side) => {
        const wanted = profile.map((db) => -Math.max(0, db * sign));
        // What all ranges have in common is lowered as a whole; the filters, which leave dips between them, only do the rest.
        const common = Math.max(...wanted), gains = gainsFor(wanted.map((db) => db - common));
        sides[side].whole.gain.setTargetAtTime(10 ** (common / 20), context.currentTime, 0.03);
        sides[side].filters.forEach((filter, i) => filter.gain.setTargetAtTime(gains[i], context.currentTime, 0.03));
      });
    },
  };
}

// A soft pulse of one range in the left ear, then the same in the right, over and over. Comparing the
// two ears this way is the principle of Fowler's alternate loudness balance test.
export function createPulses(context, { hz, loud }) {
  const rate = context.sampleRate;
  const Q = 2.5;
  const length = Math.round(0.45 * rate);
  const pulses = new AudioBuffer({ length: Math.round(1.4 * rate), numberOfChannels: 2, sampleRate: rate });
  const noise = Float32Array.from({ length }, (_, i) => {
    const edge = Math.min(1, i / (0.04 * rate), (length - i) / (0.04 * rate)); // fades, so it never clicks
    return (Math.random() * 2 - 1) * edge;
  });
  pulses.copyToChannel(noise, 0, 0);
  pulses.copyToChannel(noise, 1, Math.round(0.6 * rate));
  const source = new AudioBufferSourceNode(context, { buffer: pulses, loop: true });
  // Twice the same filter, so nothing outside the range is heard.
  const range = () => new BiquadFilterNode(context, { type: 'bandpass', frequency: hz, Q });
  const passed = Math.sqrt((1 / 3) * (hz / Q) * (Math.PI / 4) / (rate / 2)); // the level that comes through them
  const level = new GainNode(context, { gain: 10 ** ((loud - 26) / 20) / passed });
  const split = new ChannelSplitterNode(context, { numberOfOutputs: 2 });
  const output = new ChannelMergerNode(context, { numberOfInputs: 2 });
  source.connect(range()).connect(range()).connect(level).connect(split);
  const sides = [0, 1].map((side) => {
    const gain = new GainNode(context);
    split.connect(gain, side).connect(output, 0, side);
    return gain;
  });
  return {
    source,
    output,
    // As in a profile: above 0 lowers the left. The whole pulse changes by exactly this much.
    set(db) {
      [1, -1].forEach((sign, side) => {
        sides[side].gain.setTargetAtTime(10 ** (-Math.max(0, db * sign) / 20), context.currentTime, 0.03);
      });
    },
  };
}
