/**
 * Walk the RIFF chunks (FFmpeg's WAV muxer adds a LIST metadata chunk).
 * The DSH DeepSeek ASR provider, however, requires the strict canonical
 * 44-byte header layout with `data` immediately at offset 36.
 *
 * @param {Buffer} data
 */
function inspectWav(data) {
  if (
    data.length < 44 ||
    data.toString('ascii', 0, 4) !== 'RIFF' ||
    data.toString('ascii', 8, 12) !== 'WAVE'
  ) {
    throw new Error('不是有效的 WAV 分片')
  }
  let offset = 12
  let format
  let pcm
  while (offset + 8 <= data.length) {
    const id = data.toString('ascii', offset, offset + 4)
    const size = data.readUInt32LE(offset + 4)
    if (id === 'fmt ' && offset + 16 <= data.length) {
      format = {
        audioFormat: data.readUInt16LE(offset + 8),
        channels: data.readUInt16LE(offset + 10),
        sampleRate: data.readUInt32LE(offset + 12),
        byteRate: data.readUInt32LE(offset + 16),
        blockAlign: data.readUInt16LE(offset + 20),
        bitsPerSample: data.readUInt16LE(offset + 22),
      }
    }
    if (id === 'data') {
      if (offset + 8 + size > data.length) throw new Error('WAV 分片的 data 块不完整')
      pcm = data.subarray(offset + 8, offset + 8 + size)
      break
    }
    offset += 8 + size + (size % 2)
  }
  if (!format) throw new Error('WAV 分片缺少有效的 fmt 块')
  if (!pcm) throw new Error('WAV 分片缺少 data 块')
  return { format, pcm }
}

/** @param {Buffer} data */
export function wavDurationSeconds(data) {
  const { format, pcm } = inspectWav(data)
  if (!(format.byteRate > 0)) throw new Error('WAV 分片的 byteRate 无效')
  return pcm.length / format.byteRate
}

/**
 * Re-wrap FFmpeg's WAV segment (which carries a LIST chunk) as the strict
 * canonical 16 kHz mono PCM16 WAV accepted by the DeepSeek ASR provider.
 *
 * @param {Buffer} data
 */
export function canonicalAsrWav(data) {
  const { format, pcm } = inspectWav(data)
  if (
    format.audioFormat !== 1 ||
    format.channels !== 1 ||
    format.sampleRate !== 16000 ||
    format.bitsPerSample !== 16
  ) {
    throw new Error('FFmpeg 分片不是 16 kHz 单声道 PCM16 WAV，无法发送给 DeepSeek ASR')
  }
  const payload = pcm.length % 2 === 0 ? pcm : pcm.subarray(0, pcm.length - 1)
  const out = Buffer.alloc(44 + payload.length)
  out.write('RIFF', 0, 'ascii')
  out.writeUInt32LE(36 + payload.length, 4)
  out.write('WAVE', 8, 'ascii')
  out.write('fmt ', 12, 'ascii')
  out.writeUInt32LE(16, 16)
  out.writeUInt16LE(1, 20)
  out.writeUInt16LE(1, 22)
  out.writeUInt32LE(16000, 24)
  out.writeUInt32LE(32000, 28)
  out.writeUInt16LE(2, 32)
  out.writeUInt16LE(16, 34)
  out.write('data', 36, 'ascii')
  out.writeUInt32LE(payload.length, 40)
  payload.copy(out, 44)
  return out
}
