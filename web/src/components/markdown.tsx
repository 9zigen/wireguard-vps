import * as React from "react"

// Renders the small Markdown subset used in release notes: headings, bullet lists, paragraphs,
// **bold**, `code`, [links](https://…) and bare https:// URLs. Everything becomes React elements; no HTML is injected.

function inline(text: string, key: string): React.ReactNode[] {
  const out: React.ReactNode[] = []
  const re = /\*\*([^*]+)\*\*|`([^`]+)`|\[([^\]]+)\]\((https:\/\/[^)\s]+)\)|(https:\/\/[^\s<>)]+[^\s<>).,;:])/g
  let last = 0
  let m: RegExpExecArray | null
  let i = 0
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index))
    const k = `${key}-${i++}`
    if (m[1] !== undefined)
      out.push(
        <strong key={k} className="font-semibold text-foreground">
          {m[1]}
        </strong>,
      )
    else if (m[2] !== undefined)
      out.push(
        <code key={k} className="rounded bg-foreground/[0.06] px-1 py-0.5 font-mono text-[0.85em] text-foreground">
          {m[2]}
        </code>,
      )
    else
      out.push(
        <a key={k} className="link break-all" href={m[4] ?? m[5]} target="_blank" rel="noreferrer">
          {m[3] ?? m[5].replace(/^https:\/\//, "")}
        </a>,
      )
    last = m.index + m[0].length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

export function Markdown({ source }: { source: string }) {
  const blocks: React.ReactNode[] = []
  let list: string[] = []
  let para: string[] = []
  const flush = () => {
    const k = `b${blocks.length}`
    if (list.length) {
      blocks.push(
        <ul key={k} className="grid list-disc gap-1.5 pl-5 marker:text-muted-foreground/60">
          {list.map((item, i) => (
            <li key={i}>{inline(item, `${k}-${i}`)}</li>
          ))}
        </ul>,
      )
      list = []
    }
    if (para.length) {
      blocks.push(<p key={k}>{inline(para.join(" "), k)}</p>)
      para = []
    }
  }
  for (const raw of source.split("\n")) {
    const line = raw.trimEnd()
    const heading = /^(#{1,4})\s+(.*)$/.exec(line)
    const bullet = /^\s*[-*]\s+(.*)$/.exec(line)
    if (heading) {
      flush()
      blocks.push(
        <h4 key={`b${blocks.length}`} className="pt-1 text-sm font-semibold text-foreground">
          {inline(heading[2], `h${blocks.length}`)}
        </h4>,
      )
    } else if (bullet) {
      if (para.length) flush()
      list.push(bullet[1])
    } else if (line.trim() === "") {
      flush()
    } else if (list.length && /^\s+\S/.test(raw)) {
      list[list.length - 1] += " " + line.trim() // continuation of a bullet
    } else {
      if (list.length) flush()
      para.push(line.trim())
    }
  }
  flush()
  return <div className="grid gap-3 text-sm leading-relaxed text-muted-foreground">{blocks}</div>
}
