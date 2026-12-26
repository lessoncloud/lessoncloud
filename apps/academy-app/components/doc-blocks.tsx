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
              className="rounded-card border border-hairline bg-surface px-4 py-3 text-ink"
            >
              {block.text}
            </p>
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
