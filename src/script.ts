import type { Media } from './model.ts'

export function sections(m: Pick<Media, 'body' | 'format'>) {
  if (!['直播提纲', '视频分镜', '口播脚本'].includes(m.format)) return []
  const result: { label: string; text: string }[] = []
  for (const row of m.body.split(/\r?\n/)) {
    const head = /^【(.+)】$/.exec(row.trim())?.[1] || /^镜头\s*\d+.+/.exec(row.trim())?.[0]
    if (head) result.push({ label: head, text: '' })
    else if (result.length) result[result.length - 1].text += row + '\n'
    else if (row.trim()) return []
  }
  return result.length >= 2 ? result.map((s) => ({ ...s, text: s.text.trim() })) : []
}

export function spoken(m: Pick<Media, 'body' | 'format'>) {
  const parts = sections(m)
  if (!parts.length) return m.body
  return (
    parts
      .filter((s) => !s.label.startsWith('字幕提示'))
      .map(({ text }) => {
        if (m.format !== '视频分镜') return text
        const speech = /「(.+)」/.exec(text)
        return speech ? speech[1] : text.split(/\n字幕[ 　]/)[0]
      })
      .join('\n\n')
      .trim() || m.body
  )
}
