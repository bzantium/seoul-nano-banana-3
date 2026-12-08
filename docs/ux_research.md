# UX research for the scroll viewer (phone and desktop)

The design constraints come first: an immersive full-screen layout, opening at full height at dawn, a time-of-day bar instead of thumbnails, a caption that stays until ✕, and everything else behind one corner button. Each insight below lists its source, what was seen there, and what the viewer does with it.

Source gaps: Google Arts & Culture's viewer and the Material Design pages render only with JavaScript, so their pages could not be read. Dumbarton Oaks returned 403 and Heidelberg was behind a bot wall. No official web handscroll viewer was found from the Met, the British Museum, the Smithsonian or the National Museum of Korea. The Material sheet specs are therefore not verified; touch target sizes come from Android's accessibility docs and Apple's HIG.

## Phone

1. **Open at the start edge at full height, and never use the default Home.**
   - Source: University of Chicago handscroll viewer (https://scrolls.uchicago.edu/node/265) and its OpenSeadragon extension (https://github.com/charlescrable/HandscrollViewer-OpenSeadragon-Extension).
   - Seen: the viewer opens at the scroll's starting edge, and Home returns there. OpenSeadragon's default Home centres the whole image, which at 8:1 is a thin ribbon.
   - Applied: `home()` is `fillHeightAt(0)` (dawn, full height). The full-height zoom is also the minimum zoom, so the scroll can never shrink back to a ribbon.

2. **Keep the subject inside the area the UI leaves free.**
   - Source: OpenSeadragon docs, `viewportMargins` (https://openseadragon.github.io/docs/OpenSeadragon.html).
   - Applied: `frame(s)` fits the story box between the top safe area and the top edge of the caption, and does it again on resize or rotation. This does the same job as `viewportMargins`, but measures the live caption height, which varies with the text.

3. **Fly between stories by zooming out, panning, then zooming in, and cut instead of flying under reduced motion.**
   - Source: Mapbox `flyTo` (van Wijk and Nuij, curve 1.42), and its `prefers-reduced-motion` jump (https://raw.githubusercontent.com/mapbox/mapbox-gl-js/main/src/ui/camera.ts).
   - Applied: far jumps go out to the full-height view, then into the story. With `prefers-reduced-motion: reduce` the viewer jumps straight to the story, and the sheet and hint animations are off.
   - Not applied: a true van Wijk curve. The two-step flight is close enough and stays inside OpenSeadragon's own springs.

4. **Keep the native momentum and pinch, and lock vertical drift.**
   - Source: OpenSeadragon gesture defaults (as in 2).
   - Applied: `visibilityRatio: 1`, `constrainDuringPan: true`, `flickMomentum: 0.4` (up from 0.25) so a long swipe rolls the scroll, a minimum zoom at full height, and `maxZoomPixelRatio: 1`.
   - Not applied: 2 for `maxZoomPixelRatio`. 1 keeps the brushwork sharp, because the tiles are already 4x upscaled.

5. **Touch targets of at least 44 px.**
   - Sources: Apple HIG accessibility (44x44 pt; https://developer.apple.com/design/human-interface-guidelines/accessibility) and Android accessibility (48x48 dp; https://developer.android.com/guide/topics/ui/accessibility/apps).
   - Applied: the menu button, fullscreen button, caption arrows and ✕ are all 44 px hit areas; ✕ keeps a small glyph. Story dots look 12 px, but a tap anywhere on the bar snaps to the nearest dot within 22 px (a 44 px band), so neighbouring dots never fight over a finger.

6. **Respect safe areas, but let the art run edge to edge, and use dvh, not vh.**
   - Sources: Apple HIG layout (https://developer.apple.com/design/human-interface-guidelines/layout) and The Pudding (https://pudding.cool/process/responsive-scrollytelling/).
   - Applied: `viewport-fit=cover`. The canvas is `inset:0`. The bar, caption and buttons pad with `env(safe-area-inset-*)`. The page is `100dvh`.

7. **Put story text in a small chapter caption that the camera follows, with the full list in a sheet.**
   - Sources: Google Arts & Culture's Qingming story (https://artsandculture.google.com/story/lwVROqTAmi5ZKg): 29 zoomed crops, each with a short text. The Palace Museum 名画记 detail mode (https://www.thepaper.cn/newsDetail_forward_3928966). Google Earth presentations with next and previous at the bottom (https://www.google.com/earth/outreach/learn/create-a-map-or-story-in-google-earth-web).
   - Applied: a slim caption with ◀ ▶ ✕ sits above the bar and stays put while the user pans, dimming slightly when the story is off screen. The story list lives in the sheet. Hotspots are not drawn over the art.

8. **Always show where you are in the long image, and that sideways is the way through.**
   - Source: NN/g, horizontal scrolling (https://www.nngroup.com/articles/horizontal-scrolling/): show cues by default, show position, give a way back to the start.
   - Applied: the bar always shows a viewport bracket on a dawn-to-night gradient. A one-time "slide to unroll" hint is remembered in localStorage. 처음으로 returns to dawn.
   - Not applied: expanding a thumbnail strip while scrubbing. The brief asked for the bar to replace the thumbnails.

9. **Use only pinch, double-tap and drag; buttons and dots move between stories, never swipes.**
   - Sources: Apple HIG gestures (https://developer.apple.com/design/human-interface-guidelines/gestures) and The Pudding (as in 6).
   - Applied: double-tap zooms in at the point, or back out when near the maximum. There is no swipe paging and no hover on touch.

10. **Sheets: one at a time, with a grabber and an easy dismiss; keep the art usable where possible.**
    - Source: Apple HIG sheets (https://developer.apple.com/design/human-interface-guidelines/sheets).
    - Applied on phone: a single bottom sheet with a grabber, at most 70dvh, closed by a tap outside, Esc, or opening a story.
    - Applied on desktop: the sheet becomes a non-modal 400 px right-hand panel with no shade, so you can keep panning beside it.
    - Not applied: detents and swipe-to-dismiss on the phone sheet (left for later).

## Desktop

11. **Wheel and trackpad: a mouse wheel zooms at the cursor, ctrl+wheel (trackpad pinch) zooms, two-finger scroll pans.**
    - Sources: OpenSeadragon mouse defaults, and Google Maps' cooperative and greedy gesture handling (https://developers.google.com/maps/documentation/javascript/interaction).
    - Applied: the viewer is the whole page, so it takes every input the way a full-page map does. Wheel events with `ctrlKey` or a mouse notch zoom at the cursor; trackpad deltas pan. Mouse `clickToZoom` is off, so clicking a dot never zooms. Mouse drags have momentum. The cursor is `grab`, and `grabbing` while dragging.

12. **Keyboard: arrows pan, +/- zoom, and story keys go next and previous.**
    - Source: Google Maps keyboard shortcuts (https://support.google.com/maps/answer/6396990).
    - Applied: arrows pan by about a third of the view, +/- zoom, Space/N/PageDown/] go to the next story, Shift+Space/P/PageUp/[ go to the previous one, F toggles fullscreen, and Esc closes the sheet, then the caption, then goes home.
    - Note: F and Esc are our own choice; no source specifies them.

13. **Wide-screen layout (inferred from 1 and 2).**
    - At 1440x900 and 1920x1080 the opening fills the height at dawn and shows about a fifth of the scroll.
    - The caption becomes a compact card, at most 440 px wide, in the lower-left corner.
    - The bar has a thicker track and larger dots, and hovering a dot shows its title in a tooltip.

## What changed the design most

1. Opening at full height and using it as the minimum zoom (1, 4).
2. Framing measured against the live caption, so the caption never covers the subject (2).
3. One tap band on the bar that snaps to the nearest dot (5): story dots were too close together for 44 px buttons each.
4. Wheel versus trackpad split, after Google Maps' greedy mode (11).
5. Reduced motion cuts instead of flying, and the desktop sheet becomes a non-modal side panel (3, 10).
