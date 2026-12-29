import { Lightbulb } from 'lucide-react';
import type { DocBlock } from '@/lib/docs';

export function headingId(heading: string): string {
  return heading
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export function DocBlocks({ blocks }: { blocks: DocBlock[] }) {
  return (
    <div className="space-y-4 text-base leading-7 text-ink-dim">
      {blocks.map((block, index) => {
        if (block.type === 'p') {
          return <p key={`${block.type}-${index}`}>{block.text}</p>;
        }
        if (block.type === 'note') {
          return (
            <p
              key={`${block.type}-${index}`}
              className="flex gap-3 rounded-card bg-orange-50 px-4 py-3 text-ink"
            >
              <Lightbulb className="mt-1 shrink-0 text-orange-700" size={18}/>{block.text}
            </p>
          );
        }
        if (block.type === 'image') {
          return (
            <figure key={`${block.type}-${index}`} className="space-y-2">
              <img
                src={block.src}
                alt={block.alt}
                className="w-full rounded-card border border-hairline bg-surface"
              />
              <figcaption className="text-sm leading-6 text-ink-faint">{block.caption}</figcaption>
            </figure>
          );
        }
        if (block.type === 'table') {
          return (
            <div key={`${block.type}-${index}`} className="max-w-full overflow-x-auto">
              <table className="w-full min-w-[32rem] border-collapse text-left text-sm leading-6">
                <thead>
                  <tr>
                    {block.headers.map((header) => (
                      <th
                        key={header}
                        className="border border-hairline bg-surface px-3 py-2 font-semibold text-ink"
                      >
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {block.rows.map((row, rowIndex) => (
                    <tr key={`${index}-${rowIndex}`}>
                      {row.map((cell, cellIndex) => (
                        <td
                          key={`${rowIndex}-${cellIndex}`}
                          className="border border-hairline px-3 py-2 align-top"
                        >
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        if (block.type === 'sources') {
          return (
            <ol key={`${block.type}-${index}`} className="space-y-3">
              {block.items.map((item) => (
                <li key={item.url} className="rounded-card border border-hairline px-4 py-3">
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold text-ink underline decoration-hairline underline-offset-4 hover:decoration-current"
                  >
                    {item.title}
                  </a>
                  <span className="block text-sm text-ink-faint">{item.cite}</span>
                  <span className="mt-1 block">{item.finding}</span>
                </li>
              ))}
            </ol>
          );
        }
        if (block.type === 'steps') {
          return (
            <ol key={`${block.type}-${index}`} className="list-decimal space-y-2 pl-5">
              {block.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ol>
          );
        }
        return (
          <ul key={`${block.type}-${index}`} className="list-disc space-y-2 pl-5">
            {block.items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        );
      })}
    </div>
  );
}
