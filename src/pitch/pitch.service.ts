import { Injectable } from '@nestjs/common';
import Pitchfinder from 'pitchfinder';

@Injectable()
export class PitchService {
  async getPcmDataFromWav(buffer: Buffer): Promise<Float32Array | null> {
    try {
      if (buffer.length < 44) {
        console.error('File too small to be a valid WAV');
        return null;
      }

      // Parse WAV header (assuming standard WAV, mono, 16-bit PCM)
      const dataOffset = buffer.readUInt32LE(40) + 44;
      const audioData = buffer.slice(dataOffset);

      console.log(
        'Data offset:',
        dataOffset,
        'Audio data length:',
        audioData.length,
      );

      const sampleCount = Math.floor(audioData.length / 2);
      const float32Array = new Float32Array(sampleCount);

      for (let i = 0; i < sampleCount; i++) {
        if (i * 2 + 1 < audioData.length) {
          float32Array[i] = audioData.readInt16LE(i * 2) / 32768;
        }
      }

      console.log('PCM data extracted:', float32Array.length, 'samples');

      // Check audio amplitude
      const maxValue = Math.max(...Array.from(float32Array).map(Math.abs));
      const rms = Math.sqrt(
        float32Array.reduce((sum, val) => sum + val * val, 0) /
          float32Array.length,
      );

      console.log(
        `Audio stats - Max amplitude: ${maxValue.toFixed(4)}, RMS: ${rms.toFixed(4)}`,
      );

      if (maxValue < 0.001) {
        console.warn('Audio appears to be silent or very quiet');
        return null;
      }

      // Optional high-pass filter to remove low-frequency noise
      const alpha = 0.95; // For ~100Hz cutoff at 44.1kHz
      const filtered = new Float32Array(float32Array.length);
      filtered[0] = float32Array[0];
      for (let i = 1; i < filtered.length; i++) {
        filtered[i] =
          alpha * (filtered[i - 1] + float32Array[i] - float32Array[i - 1]);
      }

      return filtered; // Use filtered data for better detection
    } catch (error) {
      console.error('Error processing WAV buffer:', error);
      return null;
    }
  }

  async detectPitch(
    pcmData: Float32Array,
    sampleRate = 44100,
  ): Promise<number | null> {
    try {
      // Validate input data
      if (!pcmData || pcmData.length === 0) {
        console.warn('No PCM data provided for pitch detection');
        return null;
      }

      console.log(`Analyzing ${pcmData.length} samples at ${sampleRate}Hz`);

      // Use YIN algorithm from Pitchfinder
      const detectPitch = Pitchfinder.YIN({
        sampleRate,
        threshold: 0.05, // Lowered for more sensitivity
        probabilityThreshold: 0.05,
      });

      let pitch = detectPitch(pcmData);

      // If YIN fails, try autocorrelation as fallback
      if (!pitch || pitch <= 0) {
        console.log('YIN failed, trying autocorrelation fallback');
        pitch = this.autocorrelateDetection(pcmData, sampleRate);
      }

      console.log(`Detected pitch: ${pitch} Hz`);
      return pitch && pitch > 0 ? pitch : null;
    } catch (error) {
      console.error('Error in pitch detection:', error);
      return null;
    }
  }

  frequencyToNote(freq: number | null): string {
    if (!freq || freq <= 0) return 'Unknown';

    const notes = [
      'C',
      'C#',
      'D',
      'D#',
      'E',
      'F',
      'F#',
      'G',
      'G#',
      'A',
      'A#',
      'B',
    ];
    const midiNote = 12 * Math.log2(freq / 440) + 69;
    const noteIndex = Math.round(midiNote) % 12;
    const octave = Math.floor(midiNote / 12) - 1;

    return `${notes[noteIndex]}${octave}`;
  }

  private autocorrelateDetection(
    buf: Float32Array,
    sampleRate: number,
  ): number | null {
    const SIZE = buf.length;
    const MAX_SAMPLES = Math.floor(SIZE / 2);
    let bestOffset = -1;
    let bestCorrelation = 0;
    let rms = 0;

    // Subtract mean to remove DC offset
    let mean = 0;
    for (let i = 0; i < SIZE; i++) {
      mean += buf[i];
    }
    mean /= SIZE;
    const normalizedBuf = new Float32Array(SIZE);
    for (let i = 0; i < SIZE; i++) {
      normalizedBuf[i] = buf[i] - mean;
      rms += normalizedBuf[i] * normalizedBuf[i];
    }
    rms = Math.sqrt(rms / SIZE);

    if (rms < 0.005) {
      // Lowered threshold
      console.log('Audio too quiet for pitch detection');
      return null;
    }

    // Proper autocorrelation (sum of products)
    const minLag = Math.ceil(sampleRate / 2000); // Min for ~2000Hz max freq
    const maxLag = Math.floor(sampleRate / 80); // Max for ~80Hz min freq
    const correlations = new Array(MAX_SAMPLES).fill(0);

    for (let lag = minLag; lag < maxLag; lag++) {
      let sum = 0;
      for (let i = 0; i < SIZE - lag; i++) {
        sum += normalizedBuf[i] * normalizedBuf[i + lag];
      }
      correlations[lag] = sum / (SIZE - lag); // Normalize
    }

    // Find the best peak (max correlation)
    for (let lag = minLag; lag < maxLag; lag++) {
      if (correlations[lag] > bestCorrelation) {
        bestCorrelation = correlations[lag];
        bestOffset = lag;
      }
    }

    // Refine: parabolic interpolation for sub-sample accuracy
    if (bestOffset > 0 && bestCorrelation > 0.2) {
      // Lowered threshold
      let shift = 0;
      if (bestOffset > 1 && bestOffset < correlations.length - 1) {
        const y0 = correlations[bestOffset - 1];
        const y1 = correlations[bestOffset];
        const y2 = correlations[bestOffset + 1];
        shift = (y2 - y0) / (2 * (2 * y1 - y2 - y0));
      }
      const frequency = sampleRate / (bestOffset + shift);
      if (frequency >= 80 && frequency <= 2000) {
        return frequency;
      }
    }

    console.log('No reliable pitch found in autocorrelation');
    return null;
  }
}
