// Barwy obrazu: AgX (łagodne światła) z przywróconym kontrastem i nasyceniem.
import * as THREE from 'three';

const EMPTY = 'vec3 CustomToneMapping( vec3 color ) { return color; }';

/** Trzeba wywołać przed skompilowaniem pierwszego shadera. */
export function setupGrade(renderer) {
  const src = THREE.ShaderChunk.tonemapping_pars_fragment;
  if (src.includes(EMPTY))
    THREE.ShaderChunk.tonemapping_pars_fragment = src.replace(
      EMPTY,
      /* glsl */ `vec3 CustomToneMapping( vec3 color ) {
        color = AgXToneMapping( color );
        color = .2 * pow( max( color, 0. ) / .2, vec3( 1.32 ) );
        float l = dot( color, vec3( .2126, .7152, .0722 ) );
        return clamp( mix( vec3( l ), color, 1.22 ), 0., 1. );
      }`,
    );
  renderer.toneMapping = THREE.CustomToneMapping;
  renderer.toneMappingExposure = 1.5;
}
