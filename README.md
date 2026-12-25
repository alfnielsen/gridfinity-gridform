# Gridform

Gridform is an open-source app for designing **Gridfinity base grids, boxes and custom inserts** in your browser. No CAD experience is required.

![Gridform showing a divided box labeled M3 SCREWS, with the feature timeline on the left and editable dimensions on the 3D model](docs/images/gridform-editor.png)

<p align="center">
  <br>
  <a href="https://alfnielsen.github.io/gridfinity-gridform/"><img src="docs/images/try-gridform.svg" alt="Try Gridform in your browser"></a>
  <br><br>
</p>

<p align="center">
  <a href="LICENSE"><img src="public/license-mit.svg" alt="License: MIT"></a>
  <a href="https://github.com/alfnielsen/gridfinity-gridform"><img src="public/github-repo.svg" alt="GitHub Repo stars"></a>
</p>

<!-- When the repository is public, replace public/github-repo.svg above with
https://img.shields.io/github/stars/alfnielsen/gridfinity-gridform?style=flat&logo=github&logoColor=white&label=Repo%20%E2%98%85&color=007ec6
-->

**Export options** — For 3D printing, choose **STL** for a single mesh, **3MF** for multicolor prints or **STEP** if your slicer accepts CAD solids. To take the design further, export a **SolidCraft** (`.sc`) file and edit the sketches, parameters and feature history in SolidCraft.

[Base grids](#base-grid-editor) · [Boxes](#box-editor) · [Cut-outs](#cut-out-editor) · [Layout](#layout) · [Sketches](#sketch-editor) · [Image calibration](#image-calibration) · [Library](#library) · [Make your first box](#make-your-first-box) · [Editor reference](#editor-reference) · [Run locally](#run-locally)

## Base grid editor

![Base grid editor showing a simple 3 × 2 open grid](docs/images/base-grid-editor.png)

[Compare grid sizes](#base-grids)

## Box editor

![Box editor showing a single-compartment 3 × 2 box with a teal stackable top edge and a full-width label tab](docs/images/box-editor.png)

[Customize the label tab](#label-tabs-and-lettering) · [Make the two-compartment screw organizer](#make-your-first-box)

## Cut-out editor

![Cut-out editor showing a hex bit organizer with 21 hexagonal pockets cut 8 mm deep](docs/images/cut-out-editor.png)

Open **Hex bit organizer** in the [Library](#library) to edit the sketch or change the pocket depth.

## Layout

![Layout editor showing a drawer with four split base grids, a six-compartment box stacked on a scoop bin and a divided box stacked on a deep bin](docs/images/layout-editor.jpg)

Choose **Layout** beside **Cut-out** to check how grids, boxes and inserts fit together before printing. Use **New layout** to try another arrangement. Switch between layouts using the name above the module list. Gridform saves them locally in your browser.

### Set up a drawer

1. Open **Surface** and choose **Drawer**. Click **W**, **D** or **H** to enter the inside width, depth and height in millimeters. Press Enter or click away to save. Press Escape to cancel. Choose **Table** for an open surface or **None** to hide the background.
2. Choose **Add module** and search by name or tag. You can use a standard module, a [Library](#library) template, a saved design or the current model. Each placement is an independent copy of the main body.
3. Add a **Base grid**. Expand its row and choose **Edit** to set **Columns** and **Rows**. Choose **Apply to layout**. The module list shows the cell count and the actual footprint, including outer offsets or box clearances. A warning appears if a module extends beyond the drawer.
4. Switch to **Top view** and drag the grid by a rail or an empty cell. It snaps flush to a nearby drawer edge or corner. **Lock** the grid once it fits.

### Rotate and stack boxes

![Top views of a 4 × 2 box turning 90° across a split grid and sliding onto two 2 × 2 boxes](docs/images/layout-rotation.svg)

To try the arrangement above, start with a **6 × 4** grid (252 × 168 mm) and [split it](#split-a-base-grid) after row **2**. Clear the suggested column cut so you get two **6 × 2** grids.

1. Place two **2 × 2** boxes along the left edge, one behind the other. Give both the same height and a **Stackable** top edge. Add a **4 × 2** box in the open space on the right.
2. Select the long box and click **↻ 90°** in the bottom toolbar or the rotate icon in its expanded row. It turns clockwise to **2 × 4** and snaps across the grid seam. Its footprint changes from 167.5 × 83.5 mm to 83.5 × 167.5 mm. The original model stays unchanged.
3. Drag the long box over the two square boxes. Release when the hint reads **On 2 boxes**. Expand the long box’s row to see which modules support it.

Every cell under a box needs an aligned grid socket or a level stackable rim. If you see **Occupied**, release to cancel the move. Check that the supports are visible, their cells line up and their tops are at the same height. A box can span several grids or several rims, but cannot mix the two.

Moving or rotating a support carries the modules above it. If a box bridges two supports, move it off the seam before moving either support separately. **Undo** reverses a move, rotation or split in one step.

### Inspect and edit a module

Click a module name to see its editing, rotation, duplication and removal controls. Four controls stay available when the row is collapsed.

| Control | Effect |
| --- | --- |
| **Lock** | Prevents moving or rotating the module, including through a support beneath it. |
| **Visible** | Shows or hides the module. A hidden module still occupies space. |
| **Wireframe** | Switches between a solid body and its edges. |
| **Transparent** | Lets you see through the body to check the fit underneath. |

Choose **Edit** to work on one module alone. Choose **Edit in place** to see the rest of the layout transparently. You can switch between these views without losing changes. The editor uses the model’s original axes, so a rotated 4 × 2 box still has four columns and two rows. Use **Fit model** for a close view or **Fit layout** for the whole arrangement.

In **Edit in place**, choose **Move**, drag the active module and choose **Done** to resume editing. **Apply to layout** saves the design and position together. If a module no longer fits, the editor warns you before moving it to free space. **Cancel** discards the edits. Export includes only the active module. Layout checks the model envelope and stacking profiles, so check custom protrusions and cut-outs before printing.

### Split a base grid

Expand an unlocked grid and choose **Split**. Select cuts after numbered columns or rows. The preview uses the grid’s original orientation, counting columns from the left and rows from the front. Check the sizes and quantities, then choose **Split grid**. Each piece becomes a separately editable module. Boxes can stay seated across the new seams.

Outer offsets and walls stay on the perimeter. Floor openings and hardware follow their cells. Each piece gets its own corner feet if enabled. Linked dimensions become fixed values. Split the grid before adding sketches or solid operations.

## Sketch editor

![Gridform sketch editor with two blue outlines over a reference drawing of ring spanners, image opacity controls on the left and arc dimensions on the right](docs/images/sketch-reference-image.png)

[Trace the spanners to make a tool insert](#from-a-reference-image-to-a-tool-insert)

## Image calibration

![The calibration line spans the two marks on the spanner drawing, with Known length set to 50 mm](docs/images/sketch-calibration.png)

[Set the scale of a reference image](#edit-a-sketch)

## Library

Browse **320 prebuilt models**, from divided boxes and tool holders to kitchen organizers. Download a model as is, or adjust the dimensions, pockets and labels in your own copy.

![Gridform Library showing 10 prebuilt models, including an AA battery holder, a divided bin, an adjustable wrench insert and a bench chisel rack](docs/images/gridform-library.png)

[Find a template and customize your own copy](#saved-models)

## What you can make

Gridfinity is a modular storage system. A base grid holds your boxes and inserts in place so you can rearrange a drawer without reprinting the whole organizer.

### Base grids

Choose **Base grid** and set **Columns** and **Rows**. Each cell measures 42 × 42 mm. The grids and boxes below use the same scale.

Turn on **Minimal filament** under **Grid dimensions** to thin the rails and cut curved diamond openings between cells. Adjust **Wall thickness** below the checkbox or in the **Minimal filament** timeline entry. The default 0.8 mm setting reduces the solid volume of the standard 3 × 2 open grid by about 57%. Actual filament savings depend on your slicer settings.

| 1 × 1 grid | 2 × 1 grid | 3 × 2 grid |
| :---: | :---: | :---: |
| ![Open base grid with one square cell](docs/images/base-grid-1x1.png) | ![Open base grid with two cells side by side](docs/images/base-grid-2x1.png) | ![Open base grid with three columns and two rows](docs/images/base-grid.png) |
| 42 × 42 mm | 84 × 42 mm | 126 × 84 mm |

### Boxes

Choose **Box** and set the footprint in cells. Increase **Height units** by 1U to add 7 mm. The heights below include the stacking rim.

| 1 × 1 box · 2U | 2 × 1 box · 3U | 3 × 2 box · 4U |
| :---: | :---: | :---: |
| ![Shallow square box with one open compartment](docs/images/box-1x1-2u.png) | ![Undivided rectangular box spanning two cells](docs/images/box-2x1-3u.png) | ![Deep, open box spanning all six cells of a three-by-two grid](docs/images/box-3x2-4u.png) |
| 17.8 mm tall | 24.8 mm tall | 31.8 mm tall |

A **3 × 2** grid fits one large box, three **2 × 1** boxes or six **1 × 1** boxes. You can also mix sizes by placing a **2 × 1** box beside a **1 × 1** box in each row.

### Adding features

| Grid with magnet pockets | Labeled box | Cut-out insert |
| --- | --- | --- |
| ![Three-by-two grid with four round magnet pockets in the floor of each cell](docs/images/grid-magnet-pockets.png) | ![Stackable box with a divider, label and hexagon pattern](docs/images/box.png) | ![Solid insert with nine round pockets in three sizes](docs/images/cut-out.png) |
| Choose **Add feature → Magnet pockets** to add a floor with four recesses per cell. | Sort small parts with dividers, label tabs and finger scoops. Add a window to see inside a stack. | Give each tool its own recess. Draw the shape directly or trace a photo scaled to a known measurement. |

### Base grid handles

Choose **Base grid → Add feature → Handle**. Attach a handle directly to the grid or raise it above an **Outer wall**. Use **Duplicate** to put a matching handle on the opposite side.

| Raised grips | Curled V | Curved pull |
| --- | --- | --- |
| ![A grid with low walls and rectangular grips on opposite sides](docs/images/grid-raised-grips.png) | ![A two-by-two grid with two hooks curling out from a V-shaped handle](docs/images/grid-curled-v.png) | ![A wide pull bending outward over the front edge of a grid](docs/images/grid-curved-pull.png) |
| Size the openings to fit your fingers. | Adjust the curl radius and arc angle at each tip. | Set the height and bend to clear the drawer front. |

### Box designs

These boxes all fit the same **3 × 2** space. Change the height, walls and dividers to suit the contents.

| Six compartments | Transparent sides | Labeled scoop box |
| --- | --- | --- |
| ![Three intersecting partitions divide a box into six compartments](docs/images/box-six-compartments.png) | ![A two-compartment box with clear front and right panels and a teal rim](docs/images/box-transparent-sides.png) | ![A box with a curved front floor and a contrasting label tab reading WASHERS](docs/images/box-washers.png) |
| Place two **Partitions** at 33% and 67%, then a cross divider at 50%. | Choose **Transparent window** on the front and right walls. | Pair a **Finger scoop** with a **Label tab** for small parts. |

For clear panels, export **3MF** and assign transparent filament to the named wall parts in your slicer. For a separate sheet of glass, choose **Window (glass)** to print guides for a slide-in pane.

### From a reference image to a tool insert

Start with a photo or drawing of your tools. For these ring spanners, trace just the outside edges. That gives each tool a continuous recess, even under the holes in the heads.

Download the [ring spanner drawing](docs/examples/ring-spanners.svg) to recreate the [sketch shown above](#sketch-editor).

1. Choose **Cut-out**, set **3 columns**, **2 rows** and **3 height units**, then choose **Add feature → New sketch** and click the top face.
2. Choose **Add reference image** and open the drawing. In **Calibrate image**, drag a line between the two scale marks, enter **50 mm** and choose **Apply scale**.
3. Adjust **Opacity** until you can see your lines over the image. Trace each spanner with two arcs for the heads and two straight lines for the handle. Close each outline.
4. Choose **Pocket cut**, set **Depth** to **8 mm** and select **Apply feature**. Only the closed outlines shape the insert. The image stays in the sketch.

Compare how **Pocket cut** and **Extrude** use the same sketch.

| Sketch only | Pocket cut · 8 mm | Extrude · 8 mm |
| --- | --- | --- |
| ![Two closed spanner outlines with the reference image hidden](docs/images/spanner-sketch.png) | ![A solid insert with two spanner-shaped recesses](docs/images/spanner-pocket-cut.png) | ![The same two profiles raised above the top face of the insert](docs/images/spanner-extrude.png) |
| Save the profiles for later. | Remove material below the face. | Add material above the face. |

## Features

- **[Plan a layout](#layout).** Size a drawer, split a base grid and try different box arrangements before printing.
- **Adjust the fit in 3D.** Drag a teal arrow or click a measurement to enter an exact value. Measure gaps and use a section view to check the inside.
- **Reuse a shape.** Draw one hole or slot, then repeat it in a row, a grid or a circle. Edit the original to update every copy.
- **Revisit earlier choices.** Change a feature or temporarily turn it off in the timeline. Gridform saves each preset and its history in your browser.
- **Export for printing.** Choose **STL** for a single mesh or **3MF** to assign different filaments to parts such as the rim, lettering and windows in your slicer.
- **Continue in CAD.** Choose **SolidCraft** for editable sketches and parameters or **STEP** for the finished solid.

## Make your first box

To recreate the [screw organizer shown at the top](#gridform), [open Gridform](https://alfnielsen.github.io/gridfinity-gridform/) and choose **New model → Box**.

1. Set **Columns** to **3**, **Rows** to **2** and **Height units** to **4**. Check **Model envelope** for the outside dimensions, including the stacking rim.
2. Choose **Add feature → Finger scoop** so small parts slide up the front wall. Then add a **Partition** and leave it at **50%** for two equal compartments.
3. Add a **Label tab**, type `M3 SCREWS` in **Label text** and press **Enter**. Choose **Barlow Bold** and set **Lettering** to **Colored**.
4. Add **Top edge** and enable **Color top edge** for a contrasting rim.
5. Choose **Export → 3MF**. Open the file in your slicer and assign filaments to the box, rim and lettering.

For a single-color print, choose **Engraved** lettering and export **STL**. A flush colored label disappears into the shelf when exported as a single mesh.

## Saved models

Gridform opens on **Home**. Choose **Home** or **Library** directly from the editor’s top bar. The Gridform logo and title also take you home. Click any section heading to collapse or expand it. On Home or Library, choose **Base grid**, **Box** or **Cut-out** in the top bar to start a blank model of that type. In the editor, these buttons switch between the current model’s presets.

Choose **Library** in the header to browse all saved models and templates, including models that have dropped out of Recent. Each group is sorted by name. Search matches any part of a name or tag, ignoring case. Pick a tag from **All tags** or click a tag on a card to match that whole tag. Click the selected tag again or choose **All tags** to clear it. Combine search with the tag, collection, type and size filters. The type is the model’s active preset when last saved, so a complex model can appear under **Base grid**, **Box** or **Cut-out**. Choose **All types** to remove the type filter.

If you saved designs on the former Preview site, open **Library → Archived models** in the same browser profile. This section appears only when there are archived designs. Select one to open a copy of its current revision. The original stays unchanged.

To move a design between devices or different sites, use **Export → JSON** and **Import**.

Filter by columns or rows independently, or choose both for an exact grid size. Selecting **3 columns** and **2 rows** shows cards marked **3 × 2** at any height. Choose **All columns** or **All rows** to clear that dimension.

Choose **All box designs** or **All base grid designs** for [50 boxes and 50 base grids](docs/boxes-and-grids.md). Each group has five collections of ten designs. The catalog lists overall dimensions, including spacers and handles. The four window boxes and the adjustable file guide bin include separate insert files. Supply any magnets, screws and feet your grid uses.

Select **All tool holders** for [100 tool holders with dimensions and fit notes](docs/tool-holders.md). Narrow the list to a collection such as **Pliers and cutters**, **Measuring tools** or **Bicycle repair**. Open a template and adjust its named sketches and pocket depths to fit your tools. The catalog gives the overall height of each empty holder, including raised features above the base.

Use **All collections** to explore [100 practical templates](docs/gridfinity-model-ideas.md) in ten collections, from charging accessories to kitchen organizers. Open a template to edit its features.

Search for `extra-parts` to find the 28 templates with removable components. The part count opens the editable project. The download icon beside it still downloads the original accessory STLs and fitting instructions.

**Recent** shows the last 10 distinct models opened or saved in this browser, most recent first. Until you have local models, it suggests the latest additions to the library. Reopening a saved model restores its undo history.

Once the 3D view is ready, Gridform saves a thumbnail in this browser for **Recent**, **Library** and the **Saved models** dropdown. Older models get a thumbnail when you reopen them. Zooming, rotating and selecting features leave the thumbnail unchanged.

**Custom**, **Base grids**, **Boxes** and **Complex models** contain templates. Choosing a template opens a separate editable copy. Use the search field to filter by name or tag, **Import** to open a file, or **New model** to start with the default base grid.

Click the name above **Feature timeline** to rename the current model. Press **Enter** or click away to save the name. Press **Escape** to cancel. Each model keeps its own Base grid, Box and Cut-out presets and undo history.

- **New** starts a blank model with the selected base type. Gridform suggests the first available number for each type, starting with **Base Grid 1**, **Box 1** or **Cut-out 1**. The default name follows the selected type until you give the model a custom name.
- **Save** keeps the model immediately. Naming it or making the first edit also saves it. Gridform automatically saves subsequent changes.
- **Tags** opens the tag editor. Type a tag and press **Enter** or choose **Add**. Spaces and punctuation are part of the tag. Click a tag’s × to remove it. Choose **Save tags** to apply your changes to this model. Opening a template gives you a copy with its own tags.
- **Save As** suggests a new name. Accept it or enter another unused name, then choose **Save copy**. The copy opens with its own copy of the tags, all three presets from the current revision and a fresh undo history. The original keeps its name, settings and history.
- **Open saved models** (the arrow beside the name) lists the models saved in this browser. The check mark identifies the current model.
- **Export → JSON** in the top toolbar downloads the current model as editable [JSON](#model-json-format). **Import** opens a JSON file as a separate model with fresh undo history. If a name is taken, Gridform adds a number such as `Drawer tray (2)`.
- **Delete** (the trash icon) asks for confirmation before removing the current model and its history. Export a copy first if you might need it again.

The library belongs to this site in this browser profile. Gridform stores snapshots in `localStorage` and undo history in IndexedDB. If a model is too large for a snapshot, Gridform keeps its name, type and dimensions in the list and loads its data from IndexedDB. Clearing site data removes local models. Use JSON files to back them up or move them to another device.

## Working with multiple parts

Open a multipart project to see **All parts** side by side, with a size for each solid. Click a solid in 3D or choose its name in the sidebar. Use the part selector above the timeline to switch between pieces or return to **All parts**. The layout shows one of each design. Check the original fitting notes for print quantities and assembly.

Choose **+ Add part** to create a plate, tray, cup, collar, axle, carousel, base grid, box or cut-out. Use the pencil beside the selected part to duplicate it, rename an extra part or remove it. The main body always stays in the project. Each part has its own dimensions and features. You can edit an accessory’s dimensions and openings or use **Add feature** to sketch and modify it. Check the fit after resizing because the mating part keeps its dimensions.

Undo, autosave, **Save As** and **Export → JSON** cover the whole project. **Export → ZIP** builds a separate STL for every current part, including the main body. Select one part for STL or 3MF. Solids also support STEP. SolidCraft export is available for base grids, boxes and cut-outs.

### Importing STEP, STL and 3MF

In the editor, choose **Import** or **+ Add part → Import STEP, STL or 3MF**. The parts join the current project in one undoable edit. From the start page, **Import** creates a new project with the default base grid and the imported parts. JSON still opens a separate Gridform project.

- **STEP** (.step or .stp) adds a part per solid. You can sketch on its faces and add features. The original CAD history and constraints are unavailable.
- **STL** accepts binary and ASCII files in millimeters. Named solid sections in an ASCII file become separate parts.
- **3MF** adds each mesh instance in the build, including nested components, with its placement, units and supported object colors. Slicer settings, textures and per-triangle paint are omitted.

Select an imported part to adjust its placement. **Scale** and **Rotation** act around the file origin, followed by **Position** in millimeters. **Center on bed** centers the part in X and Y and places its lowest point at Z = 0. **Reset** restores the imported coordinates. The spaced **All parts** layout only affects the view.

Turn on **Show main body** to align a part against a translucent copy of the main body. **Subtract** removes the overlapping volume from a copy of the main body. **Join** combines touching parts. Both create an independent result and preserve both originals. With a mesh, the result is a mesh and the operation requires closed, consistently oriented geometry. Select the result to export it separately.

## Editor reference

Expand a topic for detailed controls, dimensions and examples.

<details>
<summary><strong>Design a module and adjust dimensions</strong></summary>

The **Feature timeline** runs down the left sidebar, or below the viewport on phones. A new design starts with the base open for editing grid dimensions and height. Choose **Add feature** to pick another feature. Select a row to expand its settings and collapse the previous row. Select the open row again to collapse it. Scroll the list vertically to reach more features.

Select a feature to see its editable dimensions in teal on the model. Drag along an arrow, hold **Shift** for finer adjustments, or click a value and type a measurement. **Enter** accepts the value and **Escape** cancels. Grid counts and height units stay whole. Editing the height of a full-height partition switches it to a custom height. Gray dimensions show reference measurements. **Toggle dimensions** shows or hides both sets.

A valid drag adds one undo step. An invalid build restores the previous value. Cuts, extrusions, fillets and chamfers preview after a short pause and stay in the feature editor until you choose **Apply feature** or **Cancel**.

On Base grid, choose **Add feature → Outer offset** for drawer clearance. On Box and Cut-out, add **Top edge** to customize rim style, color and surface offset, or **Box walls** for the standard wall thickness. Add individual walls and partitions separately. Choose **Suppress** to keep an entry and temporarily disable it, **Enable** to restore its settings, or **Delete** to remove it from the timeline.

- **Base grid** uses a 42 mm pitch and a 4.65 mm socket profile. Set each drawer offset independently or link all four. Edge-only offsets retain a perimeter with corner bridges so the plate stays connected.
- **Box** has a 0.5 mm footprint clearance, one tapered foot per cell, and a 7 mm height increment. It starts with a stackable rim and a floor 6.8 mm above the print bed.
- **Cut-out** starts with a flat, solid insert on the same feet.

On Box and Cut-out, choose **Add feature → Magnet pockets** and pick **1–9 pockets per foot**. The same pattern repeats on every foot. Odd counts include the center, so choose an even count for a centered bottom recess. The default four corners match the standard 26 mm square. Select **Bottom** in the camera menu to see the layout.

Set **Diameter** (1–8.6 mm) and **Pocket depth** (0.2–6 mm). The defaults are 6.5 mm across and 2.4 mm deep. With two or more pockets, **Center pitch** sets the distance between outer centers along each axis. Match this value to the base grid. For example, nine pockets at 26 mm pitch are 13 mm apart within each row. A single pocket stays centered.

Choose **Add feature → Screw holes** and pick **1–9 holes per foot** using the same patterns as magnet pockets. The count, **Diameter**, **Hole depth** and **Center pitch** are independent of the magnet settings. The default is four corner holes, 3 mm across and 6 mm deep on a 26 mm square. A single hole stays centered and hides the pitch control. Depth starts at the underside of the foot. A 6 mm screw hole extends 3.6 mm past a 2.4 mm magnet pocket at the same center.

Use the same pattern and pitch for both features to align all their centers. For a centered bottom recess, choose even counts for both. Leave at least 0.5 mm between separate holes and around the edge of each foot.

</details>

<details>
<summary><strong>Base grids, handles and hardware</strong></summary>

Choose **Base grid**, then **Add feature** in the timeline. Select a timeline entry to edit, suppress, enable, duplicate or delete it. Changes are saved with the grid and support Undo and Redo.

- **Outer offset** extends the grid on one or more sides. Choose **Linked** to use the left offset for all four sides.
- **Minimal filament** accepts a **Wall thickness** of 0.4–1.6 mm per cell side. Shared straight rails are twice that thick. Each curved diamond follows the four surrounding socket corners at the chosen thickness, measured horizontally at each layer. Exposed edge junctions get matching half diamonds. These cuts go through any added floor. Outer offsets use edge-only fill while the feature is active. Suppress it to restore the previous fill and full rails.
- **Floor** adds a solid layer below the sockets. Adjust thickness and bottom chamfer, include the outer offsets, or give the floor a separate 3MF color. Under **Cell coverage**, click individual cells to leave their sockets open. Selections stay relative to the front left as you resize the grid. Suppress the floor to restore the original open grid.
- **Outer wall** raises a rim above the socket tops. Select any combination of sides and set the height, thickness and outside corner radius. The wall adds its thickness to the footprint on each selected side. Check **Model envelope** against the available drawer space.
  - Select all four sides and enable **Stackable wall** to stack walled grids. The bottom 4.75 mm of the outer wall tapers like a box, flush with the grid or its floor. The profile follows the outer offsets and adds no height. This turns on **Corner layer holder** and sets **Holder fit** to **Stackable wall**. Match the outside dimensions and corner radius on both grids. This profile and the separate **Stackable bottom** rails replace each other. With **Minimal filament**, the outside edges retain a narrow strip of material to support the taper.
  - For straight walls on the lowest grid, enable only **Corner layer holder** and set **Holder fit** to **Stackable wall**. On the top grid, you can turn off **Corner layer holder** and keep the taper. Printed feet project below the grid and prevent snapping into the holders.
  - Enable **Corner layer holder** to support another grid where two selected walls meet. Select all four sides for four supports and snapping in Layout.
  - Set **Holder fit** to **Flat base grid** to drop a plain grid into the corners. Match the outside dimensions shown in the editor, including any outer offsets. The straight lips leave 0.25 mm clearance per side. Use an upper grid without walls, printed feet or stacking rails.
  - Keep **Stackable bottom** (default) for tapered rails. Leave the lower grid’s offsets at zero for rails with the same cell count. A plain grid can also rest on top of these holders.
  - **Holder height** sets the rise above the wall (4.8–200 mm, default 9.8 mm). All three fits have a ledge 3.8 mm below the top, so a matching grid sits 6 mm above the wall at the default height. Check the overhang in your slicer when using short holders.
  - **Corner reach** measures the extension from each inside corner along the wall. The default is 12 mm. The inner ends of each upper ledge taper at 45° with equal reaches. Click **Linked** to adjust the front, back, left and right walls independently. The diagonal follows both reach values. Both ends of a wall share its setting. The editor keeps at least 1 mm between opposing holders.
- **Stackable bottom** adds a 4.75 mm tapered box profile under the outer sockets, with or without a floor. Outer offsets stay clear. Choose a **Rail layout** to match the layer below.
  - **Box-fitting** (default) adds four L-shaped corners and a section centered on every 42 mm cell along each outer edge. Set **Section length** from 2 to 32 mm (default 14 mm). At 18 mm the end sections meet the corner feet. The gaps between cells stay clear for neighboring box walls.
  - **Full edges** runs continuously around the perimeter for one stackable box spanning the entire grid.
  - **Corners only** keeps just the four L-shaped feet. Check bridging and supports in your slicer, especially on wider grids.
- **Handle** adds a grip on the grid edge or above a wall. Choose a style and adjust the dimensions in the panel or viewport. Width and center offset fit the available space automatically. Check bridging and support settings in your slicer.
  - **Match wall thickness** starts on for new handles with adjustable thickness. The thickness follows the active wall on the chosen side, within the profile’s limits. Turn matching off to set it separately. The manual value also applies when that side has no wall. Base thickness stays independent.
  - **Curve out** adds a circular bend at the grid or wall top. Set the inside **Bend radius** and **Bend angle** from 0° (upright) to 90° (horizontal). The opening and stem dimensions follow the tilted handle. On a finger opening, the wall bends above the slot. The Curved pull uses its own bend at the tip.
  - **Top tab** adds a horizontal ledge, 12 mm long by default. Its top stays flush with the highest point of the handle, even when bent. Increasing tab thickness lowers the underside. The ledge stops where the top corners start to round. The Curled V gets a separate tab on each arm to keep the center open. Leave **Curve out** off for a reverse L, or enable both for a level tab on a curved handle.
  - **Match handle thickness** links the tab to the handle by default, including changes from **Match wall thickness**. For a solid O or finger opening, the tab follows the depth of the disc or wall. Turn matching off to edit **Tab thickness** independently.
  - **Fillet** rounds the front and back edges of each raised handle, including the edges inside openings. New handles start at 1 mm. Set it to 0 for sharp edges. The maximum adapts to the handle and supporting wall.
  - **Raised grip** has a rectangular opening. **Handle thickness** sets the width of the sides and the thickness of the top bar. **Base thickness** sets the distance from the grid or wall top to the bottom of the opening. Both default to 4 mm.
  - **T profile** centers one upright under a wide bar. Set the stem width and height independently of the bar width and thickness. Stem height starts at the grid or wall top. Set **Bar radius** to 0 for square ends.
  - **V profile** forms a closed, downward-pointing triangle. **V thickness** sets all three sides. Adjust **V width** and **V height** to change the shape of the opening.
  - **Curled V** has two open arms that curl outward and down. **Arc angle** sets how far each tip wraps from the point where its straight arm starts to bend. New handles default to a half-circle (180°). Set **Curl radius** for the space under each hook. The angle limit adapts to keep the ends clear. Short arcs can end before the full V width or height. The two V styles remember their own width and height.
  - **O ring** and **Solid O** share the same outside diameter. Choose **O ring** for a circular opening with adjustable ring thickness or **Solid O** for a filled disc.
  - **Curved pull** bends away from the selected side. **Straight height** measures from the grid or wall top to the start of the bend. **Bend radius** sets the inside radius. **Bend angle** ranges from 0° (straight up) through 90° (outward) to 180° (downward). The default 12 mm radius and 90° bend project 18 mm from the grid edge with a 4 mm thick pull. **Fillet** rounds the side edges.
  - **Finger opening** cuts through a wall. It stays inactive until the chosen side has a wall at least 12 mm tall.

Use **Duplicate** on a handle to place a second one on the opposite side, or another available side. The grid supports one active handle per side and one active configuration of each other feature. Additional copies start suppressed. Enabling an alternate copy suppresses the previous version. **Delete** removes the feature from the timeline.

### Base grid hardware

Adding hardware to an open grid also adds an editable 3.2 mm floor. If the current floor is too thin, the feature library shows the thickness it will use. Undo reverses both changes together. Suppressing or deleting the floor pauses its hardware. Removing hardware leaves the floor in place.

- **Magnet pockets** cut into the top of the floor. Choose **1–9 pockets per cell** to match the count per foot on Box or Cut-out. One pocket sits at the center. For two pockets, choose ↗ to match the box or ↘ for the opposite diagonal. Set **Center pitch** to the same value as the box feet. The default is four corner pockets on a 26 mm square, 6.5 mm across and 2.4 mm deep.
- Under **Mounting holes**, choose **Single hole** to position one hole using X and Y offsets from each cell center. Choose **Corner tabs** to open the center and keep four rounded supports. Both layouts accept M3, M4 and M5 presets, custom dimensions and a choice of straight holes, 90° countersinks or cylindrical counterbores.
- **Rubber feet** makes recesses for adhesive pads or adds printed feet. Choose **Bottom** in the camera menu to see the underside. Four-corner placement measures the inset from the grid edges before outer offsets. Other placements use one foot per selected cell with editable X and Y offsets. Printed feet export as a separate 3MF part for material assignment. Check the raised underside for support in your slicer.

Under **Placement**, choose every cell, corners or **Pick cells**. Open sockets are skipped. Magnet pockets and rubber feet also skip cells with tabs. The editor checks for 0.5 mm clearance between features and reserves 0.8 mm below blind cuts. Use the floor adjustment button if you increase a cut depth and need more material. Check the final dimensions and fit against your hardware before printing.

![Open 3 × 2 base grid with four rounded mounting tabs and recessed through holes per cell](docs/images/grid-corner-tabs.png)

To make this grid, choose **Add feature → Mounting holes → Corner tabs**. Each tab has a 3.4 mm through hole with a 6.5 mm counterbore 2.4 mm deep. The holes are 26 mm apart. Larger heads move the holes closer together to clear the socket walls.

</details>

<details>
<summary><strong>Box walls, cut-outs, labels, partitions and windows</strong></summary>

Under **Box walls**, **Standard wall thickness** is shared by Box and Cut-out. The default is 1.25 mm. Choose 0.65–2.6 mm to adjust the shell, partition, transparent panes, tab top, ribs and transparent bottom together. The foot profile, stacking seat and 0.6 mm crown stay fixed.

Both box presets offer **Flat** and **Stackable** top edges. Set **Surface offset** to lower the interior surface from the nominal height and leave a perimeter wall. For example, a 3U box with a 4 mm offset has its surface at 17 mm. Its flat border tops out at 21 mm, or its stackable rim at 24.8 mm. The offset is limited to preserve a 6.8 mm base. The stacking socket uses the trimmed 3.8 mm profile. [Gridfinity stacking dimensions](https://gridfinity-docs.securedev.codes/reference/specification.html#stacking-lip)

### Label tabs and lettering

Add **Label tab** and choose **Fixed shelf** for a rear shelf below the stacking seat. On flush or shallow inserts, a small relief exposes the shelf. **Tab width** can cover the whole box, the left half or the right half. The text and its padding stay inside the selected area.

**Tab support** defaults to **Full width**, a wedge under the selected area. Choose **Center rib** for a single rib beneath the shelf. A half tab covers the entire center rib. Enable **Side wall ribs** to support the shelf along the side walls it touches. A rear cut-out, glass slot or through pattern extends the center rib to the floor. Check the bridge paths across the rib in your slicer before printing.

Choose **Clip-in** for a separate, full-width label that drops in from above. Under **Hook sides**, choose **Left only** or **Right only** for an L-shaped label, or **Both sides** for a U-shaped label. Each hook has a matching opening in the box wall. Press the hooks inward through the openings to release the label.

Under **Tab support**, **None** leaves the span between the two end rests open. Choose **Center rib** for extra support in the middle or **Full tab** for a shelf between the hooks. Turn off **Show insert** to inspect the supports and openings. Use a box at least 2 units high with both side walls and a continuous back wall. Start with 0.2 mm clearance per side and test the fit before printing replacements. The short hooks on a 2U box have less room to flex. **Export → ZIP** includes separate box and label STLs.

Choose **Removable** for a separate label with a vertical tongue that slides into a slot inside the back wall. Use a box at least 2 units high with a continuous back wall. **Holder width** defaults to **Full width**. A narrower slot stays centered in the holder.

Use **Add label** to place several inserts side by side. Each row sets the text and width for one insert and its own slot, ordered from left to right. The inserts share the same angle, height and lettering style. Turn off **Show inserts** to inspect the empty slots.

Enter either the label width or the slot width in millimeters. The difference is the clearance on both ends. With the default 0.2 mm per side, a 20 mm slot takes a 19.6 mm label. Clear a width to share the remaining space automatically, or choose **Auto widths** to divide the space evenly. Slots are at least 5 mm wide with at least 1 mm of material between them.

Set **Face angle** from 0° (facing up) to 75° (facing forward) and **Face height** from 4 to 18 mm along the slope. The defaults are 45° and 8 mm. The slot stays the same size. Gridform limits the face height to clear the floor and shows the fitted dimensions. Check clearance around partitions and shallow inserts before fitting a larger label to an existing print.

Start with **Clearance per side** at 0.2 mm. This leaves a 1.6 mm slot for the 1.2 mm tongue. Test the fit on a small print before printing a batch. Keep engraving and inlay depth below 1.2 mm. Raised lettering can extend up to 1.2 mm from the face.

Use **Export → ZIP** for the box STL and one STL per label. For replacement labels, choose **Label insert** or **All … inserts** in STL, 3MF or STEP. Choose **3MF** with **Colored** lettering for flush, contrasting text. Engraved and colored labels export face down for printing. Check the tongue for overhangs at steep angles. Raised labels stand on one end and may need a brim. STEP keeps each insert in its fitted position. The box exports, including SolidCraft, contain the empty slots.

Leave **Label text** empty for a blank tab, or enter a line of text and press Enter. Choose Barlow or IBM Plex Mono in regular or bold under **Font**. Existing labels use Barlow. **Font size** sets the letter size in millimeters. **Text height** sets the Z depth for engraved lettering or the Z height for raised lettering.

Choose **Colored** for a flush, two-material label. **Inlay depth** sets how far the letters extend into the shelf. For colored or raised lettering, use **Text color** to choose **Box color**, **Transparent** or **Custom color**. Colored lettering defaults to a custom color and raised lettering defaults to the box color.

Choose left, center, or right alignment across the shelf. **Text padding** adds space in millimeters inside the safe area on each side. Increase **Left** to move a left-aligned label inward. **Center** positions the text between the padded edges. Leading and trailing spaces also count toward the text width. On stackable boxes, the shelf lowers to keep raised lettering below the stacking seat.

### Partitions

Add **Partition** as many times as needed on Box or Cut-out. The first divider starts at 50%. Additional dividers go in the widest available gap on their axis. **Duplicate** keeps the direction and height settings. In the top view, the front is at the bottom and the selected divider is orange. Click a divider to edit it.

Choose **Front to back** or **Left to right** and set the position from the left or front between 10% and 90% of the usable span. Crossing dividers join automatically. If parallel dividers overlap, the panel offers a free position when there is room. Under **Wall height**, choose **Full height** to reach the nominal top, **Custom** to enter a height above the inside floor, or **Match tab underside** to follow the underside of the tab at its front edge. The matched height updates when the floor, shelf thickness or raised lettering changes. Set a positive **Surface offset** to use a partition on a flush insert.

### Finger scoops

On Box and Cut-out, choose **Add feature → Finger scoop** to round the inside front corner. A new Cut-out starts with a flush surface. Add **Top edge** and increase **Surface offset** to make room for the curve. The scoop grows with the offset up to a 14 mm radius.

### Bottom recesses

**Bottom recess** cuts a rounded rectangle upward into each foot. It defaults to 16 × 16 mm. Use the **Bottom** camera view to see it. **Match side cuts** takes width from a front or back window and length from a left or right window. Select the source for each dimension or choose **Manual**. The cut follows the visible opening and its offset within the limits of each foot. Leave room around magnet pockets and screw holes.

**Match Finger Scoop** trims the front row of openings where the scoop meets the flat floor. Each back edge stays fixed. Openings that already clear the scoop and all other rows keep their full length. You can combine this with **Match side cuts**. Disabling the scoop restores the full openings.

Choose **Box color**, **Transparent** or **Custom color** for the recess ceiling. A transparent ceiling matches the standard wall thickness. Other materials allow manual depth.

For **Transparent**, set **Body overlap (mm)** to control how far the panel extends past each edge of the opening, including the rounded corners. A 16 × 16 mm opening with 2 mm of overlap takes a 20 × 20 mm panel. Enter 0 to remove the ledge. The maximum depends on the space inside the foot and around mounting holes. By default, overlap follows the wall thickness. After entering a value, choose **Match overlap to wall thickness** to restore that behavior.

**Bottom support** leaves box-colored ribs from the print bed to the underside of the ceiling. Choose **None**, **Cross**, **Vertical** (front to back) or **Horizontal** (left to right). Use 3MF to assign clear or colored filament to the separate **Recess ceiling** part.

### Open ends, wall patterns, cut-outs and windows

Choose **Add feature** and select **Front wall**, **Right wall**, **Back wall** or **Left wall**. The same side buttons appear under **Box walls**. Each side starts plain and has its own timeline entry. Suppress, rename or delete one side without affecting the others. **Duplicate** copies its settings to the opposite side if free, then another unused side. When all four sides are present the copy starts suppressed on the original side.

Select a wall in the timeline and set **Wall feature** to **Open-ended** to remove the whole side down to the inside floor. The neighboring walls end where the rounded floor corners begin. Leave them square or enable **Round adjacent corners** and set **Corner radius** in millimeters. The radius applies to the exposed upper corners of both neighboring walls. Dividers keep square ends. For a tray with a level rim, choose **Flat** under **Top edge**.

Opening the front temporarily hides the finger scoop. Opening the back temporarily hides the label tab. Returning the wall to **Plain** restores those features. On a flush insert, increase **Surface offset** under **Top edge** to give the walls height.

**Pattern** fits staggered rows of hexagons or diamonds up to the top edge, with the last row opening into the rim. Choose **Small**, **Medium**, or **Large** and either engrave the symbols 0.4 mm deep or cut through the full wall and stacking lip. Where a solid insert, shallow floor, or label shelf backs the pattern, a narrow channel gives the through-holes an exit.

**Cut-out** opens the wall through the rim, without a pane or guides. **Horizontal offset** moves it from the center of the usable span. Facing the wall from outside, enter a negative distance for left or a positive distance for right. If the opening fills the available width, reduce **Width at rim** first.

Under **Vertical position**, choose **Full depth** to reach the inside floor, **Depth from rim** to measure down from the top, or **Bottom offset** to leave a fixed sill above the floor as the box height changes. On a flush insert, the bottom reference is the shoulder above the feet. You can also drag the position handles in the preview.

Choose **Straight** for vertical sides or **Angled** to narrow the opening toward the bottom. The angle is measured from vertical on each side. **Width at rim** includes both top arcs. Set the top and bottom arc radii independently, with 0 for a sharp corner. The editor fits the angle and radii to the available space and shows the remaining flat width at the bottom.

For **Window (glass)**, set the pane width and glass thickness. On stackable boxes, the side guides follow the rim’s stepped and tapered cross section. The editor uses the glass thickness to calculate a rectangular pane height that clears the stacking socket. On flat boxes, the recommended pane height is flush with the top. Slide the glass down through the rim into the side guides until it reaches the bottom stop. The slot allows 0.2 mm clearance at each side and face.

**Transparent window** matches the standard wall thickness. A 45° bevel reduces the inner top edge to the 0.6 mm crown, clearing the stacking socket. Export 3MF and assign transparent filament to the named wall part. STL combines the pane and frame. Saved transparent windows use this profile when reopened.

Windows use the full available height by default. Enable **Custom pane height** on an individual wall to enter a height in millimeters or drag the height handle. For a transparent window, choose **Bottom** under **Keep edge fixed** to leave solid wall above the pane, or **Top** to raise the sill and keep the pane flush with the rim. Shorter slide-in glass always raises the bottom stop so the guides stay open at the top. Turn off **Custom pane height** to return to full height.

For solid wall above and below a transparent window, shorten the pane and set **Vertical offset (mm)**. The offset moves the pane up from **Bottom** or down from **Top**. It defaults to zero. For equal borders, enter half the maximum offset. For example, an 8 mm pane in an 18 mm opening leaves 5 mm on each side with a 5 mm offset.

With **Finger scoop** enabled on Box or Cut-out, select the front window and turn on **Start above finger scoop**. The scoop then runs across the entire front. **Gap above scoop** leaves extra solid wall between the curve and the pane or glass guide. The glass cut height updates with the guide position.

</details>

<details>
<summary><strong>Sketches, reference images and constraints</strong></summary>

In **Base grid**, **Box** or **Cut-out**, choose **Add feature → New sketch** and click a face. Draw a profile and choose **Pocket cut** to remove material, **Extrude** to add it, or **Sketch only** to save the drawing for later. On an open grid, add a **Floor** first if you want to sketch inside a socket. The centerlines cross at the module center projected onto the selected plane. Curved faces use a tangent plane at the picked point.

In the sketch editor, place a rectangle or ellipse with opposite corners. Place a circle or regular polygon with a center and perimeter point. Each **Line** takes two clicks, one at each end. For **Arc**, click the start, a point on the curve, then the end. Each edge stays separately editable. Snap endpoints together in any order to form a closed outline. The enclosed area shades in when it is ready for **Pocket cut** or **Extrude**. Open edges stay unfilled.

Use **Polyline** to draw a connected path as one vector. After the first segment, switch between **Add arc** and **Add line** below the drawing. Choose **Close path** to finish with a straight closing segment.

Choose **Trim** (scissors) and hover over a line, arc or circle. Click to remove the red section between intersections or from an intersection to a free end. A circle needs two distinct intersections. For a semicircle, draw a line through the circle’s center, trim one half of the circle, then trim both overhanging ends of the line. The closed profile shades in. Press **Esc** or choose **Done** to finish. Each click can be undone separately, including any constraints removed with the section.

Choose **Extend** beside **Trim** and hover near the end of an individual line or arc. The green preview follows the line’s direction or the arc’s curvature to the first intersection with another line, arc or circle. Click to extend and attach the endpoint. If the other edge overhangs the joint, use **Trim** to remove the excess. Press **Esc** or choose **Done** to finish.

Select a text shape and choose **Font** to set its typeface independently. Sketch text uses the same four choices as the label tab and defaults to Barlow. **Alignment** places the start, center, or end of the text at the shape’s anchor on its baseline. Each shape defaults to left alignment.

Select a vector to edit its anchor and dimensions. Connected segments share endpoints. Lines support length and angle, horizontal, or vertical constraints. Arcs support radius, start angle, and sweep. Dimension changes take effect on Enter or when the field loses focus.

Apply a cut or extrusion, or save the sketch for a later feature. Select a face created by an earlier operation to make a nested sketch. To finish edges, choose **Add feature**, select **Fillet** or **Chamfer**, and click one or more edges. The preview updates as you select edges and adjust the size. Click a timeline entry to edit it. For cuts, extrusions, fillets and chamfers, choose **Apply feature** to commit edits or **Cancel** to discard them. If a geometric operation fails, the viewport displays the error and geometry exports stay disabled until the design rebuilds.

### Angle a pocket

Set the angles when creating a **Pocket cut** or edit the cut in the timeline. Hover over the **?** beside a setting or focus it with Tab to see a diagram. Click or tap the **?** to keep it open. Press Escape or tap outside to close it.

**Depth** measures perpendicular to the sketch plane at the center of the displaced profile. Multiple outlines share one floor plane, centered on their combined bounds.

- **Floor angle** tilts the bottom independently of the walls. Use 0° for a flat bottom. Positive angles slope down along **Floor direction**, and negative angles slope up.
- **Cut angle** is measured from the sketch plane. A 90° cut goes straight in. At 45°, a 10 mm depth shifts the floor center 10 mm along **Cut direction**. Both direction fields use the sketch axes, with 0° along +X and 90° along +Y.
- **Clear above floor** appears for angled cuts. Enable it to open the entire cut straight back to the surface, including the space above the sloping wall. Leave it off to keep the overhang.

Use **STEP**, **STL** or **3MF** for the finished geometry and **JSON** to keep the settings editable. Native **SolidCraft** export cannot represent angled pockets.

### Edit a sketch

Open a sketch row to see its outline on the model. Choose **Edit sketch** to replace the 3D view with the sketch editor. The timeline stays visible with **Constraint icons**, **Auto constraints** and **Snap 1 mm** in the open sketch row. Finish or close the sketch to switch features. In the open sketch row, choose **Save sketch** or **Apply feature** to return to the 3D view with your changes. **Close sketch** discards the current edits.

To trace a photo or drawing, choose **Add reference image** in the open sketch row. The image fits the face at 50% opacity. Drag **Opacity** from 0% to 100% while drawing. Under **Size & position**, set the width and center coordinates in millimeters or choose **Fit to face** to reset them. The image keeps its proportions. Turn off **Snap 1 mm** for finer tracing.

Choose **Move image** and drag the image on the sketch. **Center X** and **Center Y** update as you drag. The image keeps its scale and your vectors stay in place. Each drag is one undoable move. Choose **Done** or another drawing tool when finished.

Open **Rotate & flip** to enter an image rotation in degrees, turn the image 90° left or right, or flip it horizontally or vertically. Positive angles rotate counterclockwise around the image center. The image keeps its scale, and **Fit to face** accounts for the rotation.

Choose **Calibrate image** to show the full image beside the timeline. The reference line starts 15% down from the top and spans 70% of the image width. Drag the line between its endpoints to move it without changing its length or angle. Drag either endpoint to adjust it, or drag elsewhere on the image to draw a new line. The length follows the current scale until you enter a known distance in millimeters. You can then fine-tune the endpoints without changing that distance.

To straighten a photo, draw the reference line along a slanted edge. At the top, under **Align image to line**, choose **Horizontal** or **Vertical**. The image and line turn together using the shortest rotation. Choose **Apply scale** to keep the result. You can also align to a saved line under **Rotate & flip**.

To change the line alone, use the lower **Horizontal** (0°) or **Vertical** (90°) buttons, or enter an **Angle** in degrees counterclockwise from horizontal. This locks the direction when you drag an endpoint or redraw the line. Click the lock to return to free dragging. Rotating keeps the measured span whenever it fits within the image. If the span is too long, the line shortens to fit. A known length you entered stays unchanged.

For precise placement, scroll over a detail to zoom or use **+** and **−**. Hold Space and drag, drag with the middle or right mouse button, or toggle **Pan** using the hand icon. On touchscreens, pinch to zoom and drag with two fingers to pan. **Fit image** restores the full view and exits Pan. These controls leave the measurement unchanged.

Choose **Apply scale** to resize the image around its center and remember the line for the next calibration. The sketch keeps its original image opacity and vectors. Escape leaves the measurement in place. Choose **Cancel** to return without saving the measurement.

See the [50 mm calibration example](#image-calibration).

Each sketch can store one reference image locally. Choose **Sketch only** to save it before drawing. You can replace or remove the image without changing your vectors. Only sketch geometry contributes to the 3D model and SolidCraft, STEP, STL or 3MF exports. Editable Gridform JSON files include reference images.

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
| Circular pattern | Set a center relative to the module center and a sweep. A full turn spaces copies around the circle. A partial turn includes both endpoints. Negative sweeps go clockwise. Enable **Rotate shapes** to turn the profiles too. Text and ellipses stay upright. |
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

Use `binWidth`, `binDepth`, `binHeight` and `gridPitch` to follow the bin dimensions on rebuild. For example, use `-binWidth / 4` and `binWidth / 4` for the X positions of the outer holes in an evenly spaced row. For Box and Cut-out, height includes any stacking lip. For Base grid, width and depth follow the cell count before outer offsets, and height is the socket height.

Names are case-sensitive. Expressions support parentheses, `+`, `-`, `*`, `/`, `^`, `pi`, `sqrt`, `abs`, `round`, `sin`, `cos` and `tan`. Trigonometric arguments are degrees. Numeric literals may include `mm`, `deg` or `°`. Calculations use scalar values and do not check unit compatibility.

Replace a formula with a number to edit that dimension directly again. When renaming or deleting a variable or dimension, update its references in the same table. Unresolved names, circular dependencies and conflicting changes leave the last valid sketch intact.

### Smart dimensions and clearances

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

The compass button in the toolbar toggles construction mode for new vectors. The matching button in each vector row converts an existing shape between profile and construction geometry. Dashed guides can drive dimensions and relations. Cuts and extrusions ignore them. Choose **Sketch only** to save open lines, arcs or guides before closing a profile. A sketch used by an existing feature needs at least one profile.

**Auto constraints** is on by default. Watch the hint below the drawing for the proposed relation. Hold **Alt** (Option on Mac) while clicking to skip it for that pick, or clear the checkbox to turn off inference. Grid snapping is independent. A new point can join an existing handle or snap to a line or arc midpoint. When drawing a line or arc, you can also snap either endpoint to a circle’s rim or the drawn part of an arc. Lines can snap horizontally or vertically. Tangency is available between lines and circles, between circles, and at connected line–arc joints. Delete an inferred relation from the sidebar to release it.

Choose **Constraints → Point on centerline**, then click a sketch point and the horizontal or vertical guide. The point can slide along that guide. Apply the other guide to the same point to pin it at the module center.

Choose **Constraints → Point on line**, then click a sketch point and a straight sketch edge in either order. To place a circle, click its center handle. The point can slide along the line, including past the ends of the drawn edge.

Use **Mirror sketch** to reflect all sketch vectors across the horizontal or vertical module centerline. For a continuous symmetric outline, start a path on the centerline, draw one side, and end back on the centerline. Path nodes placed on the mirror line get a point-on-centerline relation so the halves stay joined during edits. Edit or dimension the original side to update both halves. A closed shape drawn clear of the centerline produces a matching shape on the opposite side.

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
| Symmetric | Choose a module centerline or a straight sketch edge as the axis, then two points or two matching edges. For ellipses use a module centerline. Select circle centers to mirror position alone, or select circumferences to link radii too. |
| Point on arc | Pick a sketch point and the curved stroke in either order. The point can slide along the arc between its endpoints. |
| Point on circle | Pick a sketch point and a circle’s rim in either order. The point follows the circumference when the circle moves or changes size. |
| Point on ellipse | Pick a sketch point and the ellipse’s rim in either order. The point can slide along the ellipse. |

### Drive a position, size or angle

Choose **Dimensions → X position** or **Y position** and click a point. These signed distances are relative to the module centerlines. Select a shape or its coordinate card to show the corresponding dimension on the canvas.

Under **Dimensions**, choose **Radius** or **Diameter** and click a circle or circular arc. Choose **Line angle** for the direction of a straight edge relative to positive X (−180° to 180°), or **Angle between lines** for two straight edges (0° to 180°). Connected edges use the interior angle at their shared vertex.

Edit the value in the sidebar and press Enter. Click the dimension on the drawing to find it again. The solver maintains these values through drags, other edits and model rebuilds. Choosing Radius on an existing diameter or vice versa converts the same dimension. Delete the dimension to free the size or angle.

For two matching holes, draw two circles and apply **Equal** to their rims. Set a **Diameter** on one rim. Choose **Symmetric**, click the vertical module centerline and then both center handles. Changing the diameter now resizes both holes, and moving either center updates the other.

</details>

<details>
<summary><strong>Solid editing, measurements and model parameters</strong></summary>

Use the toolbar at the top of the viewport in Base grid, Box or Cut-out. The first four tools are also in **Add feature → Solid operations**. After picking geometry, adjust the teal handle or enter a value in the inspector. **Apply feature** saves the preview. **Cancel** discards it.

- **Push/Pull** moves a planar face along its normal. A positive distance adds material and a negative distance removes it. Re-selecting a recognized end face opens its existing operation. Recognized wall and partition tops open their height controls. For a new face edit, choose free motion or increments of 0.5, 1, 7 or 42 mm. Parallel faces are snap targets. Hold Shift to bypass snapping.
- **Fillet** and **Chamfer** apply one radius or distance to all selected edges. Hover to see what a click will select. Click again to deselect, or remove individual edges from the list. Type a size or drag the slider or viewport handle. The model updates as you work. Use **Edit edges** to change a saved selection. The original edges stay selectable even when the preview rounds or bevels them.
  - Set **Chain** to **Off** to pick one edge at a time, **Tangent** to follow smooth joins, or **Loop** to follow one boundary of the face under the pointer. To switch between adjacent loops, hover just inside the desired face.
  - Chain controls selection. The CAD kernel may carry a finish through smooth joins. If the preview fails, reduce the size or edit the edge selection.
- **Feature pattern** repeats an existing cut, extrusion, face edit or edge finish. Linear patterns use signed spacing along X, Y or Z. Circular patterns rotate around an axis through the specified center. A full turn spaces the copies evenly without duplicating the first one. A mirror reflects the source across a plane perpendicular to the chosen axis. Count includes the source and ranges from 2 to 64. Each copy must change the solid and leave it connected. Suppressing a source pauses its patterns. Delete the dependent patterns before removing their source.
- **Measure** accepts face and edge picks in any combination. Picked distance uses the two clicked locations on the display mesh. Minimum clearance uses the underlying CAD faces or edges, so adjacent surfaces can report zero even when the picks are far apart. Straight edges and planes give the smaller angle. Circular edges give radius and diameter. A third pick starts a new pair.
- **Section view** cuts the display along X, Y or Z. Move the slider or enter a plane position in millimeters. Flip direction to inspect the opposite half. Teal shows the cut material. Closing the tool restores the full display. Measurements and section views leave history and exports unchanged.

### Drive model dimensions

Open **Parameters** in the viewport toolbar. Add a variable, give it a name and enter a number or expression. Choose the feature dimension it should drive or keep it as a variable only. For example, set `clearance` to `0.4`, then use `gridPitch - 2 * clearance` to drive linear pattern spacing. Press **Apply parameters** to validate and save the table. To edit a linked dimension, change its variable or set its target to **Variable only**.

Each module has its own table. Expressions can use other named values and the built-ins `gridPitch`, `binWidth`, `binDepth` and `binHeight`. These describe the base before additional operations. On Base grid the height is the socket height. Sketch variables remain local to each sketch. Circular references, duplicate drivers and out-of-range values are rejected.

</details>

<details>
<summary><strong>Feature timeline and change history</strong></summary>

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

In all three modules, preset features precede sketches and operations. A cut or extrusion must follow its source sketch. Reassign or remove dependent operations before deleting a sketch. Suppressing a sketch pauses its dependent cuts and extrusions. Duplicate cuts, extrusions, chamfers and fillets start suppressed so they can be adjusted before use. If a change removes a supporting face or edge, undo the change or restore the required geometry.

### Change history

Open **Change history** beside Undo and Redo to jump to a named revision. Use **Ctrl+Z** or **⌘Z** to undo and add **Shift** to redo. On Windows and Linux, **Ctrl+Y** also redoes a change. Editing from an earlier revision starts a new branch and clears the previous redo steps.

Sketch and feature editors have their own undo and redo controls while you work. Each drag records one change. Saving a sketch adds its drawing edits to project history. Applying a cut or extrusion adds a separate step, so undoing it leaves its source sketch available. Closing an editor discards its draft. The project history and current revision are saved locally and restored when you reopen the model. An existing single project appears as **My model**, with its history when available.

</details>

<details>
<summary><strong>Editable SolidCraft designs</strong></summary>

Choose **Export → SolidCraft** in the top toolbar. Open the downloaded `.sc` file in SolidCraft with **File → Open**. The main bodies of all 320 built-in templates export with native sketches and feature history. The exporter runs locally in the browser and targets SolidCraft 0.56.0. Re-export older projects to pick up the new features.

Try the **AA battery holder** template. Open its sketch in the SolidCraft timeline to change a circle radius. In **Parameters**, change `PocketDepth` from 20 to 18 to make all eight pockets shallower. Keep a Gridform JSON copy if you also want to edit the project in Gridform.

- Standard grids, boxes and cut-outs use native profiles, extrusions and patterns. Change `Columns`, `Rows` or `HeightUnits` to resize the preset. Use whole numbers for cell counts. A parameter linked to a model dimension drives that dimension in SolidCraft. Sketch variables share one namespace, so duplicate names gain a suffix.
- Grid walls, straight grips and finger openings have their own sketches in the timeline. The finished grid is one connected body. In the **Carry caddy** template, try changing `WallHeight`, `WallThickness` or `RightWidth` in **Parameters**. Keep the grips within the available side length.
- For magnet pockets on grids, boxes and cut-outs, edit `MagnetDiameter`, `MagnetPitch` and `MagnetDepth`. A single pocket has no pitch. On the **Stacking grid**, use `SectionLength`, `HolderHeight` and `CornerReach` to adjust the rails and supports.
- For screw holes on boxes and cut-outs, edit `ScrewDiameter`, `ScrewDepth` and `ScrewPitch`.
- The **Scoop bin** and **Easy-access bin** expose `ScoopRadius` and `LabelReach`. The latter also has a cut-out driven by `FrontWidth`, `FrontDepth` and `FrontAngle`. The **Honeycomb basket** keeps the exported cell count. Edit the cell radii and spacing to keep openings inside the walls when resizing.
- Planar sketches support circles, rectangles, ellipses, polygons, lines and arcs. Pocket cuts and extrusions use those sketches. Radius, diameter, position and point-to-point dimensions can retain formulas. Gridform expressions use numbers in millimeters, degrees or counts. SolidCraft stores these variables as unitless numbers and applies units at the feature or dimension.
- Custom configurations use the native feature timeline, including open floors, mounting tabs, window guides, bottom recesses, bent grips, hooks and top tabs. For example, try changing `FrontBendAngle` or `FrontBendRadius` for a front handle. The available parameters depend on the style you export.
- Edit the words in `Lettering`, the font size in `FontSize`, and the raised or engraved depth in `TextHeight`. SolidCraft uses its bundled font. Check the fit and line lengths after export. Flush colored lettering and transparent panels keep editable outlines. Use 3MF for filament assignments.
- Push/Pull uses a projected face sketch and a signed `PushPullDistance`. Keep the original sign when resizing the operation. Sketches on curved faces use the tangent plane and extend the extrusion to cover the local curvature. Check face references after edits that remove or split the supporting face.
- Suppressed features and reference images are omitted. Some constraints, projected geometry and generated copies keep the solved geometry without the original relationships. The export notice identifies unsupported links. Check overlapping or nested outlines in SolidCraft, which can interpret inner profiles as holes.

</details>

<details>
<summary><strong>STEP, STL, 3MF and filament assignments</strong></summary>

All three formats use millimeters and export the active module.

Choose **Export → STEP** in the top toolbar to download a `.step` file. In SolidCraft, choose **File → Open** and select the file. The finished solid includes cuts, extrusions and edge treatments. Gridform sketches, parameters, timeline entries and filament assignments stay out of the STEP file. Use **Export → JSON** to save an editable Gridform JSON file.

Choose **Export → 3MF** for multicolor printing.

Enable **Color top edge** or **Color tab top surface** to choose a color for either body. Both default to the box color and always export as separate parts when present. Choose **Transparent** under **Color tab top surface** to preview a clear tab. Assign clear filament to **Label tab** in your slicer. Switching back to **Solid** restores the previous color. The label tab part covers one standard wall thickness at the top of the shelf. Full-width support tapers at the front tip.

Under **Support color**, choose **Box** (default), **Tab top**, or **Top edge**. The support follows the selected color, including a transparent tab top. When the selected color is enabled, the 3MF includes a separate **Tab support** part for the wedge or ribs.

A flat edge occupies one standard wall thickness at the top of the perimeter wall. A stackable edge includes the full lip above the nominal box height.

Raised label text, colored inlays, and individual sketch extrusions also export as separate parts. For a colored label, the tab contains the engraving and the lettering part fills it. Open the assembled model in your slicer and assign a filament to each part. Engraved text is a recess in the tab.

Choose **STL** for a single mesh. A flush inlay merges into the shelf in STL, which carries no material assignments.

</details>

## Technical details

### Model JSON format

A `.json` file contains one UTF-8 encoded [`GridformModelFile`](src/gridform-model.d.ts). The TypeScript definition is self-contained and has no package dependencies. **Export → JSON** downloads the committed revision, including suppressed features, sketches, imported geometry and embedded reference images. Review these before sharing a file. Local storage IDs, undo and redo entries, draft edits, camera settings and generated meshes stay out of the file.

| Field | Meaning |
| --- | --- |
| `format`, `version` | Required string `"gridform-model"` and number `1`. The importer rejects unsupported versions. |
| `name` | Non-empty display name, independent of the filename. |
| `tags` | Optional array of strings, such as `["tool-holder", "handle", "Top drawer"]`. Gridform trims surrounding whitespace, ignores empty tags and keeps the first spelling of case-insensitive duplicates. |
| `timestamp` | ISO 8601 creation time with a time zone. Older files may omit it. The library shows **New** for two calendar months from this time. Editing and reopening a model preserve its date. **Save As** gives the copy a new timestamp. |
| `project.parts` | Optional list of additional parts. Each entry has a unique `id`, a display `name` and an independent `body` with its own presets, steps and parameters. The original project fields describe the main body. |
| `project.partNotes` | Optional fitting and printing instructions for the original design. |
| `body.stock` | Optional standalone shape or imported geometry with millimeter dimensions. It replaces the grid base and uses `moduleSteps.grid` for operations. See [PartStock](src/gridform-model.d.ts). |
| `project.mode` | Selected preset, one of `"grid"`, `"box"` or `"custom"` (Cut-out). |
| `project.presets` | All three [`Params`](src/gridform-model.d.ts) objects. Each includes cell counts, height units, offsets in millimeters, fill and feature settings. Optional `gridFeatures` and `boxFeatures` arrays preserve timeline order. |
| `project.steps` | Required array of Cut-out sketch and solid operation steps, empty when unused. Preserve IDs and put source sketches before operations that reference them. |
| `project.moduleSteps` | Optional object containing step arrays for `grid` and `box`. |
| `project.parameters` | Optional object keyed by preset. Each value is an array of variables with `name`, `expression` and an optional `target` containing a feature `id` and dimension `label`. |

To add a template, place an exported JSON file in [`src/models/custom`](src/models/custom), [`src/models/base-grid`](src/models/base-grid), [`src/models/boxes`](src/models/boxes) or [`src/models/complex`](src/models/complex). Set `timestamp` to the date you add it. Files appear in filename order after rebuilding. An optional WebP image with the same filename stem supplies the preview. Without one, the card shows a module icon. The Library also reads the thirty collection folders under `src/models`. An optional ZIP with the same filename stem adds the original accessory download beside the part count. Run `bun scripts/build-template-parts.ts` to rebuild the bundled accessories.

Save this example as `Drawer tray.json` and choose **Import** to open a 4 × 2 base grid.

```json
{
  "format": "gridform-model",
  "version": 1,
  "name": "Drawer tray",
  "tags": ["base-grid", "drawer"],
  "timestamp": "2026-12-14T10:00:00.000Z",
  "project": {
    "mode": "grid",
    "presets": {
      "grid": {
        "cols": 4, "rows": 2, "units": 3,
        "offsets": { "left": 0, "right": 0, "front": 0, "back": 0 },
        "fill": "solid", "magnets": false, "screws": false, "label": false, "scoop": false
      },
      "box": {
        "cols": 2, "rows": 2, "units": 3, "topEdge": "stackable",
        "offsets": { "left": 0, "right": 0, "front": 0, "back": 0 },
        "fill": "solid", "magnets": false, "screws": false, "label": false, "scoop": false
      },
      "custom": {
        "cols": 2, "rows": 2, "units": 3, "topEdge": "flat", "surfaceOffset": 0,
        "offsets": { "left": 0, "right": 0, "front": 0, "back": 0 },
        "fill": "solid", "magnets": false, "screws": false, "label": false, "scoop": false
      }
    },
    "steps": []
  }
}
```

### Run locally

Install [Bun](https://bun.sh/), then run these commands from the project directory.

```sh
bun install
bun run dev
```

Open the local URL printed by Vite.

### Test and build

| Command | Purpose |
| --- | --- |
| `bun test` | Run the test suite, including geometry and export checks. |
| `bun run build` | Type-check the app and build the static site in `dist/`. |
| `bun run preview` | Serve the built site locally. |

### Deploy to own server

After `bun install`, run `bun run build` in the project directory. Upload the entire contents of `dist/` to your web server and serve them as a static website over HTTP or HTTPS. The server doesn't need Bun.

### Deploy to GitHub Pages

The [Pages workflow](.github/workflows/pages.yml) publishes the `release` branch to [Gridform](https://alfnielsen.github.io/gridfinity-gridform/). To publish changes from `main`, run **Actions → Promote main to release → Run workflow** on `main`. Pushing to `main` alone leaves the site unchanged.

In **Settings → Pages**, choose **GitHub Actions** as the source. If the `github-pages` environment restricts deployments, allow `main` under **Settings → Environments → github-pages → Deployment branches and tags**. In a new fork, run the [manual promotion](.github/workflows/release.yml) once to create `release`.

The promotion fast-forwards `release` to the selected commit and starts the Pages workflow on `main`. If `release` contains commits missing from `main`, the push stops to preserve them. Reserve `release` for this workflow. A direct edit there would be picked up by the next deployment.

To rebuild the current release without promoting, run **Actions → Deploy Gridform to GitHub Pages** on `main`. If the build fails, the previously published site stays online. If the browser requests `/src/main.tsx`, check the Pages source and rerun the deployment. The published HTML should load JavaScript from `./assets/`.

### How Gridform works

Gridform runs locally and is built with Bun and TypeScript. Three.js displays a lightweight Manifold preview while you edit preset dimensions and features. The preview reuses repeated feet, screw holes, and grid sockets. A separate worker builds the solid with OpenCascade for export. STEP uses the solid directly. STL and 3MF use meshes generated from it. Face selection and sketch operations in every module also use OpenCascade for precise sketch and edge references.

**Gridform was made 100% with AI.**

## License

Gridform is available under the [MIT License](LICENSE).
