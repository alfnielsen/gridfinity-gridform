export const starterCollections = [
  ["custom", "Custom"],
  ["base-grid", "Base grids"],
  ["boxes", "Boxes"],
  ["complex", "Complex models"],
] as const;

export const toolCollections = [
  ["tool-measuring", "Measuring tools"],
  ["tool-layout", "Marking and layout"],
  ["tool-drivers", "Screwdrivers and bits"],
  ["tool-wrenches", "Wrenches and sockets"],
  ["tool-pliers", "Pliers and cutters"],
  ["tool-drilling", "Drilling and routing"],
  ["tool-electrical", "Electrical tools"],
  ["tool-woodworking", "Woodworking"],
  ["tool-finishing", "Finishing tools"],
  ["tool-bicycle", "Bicycle repair"],
] as const;

export const boxCollections = [
  ["box-sorters", "Divided boxes"],
  ["box-access", "Easy access boxes"],
  ["box-labels", "Label tabs"],
  ["box-baskets", "Vents and windows"],
  ["box-specialty", "Internal supports"],
] as const;

export const gridCollections = [
  ["grid-drawer", "Drawer fit and floors"],
  ["grid-magnetic", "Magnet pockets"],
  ["grid-mounted", "Screw mounting"],
  ["grid-caddies", "Carriers and handles"],
  ["grid-stacking", "Stacking grids"],
] as const;

export const collectionGroups = [
  { id: "box-designs", title: "Box designs", collections: boxCollections },
  { id: "grid-designs", title: "Base grid designs", collections: gridCollections },
  { id: "tool-holders", title: "Tool holders", collections: toolCollections },
] as const;

export function templateChunk(collection: string) {
  if (starterCollections.some(([id]) => id === collection)) return "starter-templates";
  return collectionGroups.find(group => group.collections.some(([id]) => id === collection))?.id
    ?? "everyday-templates";
}

export function matchesCollection(filter: string, collection?: string) {
  if (!filter || filter === collection) return true;
  const group = collectionGroups.find(item => item.id === filter);
  return group?.collections.some(([id]) => id === collection) ?? false;
}
