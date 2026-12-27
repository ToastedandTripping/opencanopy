import type { SourceLink } from "@/lib/site-links";

/** A line of copy with one phrase in it linked to its source. */
export function LinkedText({ text, link }: { text: string; link?: SourceLink }) {
  const at = link ? text.indexOf(link.words) : -1;
  if (!link || at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <a
        href={link.href}
        target="_blank"
        rel="noopener noreferrer"
        className="underline underline-offset-2 hover:text-white transition-colors"
      >
        {link.words}
      </a>
      {text.slice(at + link.words.length)}
    </>
  );
}
