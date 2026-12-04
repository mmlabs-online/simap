import { colourTones } from "@/lib/character-options/tones";
import type {
  CharacterOptionsDto,
  ColourDto,
  ColourKind,
  HairStyleDto,
} from "@/lib/character-options/types";

const HEXES = ["#c68642", "#8d5524", "#f1c27d", "#ffdbac", "#e0ac69", "#5c3a21"];

/** A colour as the API returns it, with optional overrides (tests only). */
export function colour(kind: ColourKind, i: number, over: Partial<ColourDto> = {}): ColourDto {
  const hex = over.hex ?? HEXES[i % HEXES.length];
  return {
    id: `${kind}-${i}`,
    kind,
    builtinKey: `${kind}.${i}`,
    name: `${kind[0].toUpperCase()}${kind.slice(1)} ${i + 1}`,
    hex,
    tones: colourTones(hex)!,
    hidden: false,
    ...over,
  };
}

/** A hair style as the API returns it, with optional overrides (tests only). */
export function style(key: number, over: Partial<HairStyleDto> = {}): HairStyleDto {
  return { id: `style-${key}`, styleKey: key, name: `Style ${key}`, hidden: false, ...over };
}

/** Three colours per kind and three styles, with optional overrides (tests only). */
export function options(over: Partial<CharacterOptionsDto> = {}): CharacterOptionsDto {
  const three = (kind: ColourKind) => [0, 1, 2].map((i) => colour(kind, i));
  return {
    colours: {
      skin: three("skin"),
      hair: three("hair"),
      shirt: three("shirt"),
      pants: three("pants"),
      ...over.colours,
    },
    hairStyles: over.hairStyles ?? [style(1), style(2), style(3)],
  };
}
