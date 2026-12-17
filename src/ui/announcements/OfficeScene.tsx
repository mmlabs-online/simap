import {
  OFFICE_ATLAS_WIDTH,
  SCENE_PROPS,
  SCENE_SCALE as S,
  officeSceneImageUrl,
  type SceneProp,
} from "./officeScene";

const propStyle = (p: SceneProp): React.CSSProperties => ({
  position: "absolute",
  top: p.at.top,
  ...("left" in p.at ? { left: p.at.left } : { right: p.at.right }),
  width: p.w * S,
  height: p.h * S,
  backgroundImage: `url(${officeSceneImageUrl()})`,
  backgroundRepeat: "no-repeat",
  backgroundSize: `${OFFICE_ATLAS_WIDTH * S}px auto`,
  backgroundPosition: `-${p.x * S}px -${p.y * S}px`,
  imageRendering: "pixelated",
});

/** Decorative pixel office band (wall, floor line, window, whiteboard, lamp, plant, coffee) from the office atlas. */
export function OfficeScene() {
  return (
    <div aria-hidden="true" className="wn-scene">
      {SCENE_PROPS.map((p) => (
        <div key={p.frame} data-frame={p.frame} style={propStyle(p)} />
      ))}
    </div>
  );
}
