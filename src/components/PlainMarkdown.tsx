import type { ReactNode } from "react";

/**
 * Renders the small subset of Markdown that recorded answers use: paragraphs,
 * "- " bullet lists (one level of nesting) and **bold**. Anything else shows as
 * plain text, so no HTML from a recording is ever injected into the page.
 */
export function PlainMarkdown({ text }: { text: string }) {
  const blocks = text.trim().split(/\n\s*\n/);
  return <>{blocks.flatMap((block, n) => renderBlock(block, `b${n}`))}</>;
}

const BULLET = /^(\s*)[-*] (.*)$/;

interface Item {
  text: string;
  children: string[];
}

function renderBlock(block: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  let paragraph: string[] = [];
  let items: Item[] = [];

  const flushParagraph = () => {
    if (paragraph.length) out.push(<p key={`${key}p${out.length}`}>{inline(paragraph.join(" "))}</p>);
    paragraph = [];
  };
  const flushList = () => {
    if (items.length)
      out.push(
        <ul key={`${key}u${out.length}`}>
          {items.map((item, i) => (
            <li key={i}>
              {inline(item.text)}
              {item.children.length > 0 && (
                <ul>
                  {item.children.map((child, j) => (
                    <li key={j}>{inline(child)}</li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>,
      );
    items = [];
  };

  for (const line of block.split("\n")) {
    const bullet = BULLET.exec(line);
    if (bullet) {
      flushParagraph();
      const [, indent = "", body = ""] = bullet;
      const parent = items.at(-1);
      if (indent.length >= 2 && parent) parent.children.push(body);
      else items.push({ text: body, children: [] });
    } else {
      flushList();
      if (line.trim()) paragraph.push(line.trim());
    }
  }
  flushParagraph();
  flushList();
  return out;
}

function inline(text: string): ReactNode[] {
  return text
    .split(/(\*\*[^*]+\*\*)/g)
    .map((part, i) =>
      part.startsWith("**") && part.endsWith("**") ? <strong key={i}>{part.slice(2, -2)}</strong> : part,
    );
}
