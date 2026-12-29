/** The longest width of the message bubble in px; a narrower map narrows it. */
const BUBBLE_W = 260;

type Rect = { left: number; top: number; width: number; height: number };

/**
 * The keyboard control of a scene item (PRE-17) and its messages. The button lets the pointer through, so mouse and
 * touch reach the map with their coordinates while Tab, Enter and Space work.
 */
export function SceneOverlay({
  rect,
  mapWidth,
  label,
  message,
  onActivate,
}: {
  rect: Rect;
  mapWidth: number;
  label: string;
  /** `n` counts messages, so the same text is announced again. */
  message: { text: string; n: number } | null;
  onActivate: () => void;
}) {
  const width = Math.min(BUBBLE_W, mapWidth - 8);
  const left = Math.min(Math.max(rect.left + rect.width / 2 - width / 2, 4), mapWidth - width - 4);
  return (
    <>
      <button
        type="button"
        aria-label={label}
        className="pointer-events-none absolute rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pixel-primary"
        style={rect}
        onClick={onActivate}
      />
      {message && (
        <div
          aria-hidden="true"
          data-scene-message=""
          className="pointer-events-none absolute z-20 flex justify-center"
          style={{ left, width, top: rect.top + 4 }}
        >
          <span className="rounded-md border border-divider bg-surface px-3 py-2 text-center text-label font-normal text-text-primary shadow-md">
            {message.text}
          </span>
        </div>
      )}
      <p role="status" className="sr-only">
        {message && <span key={message.n}>{message.text}</span>}
      </p>
    </>
  );
}
