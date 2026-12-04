/* AudioWorklet processor for core/speech/capture.js: posts each block of
   microphone samples (mono Float32) to the page. */
class CaptureProcessor extends AudioWorkletProcessor {
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch && ch.length) this.port.postMessage(ch.slice(0));
    return true;
  }
}
registerProcessor('core-capture', CaptureProcessor);
