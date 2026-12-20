/**
 * Lane 3 AudioWorkletProcessor: Zero-main-thread Voice Activity Detection (VAD).
 * Computes frame RMS energy off the 60-120fps render thread and emits <50ms
 * speech_start / speech_end barge-in signals to the main PriorityCommandBus.
 */
class OasisVadProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.speaking = false;
    this.threshold = 0.025;
    this.silenceFrames = 0;
    this.releaseFrames = 18;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0] || input[0].length === 0) {
      return true;
    }

    const samples = input[0];
    let sumSq = 0;
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / samples.length);

    if (rms >= this.threshold) {
      this.silenceFrames = 0;
      if (!this.speaking) {
        this.speaking = true;
        this.port.postMessage({ type: 'speech_start', rms, timestamp: currentTime });
      }
    } else if (this.speaking) {
      this.silenceFrames += 1;
      if (this.silenceFrames >= this.releaseFrames) {
        this.speaking = false;
        this.port.postMessage({ type: 'speech_end', rms, timestamp: currentTime });
      }
    }

    return true;
  }
}

registerProcessor('oasis-vad-processor', OasisVadProcessor);
