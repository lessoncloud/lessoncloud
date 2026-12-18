import React, { Fragment, type ReactNode } from 'react';
export interface ResponseSource {
  sourceId: string;
  passageId: string;
  title: string;
  page: number;
}
/** Render a small, inert prose subset. Model output never becomes HTML or executable links. */
function inline(text: string): ReactNode {
  // Models often write <br> inside table cells; treat it as a line break, never as HTML.
  const normalised = text.replace(/<br\s*\/?>/gi, '\n');
  return normalised
    .split(/(\*\*[^*\n]+\*\*|`[^`\n]+`|(?<![*\w])\*(?=\S)[^*\n]*?\S\*(?![*\w])|\n)/g)
    .map((part, i) =>
      part === '\n' ? (
        <br key={i} />
      ) : part.startsWith('**') && part.endsWith('**') && part.length > 4 ? (
        <strong key={i}>{part.slice(2, -2)}</strong>
      ) : part.startsWith('`') && part.endsWith('`') && part.length > 2 ? (
        <code key={i}>{part.slice(1, -1)}</code>
      ) : part.startsWith('*') && part.endsWith('*') && part.length > 2 ? (
        <em key={i}>{part.slice(1, -1)}</em>
      ) : (
        <Fragment key={i}>{part}</Fragment>
      ),
    );
}
const tableRow = /^\|.*\|$/;
function cells(row: string) {
  return row
    .trim()
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((cell) => cell.trim());
}
export function AgentResponse({
  content,
  sources = [],
}: {
  content: string;
  sources?: ResponseSource[];
}) {
  // Substitute only validated references attached to this response, never unknown identifiers.
  let text = content;
  for (const source of sources) text = text.replaceAll(source.sourceId, source.title);
  const lines = text.replace(/\r\n/g, '\n').split('\n'),
    blocks: ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!.trim();
    if (!line) {
      i++;
      continue;
    }
    if (line.startsWith('```')) {
      const code: string[] = [];
      i++;
      while (i < lines.length && !lines[i]!.trim().startsWith('```')) code.push(lines[i++]!);
      if (i < lines.length) i++;
      blocks.push(
        <pre key={blocks.length}>
          <code>{code.join('\n')}</code>
        </pre>,
      );
      continue;
    }
    if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(line)) {
      blocks.push(<hr key={blocks.length} />);
      i++;
      continue;
    }
    // A table needs a header row followed by a |---|---| divider; anything else stays prose.
    if (
      tableRow.test(line) &&
      /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?$/.test(lines[i + 1]?.trim() ?? '')
    ) {
      const head = cells(line),
        rows: string[][] = [];
      i += 2;
      while (i < lines.length && tableRow.test(lines[i]!.trim())) rows.push(cells(lines[i++]!));
      blocks.push(
        <div className="agent-response-table" key={blocks.length}>
          <table>
            <thead>
              <tr>
                {head.map((cell, c) => (
                  <th key={c}>{inline(cell)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, r) => (
                <tr key={r}>
                  {head.map((_, c) => (
                    <td key={c}>{inline(row[c] ?? '')}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }
    const heading = line.match(/^#{1,6}\s+(.+)$/);
    if (heading) {
      blocks.push(<h3 key={blocks.length}>{inline(heading[1]!)}</h3>);
      i++;
      continue;
    }
    const listItem = line.match(/^(?:([-*])\s+|\d+[.)]\s+)(.+)$/);
    if (listItem) {
      const ordered = !listItem[1],
        start = ordered ? Number(line.match(/^\d+/)?.[0] ?? 1) : 1,
        items: ReactNode[] = [];
      while (i < lines.length) {
        if (!lines[i]!.trim()) {
          let next = i + 1;
          while (next < lines.length && !lines[next]!.trim()) next++;
          if (
            next < lines.length &&
            (ordered ? /^\d+[.)]\s+/ : /^[-*]\s+/).test(lines[next]!.trim())
          ) {
            i = next;
            continue;
          }
        }
        const item = lines[i]!.trim().match(ordered ? /^\d+[.)]\s+(.+)$/ : /^[-*]\s+(.+)$/);
        if (!item) break;
        items.push(<li key={items.length}>{inline(item[1]!)}</li>);
        i++;
      }
      blocks.push(
        ordered ? (
          <ol key={blocks.length} start={start === 1 ? undefined : start}>
            {items}
          </ol>
        ) : (
          <ul key={blocks.length}>{items}</ul>
        ),
      );
      continue;
    }
    const paragraph = [line];
    i++;
    while (
      i < lines.length &&
      lines[i]!.trim() &&
      !/^(?:#{1,6}\s|[-*]\s|\d+[.)]\s|```|\||-{3,}$)/.test(lines[i]!.trim())
    )
      paragraph.push(lines[i++]!.trim());
    blocks.push(<p key={blocks.length}>{inline(paragraph.join('\n'))}</p>);
  }
  return <div className="agent-response">{blocks}</div>;
}
