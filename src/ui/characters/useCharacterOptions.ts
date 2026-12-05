"use client";

import type { CharacterOptionsDto } from "@/lib/character-options/types";
import type { CharactersResult } from "./characters-api";
import { useLoaded } from "./useLoaded";

/** Loads the org's character options. `load` must be stable. */
export const useCharacterOptions = (load: () => Promise<CharactersResult<CharacterOptionsDto>>) =>
  useLoaded<CharacterOptionsDto>(load);
