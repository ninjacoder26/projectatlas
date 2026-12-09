import type { ReactNode } from "react";

/**
 * A deliberately small Markdown renderer for announcements, project notes and
 * rules. It builds React nodes directly, so nothing is ever injected as HTML.
 */

const INLINE = /(\[[^\]]+\]\((?:https?:\/\/[^\s)]+)\)|\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;

function renderInline(text: string, prefix: string): ReactNode[] {
  const parts = text.split(INLINE).filter((part) => part !== "");
  return parts.map((part, index) => {
    const key = `${prefix}-${index}`;
    const link = /^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/.exec(part);
    if (link) {
      return (
        <a key={key} href={link[2]} target="_blank" rel="noreferrer noopener">
          {link[1]}
        </a>
      );
    }
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={key}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return <code key={key}>{part.slice(1, -1)}</code>;
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return <em key={key}>{part.slice(1, -1)}</em>;
    }
    return <span key={key}>{part}</span>;
  });
}

export function Markdown({ text }: { text: string }) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let paragraph: string[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  let quote: string[] = [];
  let counter = 0;

  const flushParagraph = () => {
    if (paragraph.length === 0) return;
    counter += 1;
    blocks.push(<p key={`p-${counter}`}>{renderInline(paragraph.join(" "), `p${counter}`)}</p>);
    paragraph = [];
  };
  const flushList = () => {
    if (!list) return;
    counter += 1;
    const items = list.items.map((item, index) => (
      <li key={`li-${counter}-${index}`}>{renderInline(item, `li${counter}-${index}`)}</li>
    ));
    blocks.push(
      list.ordered ? (
        <ol key={`list-${counter}`}>{items}</ol>
      ) : (
        <ul key={`list-${counter}`}>{items}</ul>
      ),
    );
    list = null;
  };
  const flushQuote = () => {
    if (quote.length === 0) return;
    counter += 1;
    blocks.push(
      <blockquote key={`q-${counter}`}>
        {renderInline(quote.join(" "), `q${counter}`)}
      </blockquote>,
    );
    quote = [];
  };
  const flushAll = () => {
    flushParagraph();
    flushList();
    flushQuote();
  };

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    if (line.trim() === "") {
      flushAll();
      continue;
    }
    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    if (heading) {
      flushAll();
      counter += 1;
      const depth = heading[1]!.length;
      const content = renderInline(heading[2]!, `h${counter}`);
      if (depth === 1) blocks.push(<h2 key={`h-${counter}`}>{content}</h2>);
      else if (depth === 2) blocks.push(<h2 key={`h-${counter}`}>{content}</h2>);
      else blocks.push(<h3 key={`h-${counter}`}>{content}</h3>);
      continue;
    }
    if (/^(-{3,}|\*{3,})$/.test(line.trim())) {
      flushAll();
      blocks.push(<hr key={`hr-${blocks.length}`} />);
      continue;
    }
    const image = /^!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)$/.exec(line.trim());
    if (image) {
      flushAll();
      counter += 1;
      blocks.push(
        <figure key={`img-${counter}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={image[2]} alt={image[1] || ""} loading="lazy" decoding="async" />
          {image[1] ? <figcaption>{image[1]}</figcaption> : null}
        </figure>,
      );
      continue;
    }
    if (line.startsWith("> ")) {
      flushParagraph();
      flushList();
      quote.push(line.slice(2));
      continue;
    }
    const unordered = /^[-*]\s+(.*)$/.exec(line);
    if (unordered) {
      flushParagraph();
      flushQuote();
      if (!list || list.ordered) {
        flushList();
        list = { ordered: false, items: [] };
      }
      list.items.push(unordered[1]!);
      continue;
    }
    const ordered = /^\d+[.)]\s+(.*)$/.exec(line);
    if (ordered) {
      flushParagraph();
      flushQuote();
      if (!list || !list.ordered) {
        flushList();
        list = { ordered: true, items: [] };
      }
      list.items.push(ordered[1]!);
      continue;
    }
    if (list) {
      list.items[list.items.length - 1] = `${list.items[list.items.length - 1]} ${line.trim()}`;
      continue;
    }
    paragraph.push(line.trim());
  }
  flushAll();

  return <div className="article">{blocks}</div>;
}
