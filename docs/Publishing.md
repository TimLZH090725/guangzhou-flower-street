# Publishing the flower street

The public repository contains the standalone viewer, the 2027 browser game, its source, the production diary, stills and web video previews. The release contains a portable game, a separate Blender archive and the original video exports. The website runs in the browser with local saves. It has no backend.

## Scope and checks

- Keep the root viewer and the game as separate entry points. Publish only the files listed in the release, with no internal notes, procurement material, reference HTML or temporary renders.
- Provide a short introduction, controls, implementation status, roadmap and an illustrated production history. Label the earlier street review and the current game separately. Link every preview to a playable video and keep high-quality exports in Releases.
- Verify a fresh checkout can reproduce the offline page, run the navigation and journey checks, and start the browser without network access. Check the Blender archive on a second open with automatic scripts disabled. Keep packed media and remove machine-specific paths.
- Verify each movie's duration, picture count and audio, check poster frames and compare uploaded release digests against local SHA-256 values. Verify public URLs with a signed-out request.

## Updating the project

1. Run the checks in [the game notes](../game/README.md). Review both the offline entry point and the published page.
2. Keep the browser copies small. Use GitHub Releases for new Blender archives and original video exports. Keep prior releases accessible.
3. Confirm the correct version is linked from the README and the production diary. Update the credits for all new materials.
4. GitHub Pages serves the main branch using `.nojekyll`. The playable build lives at `game/index.html`. The root page is the earlier procedural scene. Test both after publication.
