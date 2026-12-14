import type { AiButtonState } from "@/lib/layout-editor/ai-gate";
import type { SaveBlock } from "@/lib/layout-editor/editor-state";
import { Button } from "../Button";
import { layoutAiCopy } from "../copy/layout-ai";
import { planImageCopy } from "../copy/plan-image";
import { roomlayoutCopy } from "../copy/roomlayout";

const copy = roomlayoutCopy.editor;

type Props = {
  dirty: boolean;
  canUndo: boolean;
  canSave: boolean;
  saving: boolean;
  saveBlock: SaveBlock;
  onBack: () => void;
  onUndo: () => void;
  onSave: () => void;
  /** Show or hide the plan image background; only when the room has one. */
  plan?: { shown: boolean; onToggle: () => void };
  ai: { state: AiButtonState; onOpen: () => void; onSettings: () => void; onRetry: () => void };
};

/** Back, Undo, the unsaved indicator and Save with the reason when Save is blocked. */
export function EditorToolbar(p: Props) {
  const ai = p.ai.state;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="text" size="sm" onClick={p.onBack}>
          {copy.backToRoom}
        </Button>
        <Button
          variant="tonal"
          size="sm"
          disabled={!p.canUndo}
          aria-keyshortcuts="Control+Z Meta+Z"
          onClick={p.onUndo}
        >
          {copy.undo}
        </Button>
        <Button
          variant="tonal"
          size="sm"
          disabled={ai.kind === "disabled"}
          aria-describedby={ai.kind === "disabled" ? "editor-ai-reason" : undefined}
          onClick={p.ai.onOpen}
        >
          {layoutAiCopy.button.label}
        </Button>
        {p.plan && (
          <Button variant="tonal" size="sm" aria-pressed={p.plan.shown} onClick={p.plan.onToggle}>
            {planImageCopy.show}
          </Button>
        )}
        <span className="flex-1" />
        {p.dirty && (
          <span className="text-label font-semibold text-text-primary">{copy.unsaved}</span>
        )}
        <Button
          size="sm"
          disabled={!p.canSave}
          aria-busy={p.saving}
          aria-keyshortcuts="Control+S Meta+S"
          aria-describedby={p.saveBlock ? "editor-save-reason" : undefined}
          onClick={p.onSave}
        >
          {p.saving ? copy.saving : copy.save}
        </Button>
      </div>
      {p.saveBlock && (
        <p id="editor-save-reason" className="text-label font-normal text-text-secondary">
          {copy.saveBlock[p.saveBlock]}
        </p>
      )}
      {ai.kind === "disabled" && (
        <p id="editor-ai-reason" className="text-label font-normal text-text-secondary">
          {layoutAiCopy.button.reasons[ai.reentry ? "setting_reentry" : ai.reason]}
          {ai.reason === "setting_off" && (
            <Button variant="text" size="sm" onClick={p.ai.onSettings}>
              {layoutAiCopy.button.settingsLink}
            </Button>
          )}
          {ai.reason === "setting_error" && (
            <Button variant="text" size="sm" onClick={p.ai.onRetry}>
              {layoutAiCopy.button.retry}
            </Button>
          )}
        </p>
      )}
    </div>
  );
}
