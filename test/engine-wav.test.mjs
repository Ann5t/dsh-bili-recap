import test from 'node:test'
import assert from 'node:assert/strict'
import { canonicalAsrWav, wavDurationSeconds } from '../src/engine.js'

function wavWithList(pcm, { sampleRate = 16000, channels = 1, bits = 16 } = {}) {
  const blockAlign = channels * (bits / 8)
  const byteRate = sampleRate * blockAlign
  const fmt = Buffer.alloc(24)
  fmt.write('fmt ', 0, 'ascii')
  fmt.writeUInt32LE(16, 4)
  fmt.writeUInt16LE(1, 8)
  fmt.writeUInt16LE(channels, 10)
  fmt.writeUInt32LE(sampleRate, 12)
  fmt.writeUInt32LE(byteRate, 16)
  fmt.writeUInt16LE(blockAlign, 20)
  fmt.writeUInt16LE(bits, 22)
  const list = Buffer.alloc(8 + 26)
  list.write('LIST', 0, 'ascii')
  list.writeUInt32LE(26, 4)
  list.write('INFOISFT', 8, 'ascii')
  list.writeUInt32LE(14, 16)
  list.write('Lavf', 20, 'ascii')
  const data = Buffer.alloc(8)
  data.write('data', 0, 'ascii')
  data.writeUInt32LE(pcm.length, 4)
  const body = Buffer.concat([fmt, list, data, pcm])
  const riff = Buffer.alloc(12)
  riff.write('RIFF', 0, 'ascii')
  riff.writeUInt32LE(4 + body.length, 4)
  riff.write('WAVE', 8, 'ascii')
  return Buffer.concat([riff, body])
}

test('canonicalAsrWav strips extra chunks and emits the strict 44-byte PCM16 header', () => {
  const pcm = Buffer.alloc(32000) // one second at 16 kHz mono PCM16
  pcm.fill(1)
  const raw = wavWithList(pcm)
  assert.equal(wavDurationSeconds(raw), 1)
  const canonical = canonicalAsrWav(raw)
  assert.equal(canonical.length, 44 + pcm.length)
  assert.equal(canonical.toString('ascii', 0, 4), 'RIFF')
  assert.equal(canonical.readUInt32LE(4), canonical.length - 8)
  assert.equal(canonical.toString('ascii', 8, 12), 'WAVE')
  assert.equal(canonical.readUInt32LE(40), pcm.length)
  assert.equal(canonical.readUInt16LE(20), 1)
  assert.equal(canonical.readUInt16LE(22), 1)
  assert.equal(canonical.readUInt32LE(24), 16000)
  assert.equal(canonical.readUInt32LE(28), 32000)
  assert.equal(canonical.readUInt16LE(32), 2)
  assert.equal(canonical.readUInt16LE(34), 16)
  assert.deepEqual(canonical.subarray(44), pcm)
})
