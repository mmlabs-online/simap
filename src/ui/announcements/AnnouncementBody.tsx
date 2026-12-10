import type { BodyBlock, BodyPart } from "@/lib/announcements/format-body";

const Parts = ({ parts }: { parts: BodyPart[] }) => (
  <>
    {parts.map((p, i) =>
      p.kind === "link" ? (
        <a
          key={i}
          href={p.href}
          target="_blank"
          rel="noopener noreferrer"
          referrerPolicy="no-referrer"
          className="underline [overflow-wrap:anywhere]"
        >
          {p.text}
        </a>
      ) : (
        <span key={i}>{p.text}</span>
      ),
    )}
  </>
);

/** Renders formatted body blocks as text nodes and links only (never raw HTML). Shared with the admin preview. */
export function AnnouncementBody({
  blocks,
  id,
  className = "",
}: {
  blocks: BodyBlock[];
  id?: string;
  className?: string;
}) {
  return (
    <div id={id} className={`min-w-0 [overflow-wrap:anywhere] ${className}`}>
      {blocks.map((b, i) =>
        b.kind === "blank" ? (
          <p key={i} aria-hidden="true" className="h-2" />
        ) : b.kind === "list" ? (
          <ul key={i} className="list-disc pl-5">
            {b.items.map((item, j) => (
              <li key={j}>
                <Parts parts={item} />
              </li>
            ))}
          </ul>
        ) : (
          <p key={i}>
            <Parts parts={b.parts} />
          </p>
        ),
      )}
    </div>
  );
}
