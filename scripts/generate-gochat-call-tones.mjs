import { mkdirSync, writeFileSync } from 'node:fs'

// Original call alerts. Each envelope fades at its edges to avoid clicks.
const rate = 24000
const tones = {
  hangup: { length: 0.32, notes: [[0, 0.13, 680, 520], [0.14, 0.16, 460, 320]] },
}
const directory = new URL('../public/sounds/gochat/', import.meta.url)
mkdirSync(directory, { recursive: true })
for (const [name, { length, notes }] of Object.entries(tones)) {
  const count = Math.round(length * rate)
  const wav = Buffer.alloc(44 + count * 2)
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + count * 2, 4); wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28)
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(count * 2, 40)
  for (let i = 0; i < count; i++) {
    const t = i / rate
    let sample = 0
    for (const [start, duration, frequency, endFrequency] of notes) {
      const x = t - start
      if (x < 0 || x >= duration) continue
      const envelope = Math.min(1, x / 0.035, (duration - x) / 0.09)
      const phase = 2 * Math.PI * (frequency * x + (endFrequency - frequency) * x * x / (2 * duration))
      sample += envelope * (Math.sin(phase) + 0.10 * Math.sin(2 * phase)) * 0.19
    }
    wav.writeInt16LE(Math.round(sample * 32767), 44 + i * 2)
  }
  writeFileSync(new URL(`${name}.wav`, directory), wav)
}
