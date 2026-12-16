const channel = import.meta.env.VITE_GRIDFORM_CHANNEL;
export const isPreview = channel === "main";

const stable = { name: "Stable", href: "../" };
const preview = { name: "Preview", href: "./main/" };
export const versions = [stable, preview];
export const otherVersion = isPreview ? stable : channel === "release" ? preview : undefined;
