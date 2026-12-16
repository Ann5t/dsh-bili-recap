export function isAbort(error, signal) {
  return signal?.aborted === true || error?.name === 'AbortError' || error?.code === 'ABORT_ERR'
}

export function roundSeconds(value) {
  return Math.round(Number(value) * 1000) / 1000
}

export function sanitizeFfmpegError(error, secret) {
  let detail = String(error?.stderr ?? '').trim()
  if (detail === '') detail = String(error?.message ?? '未知错误')
  if (secret) detail = detail.replaceAll(secret, '[redacted]')
  detail = detail
    .replace(/https?:\/\/[^\s'"]+/gi, '[media]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(-800)
  if (error?.code === 'ENOENT') return 'FFmpeg 可执行文件不存在'
  if (error?.killed || error?.code === 'ETIMEDOUT' || /timed?\s*out/i.test(String(error?.message ?? '')))
    return 'FFmpeg 执行超时'
  return detail || `FFmpeg 失败（退出码 ${String(error?.code ?? '未知')}）`
}
