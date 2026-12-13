# Gridform

Gridform is a local Gridfinity designer built with Bun and TypeScript. Three.js displays a lightweight Manifold preview while you edit preset dimensions and features. The preview reuses repeated feet, screw holes, and grid sockets. Choosing STL or 3MF builds the printable model with OpenCascade in a separate worker. Cut-out face selection and custom feature histories also use OpenCascade for precise sketch and edge references.

## Run

```sh
bun install
bun run dev
```

Open the local URL printed by Vite. Run `bun test` for geometry and export checks. Run `bun run build` to type-check the application and generate a static site in `dist/`. Use `bun run preview` to serve that build.

## Design a module

The **Feature timeline** runs down the left sidebar, or below the viewport on phones. A new design starts with the base open for editing grid dimensions and height. Choose **Add feature** to pick another feature. Select a row to expand its settings and collapse the previous row. Select the open row again to collapse it. Scroll the list vertically to reach more features.

Select a feature to see its editable dimensions in teal on the model. Drag along an arrow, hold **Shift** for finer adjustments, or click a value and type a measurement. **Enter** accepts the value and **Escape** cancels. Grid counts and height units stay whole. Editing the height of a full-height partition switches it to a custom height. Gray dimensions show reference measurements. **Toggle dimensions** shows or hides both sets.

A valid drag adds one undo step. An invalid build restores the previous value. Cuts, extrusions, fillets and chamfers preview after a short pause and stay in the feature editor until you choose **Apply feature** or **Cancel**.

On Base grid, choose **Add feature → Outer offset** for drawer clearance. On Box and Cut-out, add **Top edge** to customize rim style, color and surface offset, or **Box walls** for the standard wall thickness. Add individual walls and partitions separately. Choose **Suppress** to keep an entry and temporarily disable it, **Enable** to restore its settings, or **Delete** to remove it from the timeline.

- **Base grid** uses a 42 mm pitch and a 4.65 mm socket profile. Set each drawer offset independently or link all four. Edge-only offsets retain a perimeter with corner bridges so the plate stays connected.
- **Box** has a 0.5 mm footprint clearance, one tapered foot per cell, and a 7 mm height increment. It starts with a stackable rim and a floor 6.8 mm above the print bed. Magnet pockets are 6.5 mm in diameter and 2.4 mm deep. Screw pilot holes are 3 mm in diameter and 6 mm deep. Each cell has four hole positions on a 26 mm square.
- **Cut-out** starts with a flat, solid insert on the same feet. Choose **Add feature → New sketch** in the timeline and click a face. The sketch centerlines cross at the box midpoint projected onto the selected plane. Curved faces use a tangent plane at the picked point.

Under **Box walls**, **Standard wall thickness** is shared by Box and Cut-out. The default is 1.25 mm. Choose 0.65–2.6 mm to adjust the shell, partition, transparent panes, tab top, ribs and transparent bottom together. The foot profile, stacking seat and 0.6 mm crown stay fixed.

Both box presets offer **Flat** and **Stackable** top edges. Set **Surface offset** to lower the interior surface from the nominal height and leave a perimeter wall. For example, a 3U box with a 4 mm offset has its surface at 17 mm. Its flat border tops out at 21 mm, or its stackable rim at 24.8 mm. The offset is limited to preserve a 6.8 mm base. The stacking socket uses the trimmed 3.8 mm profile. [Gridfinity stacking dimensions](https://gridfinity-docs.securedev.codes/reference/specification.html#stacking-lip)

Add **Label tab** for a rear shelf below the stacking seat. On flush or shallow inserts, a small relief exposes the shelf. **Tab width** can cover the whole box, the left half or the right half. The text and its padding stay inside the selected area. **Tab support** defaults to **Full width**, a wedge under the selected area. Choose **Center rib** for a single rib beneath the shelf. A half tab covers the entire center rib. Enable **Side wall ribs** to support the shelf along the side walls it touches. A rear glass slot or through pattern extends the center rib to the floor. Check the bridge paths across the rib in your slicer before printing. Leave **Label text** empty for a blank tab, or enter a line of text and press Enter. Choose Barlow or IBM Plex Mono in regular or bold under **Font**. Existing labels use Barlow. **Font size** sets the letter size in millimeters. **Text height** sets the Z depth for engraved lettering or the Z height for raised lettering. Choose **Colored** for a flush, two-material label. **Inlay depth** sets how far the letters extend into the shelf. For colored or raised lettering, use **Text color** to choose **Box color**, **Transparent** or **Custom color**. Colored lettering defaults to a custom color and raised lettering defaults to the box color. Choose left, center, or right alignment across the shelf. **Text padding** adds space in millimeters inside the safe area on each side. Increase **Left** to move a left-aligned label inward. **Center** positions the text between the padded edges. Leading and trailing spaces also count toward the text width. On stackable boxes, the shelf lowers to keep raised lettering below the stacking seat.

Add **Partition** as many times as needed on Box or Cut-out. The first divider starts at 50%. Additional dividers go in the widest available gap on their axis. **Duplicate** keeps the direction and height settings. In the top view, the front is at the bottom and the selected divider is orange. Click a divider to edit it.

Choose **Front to back** or **Left to right** and set the position from the left or front between 10% and 90% of the usable span. Crossing dividers join automatically. If parallel dividers overlap, the panel offers a free position when there is room. Under **Wall height**, choose **Full height** to reach the nominal top, **Custom** to enter a height above the inside floor, or **Match tab underside** to follow the underside of the tab at its front edge. The matched height updates when the floor, shelf thickness or raised lettering changes. Set a positive **Surface offset** to use a partition on a flush insert.

**Bottom recess** cuts a rounded rectangle upward into each foot. It defaults to 16 × 16 mm. Use the **Bottom** camera view to see it. **Match side cuts** takes width from a front or back window and length from a left or right window. Select the source for each dimension or choose **Manual**. The cut follows the visible opening and its offset within the limits of each foot. Leave room around magnet pockets and screw holes.

Choose **Box color**, **Transparent** or **Custom color** for the recess ceiling. A transparent ceiling matches the standard wall thickness and extends one wall thickness beyond the opening on every side. This leaves a ledge under the clear panel, including around the rounded corners. With the default 1.25 mm wall, a 16 × 16 mm opening takes an 18.5 × 18.5 mm panel. Changing the wall thickness recalculates the overlap and cut depth. Other materials allow manual depth. **Bottom support** leaves box-colored ribs from the print bed to the underside of the ceiling. Choose **None**, **Cross**, **Vertical** (front to back) or **Horizontal** (left to right). Use 3MF to assign clear or colored filament to the separate **Recess ceiling** part.

Choose **Add feature** and select **Front wall**, **Right wall**, **Back wall** or **Left wall**. The same side buttons appear under **Box walls**. Each side starts plain and has its own timeline entry. Suppress, rename or delete one side without affecting the others. **Duplicate** copies its settings to the opposite side if free, then another unused side. When all four sides are present the copy starts suppressed on the original side.

Select a wall in the timeline and choose its **Wall feature**. **Pattern** fits staggered rows of hexagons or diamonds up to the top edge, with the last row opening into the rim. Choose **Small**, **Medium**, or **Large** and either engrave the symbols 0.4 mm deep or cut through the full wall and stacking lip. Where a solid insert, shallow floor, or label shelf backs the pattern, a narrow channel gives the through-holes an exit.

For **Window (glass)**, set the pane width and glass thickness. On stackable boxes, the side guides follow the rim’s stepped and tapered cross section. The editor uses the glass thickness to calculate a rectangular pane height that clears the stacking socket. On flat boxes, the recommended pane height is flush with the top. Slide the glass down through the rim into the side guides until it reaches the bottom stop. The slot allows 0.2 mm clearance at each side and face. **Transparent window** matches the standard wall thickness. A 45° bevel reduces the inner top edge to the 0.6 mm crown, clearing the stacking socket. Export 3MF and assign transparent filament to the named wall part. STL combines the pane and frame. Saved transparent windows use this profile when reopened.

With **Finger scoop** enabled on a box, select the front window and turn on **Start above finger scoop**. The scoop then runs across the entire front. **Gap above scoop** leaves extra solid wall between the curve and the pane or glass guide. The glass cut height updates with the guide position.

In the sketch editor, place a rectangle or ellipse with opposite corners. Place a circle or regular polygon with a center and perimeter point. Click points to join lines. An arc uses a start, a point on the curve, and an endpoint. Continue a path with another line or arc, or choose **Close path** to add the closing segment. Select a text shape and choose **Font** to set its typeface independently. Sketch text uses the same four choices as the label tab and defaults to Barlow. **Alignment** places the start, center, or end of the text at the shape’s anchor on its baseline. Each shape defaults to left alignment.

Select a vector to edit its anchor and dimensions. Connected segments share endpoints. Lines support length and angle, horizontal, or vertical constraints. Arcs support radius, start angle, and sweep. Dimension changes take effect on Enter or when the field loses focus.

Apply a cut or extrusion, or save the sketch for a later feature. Select a face created by an earlier operation to make a nested sketch. To finish an edge, choose **Add feature**, select **Fillet** or **Chamfer**, click the edge, and enter a size. Click a timeline entry to edit it. For cuts, extrusions, fillets and chamfers, choose **Apply feature** to commit edits or **Cancel** to discard them. If a geometric operation fails, the viewport displays the error and export stays disabled until the design rebuilds.

Each of the three presets has its own timeline saved in this browser. Both export formats use millimeters. Choose **Export 3MF** for multicolor printing. Enable **Color top edge** or **Color tab top surface** to choose a color for either body. Both default to the box color and always export as separate parts when present. Choose **Transparent** under **Color tab top surface** to preview a clear tab. Assign clear filament to **Label tab** in your slicer. Switching back to **Solid** restores the previous color. The label tab part covers one standard wall thickness at the top of the shelf. Full-width support tapers at the front tip. Under **Support color**, choose **Box** (default), **Tab top**, or **Top edge**. The support follows the selected color, including a transparent tab top. When the selected color is enabled, the 3MF includes a separate **Tab support** part for the wedge or ribs. A flat edge occupies one standard wall thickness at the top of the perimeter wall. A stackable edge includes the full lip above the nominal box height. Raised label text, colored inlays, and individual sketch extrusions also export as separate parts. For a colored label, the tab contains the engraving and the lettering part fills it. Open the assembled model in your slicer and assign a filament to each part. Engraved text is a recess in the tab. Choose **STL** for a single mesh. A flush inlay merges into the shelf in STL, which carries no material assignments.

## Edit and inspect solids

Use the toolbar at the top of the viewport in Base grid, Box or Cut-out. The first four tools are also in **Add feature → Solid operations**. After picking geometry, adjust the teal handle or enter a value in the inspector. **Apply feature** saves the preview. **Cancel** discards it.

- **Push/Pull** moves a planar face along its normal. A positive distance adds material and a negative distance removes it. Re-selecting a recognized end face opens its existing operation. Recognized wall and partition tops open their height controls. For a new face edit, choose free motion or increments of 0.5, 1, 7 or 42 mm. Parallel faces are snap targets. Hold Shift to bypass snapping.
- **Fillet** and **Chamfer** work on a picked edge. Adjust the radius or distance. If the preview fails, reduce the value or choose a different edge.
- **Feature pattern** repeats an existing cut, extrusion, face edit or edge finish. Linear patterns use signed spacing along X, Y or Z. Circular patterns rotate around an axis through the specified center. A full turn spaces the copies evenly without duplicating the first one. A mirror reflects the source across a plane perpendicular to the chosen axis. Count includes the source and ranges from 2 to 64. Each copy must change the solid and leave it connected. Suppressing a source pauses its patterns. Delete the dependent patterns before removing their source.
- **Measure** accepts face and edge picks in any combination. Picked distance uses the two clicked locations on the display mesh. Minimum clearance uses the underlying CAD faces or edges, so adjacent surfaces can report zero even when the picks are far apart. Straight edges and planes give the smaller angle. Circular edges give radius and diameter. A third pick starts a new pair.
- **Section view** cuts the display along X, Y or Z. Move the slider or enter a plane position in millimeters. Flip direction to inspect the opposite half. Teal shows the cut material. Closing the tool restores the full display. Measurements and section views leave history and exports unchanged.

### Drive model dimensions

Open **Parameters** in the viewport toolbar. Add a variable, give it a name and enter a number or expression. Choose the feature dimension it should drive or keep it as a variable only. For example, set `clearance` to `0.4`, then use `gridPitch - 2 * clearance` to drive linear pattern spacing. Press **Apply parameters** to validate and save the table. To edit a linked dimension, change its variable or set its target to **Variable only**.

Each module has its own table. Expressions can use other named values and the built-ins `gridPitch`, `binWidth`, `binDepth` and `binHeight`. These describe the base before additional operations. On Base grid the height is the socket height. Sketch variables remain local to each sketch. Circular references, duplicate drivers and out-of-range values are rejected.

## Change history

Open **Change history** beside Undo and Redo to jump to a named revision. Use **Ctrl+Z** or **⌘Z** to undo and add **Shift** to redo. On Windows and Linux, **Ctrl+Y** also redoes a change. Editing from an earlier revision starts a new branch and clears the previous redo steps.

Sketch and feature editors have their own undo and redo controls while you work. Each drag records one change. Saving a sketch adds its drawing edits to project history. Applying a cut or extrusion adds a separate step, so undoing it leaves its source sketch available. Closing an editor discards its draft. The project history and current revision are saved locally and restored when you reopen the page. Projects saved by older versions start their history at the saved design.

## Manage the feature timeline

Click the model to select a feature and open its settings. Hover over the model to see the feature name and bring its timeline entry into view. Where regions overlap, the picker favors specific changes such as a handle over its supporting wall. Select the underlying feature directly in the timeline. Dragging still moves the camera.

Right-click a feature on the model, or open its timeline menu. **Focus feature** centers and highlights it in the full model. **Isolate feature** displays just its visible surfaces or closed sketch outline. Use the timeline menu for hidden features. A suppressed feature or a feature without surviving geometry cannot be framed.

Choose **Show all** or press **Escape** to restore the previous camera. If edits changed the model envelope, the camera fits the updated model. Dimension labels in these views show approximate mesh extents. Focus and isolation leave the saved design, undo history and full-model exports unchanged.

Press **Delete** or **Backspace** to remove the selected feature. The base is permanent. In the sketch editor the same keys remove the selected shapes and their constraints in one undoable change. Remove linked patterns or offsets before deleting their sources. Text and dimension fields keep their normal editing shortcuts.

Hover over a feature or focus it with the keyboard to highlight its geometry in teal. On touchscreens, hold a feature to inspect it. Preset highlights cover the affected region, including shared surfaces. Sketches show the closed profile and custom operations highlight surviving faces.

A chain icon marks a dependency. Select an entry to follow **Uses** and **Used by** links in the settings panel. Amber symbols flag adjustments or missing requirements. Red symbols identify build errors. Hover over the entry for details.

Drag the orange handle along the timeline or choose **Roll back here** in a feature menu. The viewport rebuilds through that entry and dims the later entries. In this read-only preview, select another entry to move the marker. With the handle focused, use Up, Down, Home and End. Choose **Return to end** or press Escape to resume editing. Previewing a stage leaves undo history and the saved design intact.

Right-click an entry or choose its three-dot menu to **Edit**, **Rename**, **Duplicate**, **Suppress**, **Enable** or **Delete** it. Focus a timeline entry and press **F2** to rename it. Save an empty name to restore the default. The base can be renamed and always stays first.

Drag an entry onto another to move it to that position. You can also choose **Move earlier** or **Move later**, or press **Alt + Up** or **Alt + Down** on a focused entry. Timeline changes support Undo and Redo and are saved with the design.

Box features with a single active version, such as **Top edge** and **Label tab**, create suppressed copies. You can edit a copy while the original is active. Enabling the copy suppresses the previous version and preserves its settings. Partitions can be active together.

On Cut-out, preset features precede sketches and operations. A cut or extrusion must follow its source sketch. Reassign or remove dependent operations before deleting a sketch. Suppressing a sketch pauses its dependent cuts and extrusions. Duplicate cuts, extrusions, chamfers and fillets start suppressed so they can be adjusted before use. If a change removes a supporting face or edge, undo the change or restore the required geometry.

## Add Base grid features

Choose **Base grid**, then **Add feature** in the timeline. Select a timeline entry to edit, suppress, enable, duplicate or delete it. Changes are saved with the grid and support Undo and Redo.

- **Outer offset** extends the grid on one or more sides. Choose **Linked** to use the left offset for all four sides.
- **Floor** adds a solid layer below the sockets. Adjust thickness and bottom chamfer, include the outer offsets, or give the floor a separate 3MF color. Under **Cell coverage**, click individual cells to leave their sockets open. Selections stay relative to the front left as you resize the grid. Suppress the floor to restore the original open grid.
- **Outer wall** raises a rim above the socket tops. Select any combination of sides and set the height, thickness and outside corner radius. The wall adds its thickness to the footprint on each selected side. Check **Model envelope** against the available drawer space.
- **Handle** adds a raised grip on the grid edge or above a wall. Choose **Finger opening** to cut through a wall instead. The opening is inactive while the chosen side has no wall or the wall is under 12 mm tall. Opening dimensions, radius and center offset fit the available space automatically. Check bridging and support settings in your slicer.

Use **Duplicate** on a handle to place a second one on the opposite side, or another available side. The grid supports one active handle per side and one active configuration of each other feature. Additional copies start suppressed. Enabling an alternate copy suppresses the previous version. **Delete** removes the feature from the timeline.

### Base grid hardware

Adding hardware to an open grid also adds an editable 3.2 mm floor. If the current floor is too thin, the feature library shows the thickness it will use. Undo reverses both changes together. Suppressing or deleting the floor pauses its hardware. Removing hardware leaves the floor in place.

- **Magnet pockets** cut into the top of the floor. The defaults match the Box pattern with four 6.5 mm diameter pockets per cell, 2.4 mm deep on a 26 mm pitch. Choose either diagonal for two magnets per cell.
- **Mounting holes** pass through the floor. Choose an M3, M4 or M5 preset, then adjust the dimensions to your screw. Choose a straight hole, a 90° countersink or a cylindrical counterbore. X and Y offsets are measured from each selected cell center.
- **Rubber feet** makes recesses for adhesive pads or adds printed feet. Choose **Bottom** in the camera menu to see the underside. Four-corner placement measures the inset from the grid edges before outer offsets. Other placements use one foot per selected cell with editable X and Y offsets. Printed feet export as a separate 3MF part for material assignment. Check the raised underside for support in your slicer.

Under **Placement**, choose every cell, corners or **Pick cells**. Open sockets are skipped. The editor checks for 0.5 mm clearance between features and reserves 0.8 mm below blind cuts. Use the floor adjustment button if you increase a cut depth and need more material. Check the final dimensions and fit against your hardware before printing.

## Edit a sketch

Open a sketch row to see its outline on the model. Choose **Edit sketch** to replace the 3D view with the sketch editor. The timeline stays visible with **Constraint icons**, **Auto constraints** and **Snap 1 mm** in the open sketch row. Finish or close the sketch to switch features. In the open sketch row, choose **Save sketch** or **Apply feature** to return to the 3D view with your changes. **Close sketch** discards the current edits.

Choose an icon in the left side panel under **Constraints** or **Dimensions**, then follow the prompt below the drawing. Click the highlighted tool again or press Escape to cancel. On narrow screens, switch between **Constraints** and **Details** to add constraints and edit their values in the same panel.

Choose **Select** to drag a shape. Select a shape to reveal its handles, then drag a corner, vertex, rim point, or arc midpoint. Escape clears the selection and pending picks while keeping the sketch open. Use the close button to leave without saving.

**Shift-click** shapes on the canvas or in the vector list to select several. You can also use **Multi-select** on a touch screen or press **Ctrl+A** (⌘A on Mac) to select every vector. Choose an action under **Constrain selection** in the side panel to apply one operation to the group. The first pick acts as the reference when the other constraints allow it. One undo reverses the whole operation.

For example, select three circles, choose **Equal size**, then **Align anchors horizontally** to make a row of matching holes. For a path, the anchor is its first node. Group operations that use an edge require single-segment paths. Clear the selection and use **Constraints** to pick individual edges of a longer path.

With three or more shapes selected, choose **Equal spacing along X** or **Equal spacing along Y**. The editor sorts anchors along that axis and tries to keep the outermost two in place. The other axis stays independent. Moving an endpoint later redistributes the inner anchors. Spacing is measured between anchors, so different diameters can have different edge clearances.

### Create linked geometry

Select one or more vectors and open **Create…**. The preview updates as you type. All numeric settings accept formulas, including variable names and bin references. **Apply** records one undoable change.

| Tool | How it works |
| --- | --- |
| Linear pattern | Set the count, pitch and direction measured from positive X. Increase **Rows** to make a grid. Row pitch runs perpendicular to the first direction. Negative spacing reverses the direction. |
| Circular pattern | Set a center relative to the box center and a sweep. A full turn spaces copies around the circle. A partial turn includes both endpoints. Negative sweeps go clockwise. Enable **Rotate shapes** to turn the profiles too. Text and ellipses stay upright. |
| Offset | Positive distances expand a closed outline. Negative distances inset it. The offset replaces the source profile in a cut or extrusion. Choose **Construction only** to keep the original profile active. |

Pattern counts include the original. For a 3×2 array of holes, select a circle, set **Count** to 3 and **Rows** to 2, then use `gridPitch / 2` for both spacings. Each pattern supports up to 500 shapes including sources.

Offsets support rectangles, circles, regular polygons and straight-sided paths with mitered corners. Single lines, single circular arcs and projected edges produce guides. Positive offsets move a line to the left of its drawing direction and increase an arc’s radius.

Click a teal copy or its **Linked geometry** entry to adjust the settings. Edit the source vector to update all copies. **Detach** turns the copies into independent vectors so you can constrain them individually. Remove or detach a group before deleting its source.

For **Create… → Project edge**, click a straight edge, circular arc or circle on the supporting face. The purple construction guide follows the face when the model rebuilds. Use its points and curves in constraints or snap to them while drawing. Choose **Unlink projected edge** to keep its current geometry as an editable guide.

### Link dimensions with parameters

Choose **Parameters** in the sketch toolbar, or click **ƒx** on a dimension card. Each sketch has its own variables. Create driving dimensions with **Smart dimension** or **Fully constrain** first if you want to link them.

1. Add a variable named `toolDiameter` with the expression `12 mm`. Add another named `clearance` with `0.4 mm`.
2. In a radius row, enter `holeRadius` in **Name** and `toolDiameter / 2 + clearance` in **Expression**. The result is 6.4 mm.
3. Use `holeRadius` on a second radius, or `holeRadius * 1.25` for an 8 mm radius. Choose **Apply parameters** to update the sketch in one undoable edit.

Use `binWidth`, `binDepth`, `binHeight` and `gridPitch` to follow the bin dimensions on rebuild. For example, use `-binWidth / 4` and `binWidth / 4` for the X positions of the outer holes in an evenly spaced row. These values refer to the overall bin, including any stacking lip in its height.

Names are case-sensitive. Expressions support parentheses, `+`, `-`, `*`, `/`, `^`, `pi`, `sqrt`, `abs`, `round`, `sin`, `cos` and `tan`. Trigonometric arguments are degrees. Numeric literals may include `mm`, `deg` or `°`. Calculations use scalar values and do not check unit compatibility.

Replace a formula with a number to edit that dimension directly again. When renaming or deleting a variable or dimension, update its references in the same table. Unresolved names, circular dependencies and conflicting changes leave the last valid sketch intact.

Choose **Smart dimension** in the side panel. Pick geometry, then edit the measured value in the sidebar.

| Selection | Driving dimension |
| --- | --- |
| Circle | Click empty space, choose **Set diameter**, or press Enter to set its diameter |
| Circle or arc and straight sketch or face edge | Perpendicular clearance from the curve to the line, in either pick order |
| Circular arc | Click empty space, choose **Set radius**, or press Enter to set its radius |
| Ellipse | Width near the left or right side, height near the top or bottom |
| Straight edge | Click empty space, choose **Set length**, or press Enter to set its length |
| Two straight edges | Gap for parallel lines, angle otherwise. A gap keeps the lines parallel. |
| Point and straight sketch edge | Perpendicular distance to the infinite line |
| Point and supporting face edge | Shortest distance to the finite boundary, updated on rebuild |
| Two sketch points | Straight-line distance. Use **Measure** to switch to **Horizontal** or **Vertical**. Switching measures the current geometry. |

Use **Dimensions → Point distance** to start with a circle or ellipse rim handle or an arc midpoint. **Smart dimension** normally picks the curve at those locations.

To set the distance between two parallel straight edges, choose **Dimensions → Parallel gap** and click both edges.

Use **Dimensions → Circle / arc gap** for a fixed clearance from a circle or arc to a straight edge. The gap stays constant as the radius changes. If the nearest point on the full circle falls outside the arc, the gap uses the nearer arc endpoint. A gap of 0 mm enforces tangency on the drawn curve. For a circle center-to-line distance, use **Smart dimension** and pick the center handle.

For smooth contact, choose **Tangent** and click the circle or arc and a straight sketch or face edge. The radius is perpendicular to the edge at the contact point.

For a 90° arc join, choose **Perpendicular**, click the curved stroke near the endpoint, then click the straight edge. An existing **Point on line** constraint identifies the endpoint. If both endpoints lie on the same line, the arc becomes a semicircle. The line passes through the arc center, so the tangent at the endpoint meets the line at 90°.

### Construction geometry and automatic constraints

The compass button in the toolbar toggles construction mode for new vectors. The matching button in each vector row converts an existing shape between profile and construction geometry. Dashed guides can drive dimensions and relations. Cuts and extrusions ignore them. An isolated straight line is always a guide. Choose **Sketch only** to save a drawing made entirely of guides. A sketch used by an existing feature needs at least one profile.

**Auto constraints** is on by default. Watch the hint below the drawing for the proposed relation. Hold **Alt** (Option on Mac) while clicking to skip it for that pick, or clear the checkbox to turn off inference. Grid snapping is independent. A new point can join an existing handle or snap to a line or arc midpoint. Lines can snap horizontally or vertically. Tangency is available between lines and circles, between circles, and at connected line–arc joints. Delete an inferred relation from the sidebar to release it.

Choose **Constraints → Point on centerline**, then click a sketch point and the horizontal or vertical guide. The point can slide along that guide. Apply the other guide to the same point to pin it at the box center.

Choose **Constraints → Point on line**, then click a sketch point and a straight sketch edge in either order. To place a circle, click its center handle. The point can slide along the line, including past the ends of the drawn edge.

Use **Mirror sketch** to reflect all sketch vectors across the horizontal or vertical box centerline. For a continuous symmetric outline, start a path on the centerline, draw one side, and end back on the centerline. Path nodes placed on the mirror line get a point-on-centerline relation so the halves stay joined during edits. Edit or dimension the original side to update both halves. A closed shape drawn clear of the centerline produces a matching shape on the opposite side.

Choose **Constraints → Parallel** or **Perpendicular**, then click two straight sketch edges. The edges can belong to the same path or different shapes. The relation keeps their directions parallel or at a right angle as you edit.

The **Constraints** panel also offers horizontal or vertical alignment for a straight edge or a pair of points, coincidence for two points, and tangency for two edges. Tangents support a line against a circle, arc, or ellipse, and pairs of circles or circular arcs. A single straight line can serve as construction geometry for a profile. Remove a relation with its trash button to free the geometry again.

### Lock and link geometry

The status bar counts independent movements (degrees of freedom) after each edit or completed drag. A free circle has three, two for its center and one for its radius. Fix its center and set its diameter to bring the count to zero. Constraints that repeat an existing restriction do not reduce the count again. The count is a local numerical estimate and can be less precise at singular positions such as perfectly aligned joints.

Choose **Fully constrain** to dimension all remaining freedom in the sketch, including construction geometry. The editor keeps the current geometry and existing relations. It adds editable sizes, angles and signed coordinates where needed. One undo removes the generated dimensions.

Blue vectors can still move or resize. Green vectors are fully constrained. Each connected path has one color. When an edit fails, the editor keeps the last valid sketch and highlights a conflicting set of relations in red. Inspect the highlighted cards to edit or remove a constraint, or press Escape to clear the warning.

Amber marks a **possibly redundant** constraint that removes no further freedom at this position. Click the warning count to step through these cards. A relation may still matter after other edits, so the editor leaves removal up to you.

In **Select** mode, hover over a constraint icon to highlight its references. Click it or focus it and press Enter to open its sidebar card. Uncheck **Constraint icons** to hide the symbols without changing any relations. Numeric dimensions keep their own labels.

Select a relation in **Dimensions & relations** to highlight its references. The first selection generally stays in place while the second adjusts, subject to existing constraints.

| Tool | What to select |
| --- | --- |
| Fix / Unfix | Click a handle to pin its position, or click the body or edge to lock the entire vector, including a connected path. Repeat with the same tool and target to release it. |
| Equal | Choose two straight edges for equal lengths, two circles or circular arcs for equal radii, or two ellipses for equal widths and heights. |
| Midpoint | Choose a point and a line or arc in either order. The midpoint lies halfway along the arc. |
| Concentric | Choose two circles, arcs or ellipses to share a center. Their sizes remain independent. |
| Collinear | Choose two straight edges to keep them on the same infinite line. |
| Symmetric | Choose a box centerline or a straight sketch edge as the axis, then two points or two matching edges. For ellipses use a box centerline. Select circle centers to mirror position alone, or select circumferences to link radii too. |
| Point on curve | Choose a point and a circle, ellipse or arc in either order. The point can slide along the curve and stays within the ends of an arc. |

### Drive a position, size or angle

Choose **Dimensions → X position** or **Y position** and click a point. These signed distances are relative to the box centerlines. Select a shape or its coordinate card to show the corresponding dimension on the canvas.

Under **Dimensions**, choose **Radius** or **Diameter** and click a circle or circular arc. Choose **Line angle** for the direction of a straight edge relative to positive X (−180° to 180°), or **Angle between lines** for two straight edges (0° to 180°). Connected edges use the interior angle at their shared vertex.

Edit the value in the sidebar and press Enter. Click the dimension on the drawing to find it again. The solver maintains these values through drags, other edits and model rebuilds. Choosing Radius on an existing diameter or vice versa converts the same dimension. Delete the dimension to free the size or angle.

For two matching holes, draw two circles and apply **Equal** to their rims. Set a **Diameter** on one rim. Choose **Symmetric**, click the vertical box centerline and then both center handles. Changing the diameter now resizes both holes, and moving either center updates the other.
