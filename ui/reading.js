// Keep matches tied to their original chapter index, including repeated names.
export function matchVideos(items, query) {
  const term = query.trim().toLowerCase()
  const matches = []
  for (const video of items) {
    const hits = []
    if (term) {
      video.chapters?.forEach(({ at, title }, index) => {
        if (title.toLowerCase().includes(term)) hits.push({ at, title, index })
      })
      if (
        !hits.length &&
        ![video.title, video.owner, video.id, video.version, video.topic, video.headings].some((text) =>
          text?.toLowerCase().includes(term),
        )
      )
        continue
    }
    matches.push({ video, hits })
  }
  return matches
}

// Harness truncates quote chips from the right. Keep the distinguishing moment
// in front and the exact source revision in the body for subsequent follow-ups.
export function quoteText(title, id, text) {
  return text.trim() + '\n' + (title || 'B站视频资料') + ' [' + id + ']'
}
