import type { ColourKind } from "./seed";

export { COLOUR_KINDS, type ColourKind } from "./seed";

export const CHARACTER_OPTION_LIMITS = {
  name: 40,
  perList: 100,
  bodyBytes: 1024,
  orderBodyBytes: 8192,
} as const;

export type ColourTones = { light: string; mid: string; dark: string };

export type ColourDto = {
  id: string;
  kind: ColourKind;
  builtinKey: string | null;
  name: string;
  hex: string;
  tones: ColourTones;
  hidden: boolean;
};
export type HairStyleDto = { id: string; styleKey: number; name: string; hidden: boolean };
export type CharacterOptionsDto = {
  colours: Record<ColourKind, ColourDto[]>;
  hairStyles: HairStyleDto[];
};

export type ColourCreateValue = { kind: ColourKind; name: string; hex: string };
export type OptionPatchValue = { name?: string; hidden?: boolean };
export type ColourOrderValue = { kind: ColourKind; ids: string[] };
export type HairStyleOrderValue = { ids: string[] };
