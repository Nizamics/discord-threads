// Turns an answer into messages Discord takes: 2000 characters at most, and no tables.
const BODY_MAX = 1950
const FENCE = /^\s*```[^`]*$/ // opens or closes a code block; ```this``` on one line does neither

// Discord shows no markdown tables: put runs of table lines in a code block so columns line up.
export function tablesToCode(md: string): string {
  const out: string[] = []
  let inFence = false
  let inTable = false
  for (const line of md.split('\n')) {
    if (FENCE.test(line)) inFence = !inFence
    const isRow = !inFence && /^\s*\|.*\|\s*$/.test(line)
    if (isRow && !inTable) { out.push('```'); inTable = true }
    if (!isRow && inTable) { out.push('```'); inTable = false }
    out.push(line)
  }
  if (inTable) out.push('```')
  return out.join('\n')
}

// Split into pieces under BODY_MAX, at line breaks, never leaving a code block open:
// a piece that ends inside ``` is closed, and the next one reopens it with its language.
export function split(md: string): string[] {
  const pieces: string[] = []
  let cur: string[] = []
  let size = 0
  let fence: string | null = null // the opening line of the open code block, if any
  const add = (line: string) => { cur.push(line); size += line.length + 1 }
  const flush = () => {
    if (fence !== null) cur.push('```')
    const text = cur.join('\n').trim()
    if (text && text !== fence) pieces.push(text)
    cur = []
    size = 0
    if (fence !== null) add(fence)
  }
  for (let line of md.split('\n')) {
    const room = BODY_MAX - 30
    while (line.length > room) {
      // a single huge line: cut it hard
      if (size > 0) flush()
      add(line.slice(0, room))
      line = line.slice(room)
      flush()
    }
    if (size + line.length + 1 > BODY_MAX - 10) flush()
    add(line)
    if (FENCE.test(line)) fence = fence === null ? line.trim().slice(0, 30) : null
  }
  if (fence !== null) cur.push('```')
  const last = cur.join('\n').trim()
  if (last && last !== '```') pieces.push(last)
  return pieces.length ? pieces : ['(empty reply)']
}
