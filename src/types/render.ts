// Types shared by the rendering code: materials, textures and the pieces handed to the furniture builders.
import type * as T from 'three';

/** The texture sets shipped in public/textures. */
export type MaterialKind = 'wood' | 'veneer' | 'cloth' | 'stone' | 'leather' | 'metal' | 'paint';

/** One texture set: albedo, bump and roughness maps. */
export interface MaterialMaps {
  color: T.Texture;
  bump: T.Texture;
  rough: T.Texture;
}

/** A texture set together with the kind it belongs to (looked up from its colour map). */
export interface MapInfo extends MaterialMaps {
  k: MaterialKind;
}

/** Any material that may carry a colour map (the primitives re-project the UVs of mapped materials). */
export type SurfaceMaterial = T.Material & { map?: T.Texture | null };

/** Materials of an open bookcase (`bookcase()` in engine/parametric). */
export interface BookcaseMaterials {
  frame?: T.Material;
  frameDark?: T.Material;
  books?: T.Material[];
  accent?: T.Material;
  plantOnTop?: boolean;
}

/** Materials of a daybed (`daybed()` in engine/parametric). */
export interface DaybedMaterials {
  frame: T.Material;
  legs?: T.Material;
  cloth: T.Material;
  seam: T.Material;
  accent: T.Material;
}
