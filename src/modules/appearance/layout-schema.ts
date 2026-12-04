import { z } from "zod";

export const sectionNames = {
  hero: "Portada / banner", daily: "Menú del día",
  catalog: "Categorías y platillos", combos: "Paquetes", promotions: "Promociones", gallery: "Galería",
  videos: "Videos", info: "Información", contact: "Contacto", footer: "Pie de página",
} as const;
export type SectionKind = keyof typeof sectionNames;

export const sectionControls: Record<SectionKind, {
  layout?: boolean;
  carousel?: boolean;
  category?: boolean;
  limit?: boolean;
  media?: "one" | "images" | "videos" | "all";
}> = {
  hero: { media: "one" },
  catalog: { layout: true, carousel: true, category: true, limit: true, media: "one" },
  daily: { layout: true, carousel: true, category: true, limit: true, media: "one" },
  combos: { layout: true, carousel: true, limit: true, media: "one" },
  promotions: { layout: true, limit: true, media: "one" },
  gallery: { limit: true, media: "images" },
  videos: { layout: true, limit: true, media: "videos" },
  info: { layout: true, limit: true, media: "all" },
  contact: {},
  footer: {},
};

export const sectionPresentations = { grid: "Cuadrícula", list: "Lista", wide: "Ancho completo", carousel: "Carrusel horizontal" } as const;
export const defaultCatalogPresentation = { layout: "carousel", autoplay: false, autoplaySeconds: 5 } as const;

export function sectionTitle(section: Pick<VisualSection, "type" | "title">, restaurant: string) {
  const { title, type } = section;
  return title || ({ catalog: "Nuestro menú", contact: "Tu próxima mesa.", footer: restaurant } as Partial<Record<SectionKind, string>>)[type] || "";
}

const text = z.string().trim().max(140);
const paragraphs = z.string().trim().max(2000);
const color = z.string().regex(/^#[0-9a-f]{6}$/i);
const asset = z.union([z.uuid(), z.literal("")]);
const external = z.union([z.literal(""), z.url({ protocol: /^https?$/ }).max(1000)]);

export function safeSectionLink(value: string) {
  if (!value || value.length > 1000 || /[\s\\<>\u0000-\u001f\u007f]/.test(value)) return false;
  return /^\/(?!\/)/.test(value) || /^#[\w-]+$/.test(value)
    || /^tel:\+?[\d().-]+$/i.test(value)
    || (/^mailto:/i.test(value) && z.email().safeParse(value.slice(7)).success)
    || external.safeParse(value).success;
}

export function inlineSectionLinks(value: string): { text: string; url?: string }[] {
  const parts: { text: string; url?: string }[] = [];
  let end = 0;
  for (const match of value.matchAll(/\[([^\]\n]+)\]\(([^\s]*?)\)/g)) {
    if (match.index > end) parts.push({ text: value.slice(end, match.index) });
    parts.push({ text: match[1], url: match[2] });
    end = match.index + match[0].length;
  }
  if (end < value.length) parts.push({ text: value.slice(end) });
  return parts;
}

const link = z.string().trim().refine(safeSectionLink, "Usa un enlace https://, /ruta, #sección, mailto:correo o tel:número válido.");
const inheritedColor = z.union([z.literal(""), color]).default("");
const inheritedFont = z.enum(["inherit", "classic", "modern", "editorial"]).default("inherit");
export const sectionAppearance = z.object({
  background: inheritedColor, primary: inheritedColor, secondary: inheritedColor,
  titleFont: inheritedFont, bodyFont: inheritedFont, detailFont: inheritedFont, buttonFont: inheritedFont,
});
export const sectionVariants = { default: "Diseño original", split: "Imagen a la izquierda", reverse: "Imagen a la derecha", banner: "Imagen y texto apilados", text: "Solo texto" } as const;

function normalizeSection(input: unknown) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return input;
  const section = input as Record<string, unknown>;
  if (section.type === "story") return { ...section, type: "info", variant: "split", defaultImage: "pasta" };
  if (section.type === "banner") return { ...section, type: "hero", variant: "banner", showDetails: false };
  if (section.type === "gallery") return { ...section, layout: "grid", button: "", url: "", showButton: false };
  if (section.type === "contact" && typeof section.url === "string" && section.url) {
    return { ...section, contactLinks: [...(Array.isArray(section.contactLinks) ? section.contactLinks : []),
      { label: section.button || "Cómo llegar", url: section.url }], button: "", url: "" };
  }
  return section;
}

export const visualSettings = z.object({
  name: text.min(1), description: paragraphs, logoId: asset, coverId: asset,
  primary: color, secondary: color, background: color,
  outerBackground: color.default("#000000"),
  typography: z.enum(["classic", "modern", "editorial"]),
  titleFont: inheritedFont, bodyFont: inheritedFont, detailFont: inheritedFont, buttonFont: inheritedFont,
  icon: z.enum(["utensils", "leaf", "none"]),
  headerStyle: z.enum(["minimal", "photo", "banner", "compact", "integrated"]),
  fixedHeader: z.boolean(),
  showRestaurantName: z.boolean().optional(),
  headerLinks: z.array(z.object({ sectionId: z.uuid(), label: text.min(1) })).max(33)
    .refine(links => new Set(links.map(link => link.sectionId)).size === links.length, "No repitas secciones en la cabecera.").optional(),
  navigation: z.enum(["horizontal", "side", "tabs", "none"]),
  fixedNavigation: z.boolean(), compactMobile: z.boolean(),
  categoryNavigation: z.boolean(),
  cartVisible: z.boolean(),
  orderButton: text.min(1),
});

export const visualSection = z.preprocess(normalizeSection, z.object({
  id: z.uuid(), type: z.preprocess(value => value === "featured" ? "catalog" : value, z.enum(Object.keys(sectionNames) as [SectionKind, ...SectionKind[]])),
  title: text, description: paragraphs, eyebrow: text.default(""), hidden: z.boolean(),
  layout: z.enum(["grid", "list", "wide", "carousel"]),
  autoplay: z.boolean().default(false),
  autoplaySeconds: z.number().int().min(3).max(20).default(5),
  promotionStyle: z.enum(["card", "split", "poster"]).default("card"),
  media: z.array(z.uuid()).max(16),
  categoryId: asset,
  limit: z.number().int().min(1).max(48),
  button: text, url: z.union([z.literal(""), link]),
  showButton: z.boolean().default(true), showDetails: z.boolean().default(true),
  detail: text.default(""),
  imageTitle: text.optional(), imageDescription: text.optional(), ribbonText: text.optional(),
  variant: z.enum(["default", "split", "reverse", "banner", "text"]).default("default"),
  defaultImage: z.enum(["none", "pasta"]).default("none"),
  appearance: sectionAppearance.prefault({}),
  useGlobalContact: z.boolean().default(true),
  showAddress: z.boolean().default(true),
  contactLinks: z.array(z.object({ label: text.min(1), url: link })).max(16).default([]),
  footerText: paragraphs.refine(value => inlineSectionLinks(value).every(part => part.url === undefined || safeSectionLink(part.url)),
    "Revisa los hipervínculos del pie de página.").optional(),
}).refine(section => section.layout !== "carousel" || sectionControls[section.type].carousel,
  "El carrusel está disponible para secciones de platillos y paquetes."));
export type VisualSection = z.infer<typeof visualSection>;

export const visualLayout = z.object({
  version: z.union([z.literal(1), z.literal(2), z.literal(3)]).default(1),
  style: visualSettings,
  sections: z.array(visualSection).max(33),
}).refine(layout => new Set(layout.sections.map(section => section.id)).size === layout.sections.length,
"Cada sección requiere un identificador único.");
export type VisualLayout = z.infer<typeof visualLayout>;

const legacyLayout = z.object({ style: z.object({ cartStyle: z.enum(["panel", "center"]) }) });

function readLegacyVisualLayout(input: unknown): VisualLayout | undefined {
  const layout = visualLayout.safeParse(input).data;
  if (!layout || !legacyLayout.safeParse(input).success) return layout;
  const { style } = layout;
  return {
    ...layout,
    style: {
      ...style,
      primary: style.primary === "#a84027" ? "#a94f2b" : style.primary,
      secondary: style.secondary === "#303d2c" ? "#56603b" : style.secondary,
      background: style.background === "#f8f4e9" ? "#f8f3e8" : style.background,
    },
    sections: layout.sections.map(section => {
      const { title, type } = section;
      const defaultTitle = (type === "hero" && section.variant !== "banner" && [sectionNames.hero, "Portada principal", style.name].some(name => name.toLowerCase() === title.toLowerCase()))
        || (type === "catalog" && [sectionNames.catalog, "A la carta"].includes(title))
        || ((type === "contact" || type === "footer") && title === sectionNames[type]);
      return defaultTitle ? { ...section, title: "" } : section;
    }),
  };
}

export function readVisualLayout(input: unknown): VisualLayout | undefined {
  const layout = readLegacyVisualLayout(input);
  if (!layout) return layout;
  const sections = [...layout.sections];
  const contact = sections.findIndex(section => section.type === "contact");
  if (layout.version === 1 && contact >= 0 && !sections.some(section => section.type === "info" && section.defaultImage === "pasta")) {
    let suffix = 1;
    const nextId = () => `b764bb00-0a11-4000-8000-${suffix.toString(16).padStart(12, "0")}`;
    while (sections.some(section => section.id === nextId())) suffix++;
    sections.splice(contact, 0, { ...emptySection(nextId(), "info"), hidden: sections[contact].hidden });
  }
  return { ...layout, version: 3, sections: sections.map(section => section.type === "footer" && section.footerText === undefined
    ? { ...section, footerText: [section.title || layout.style.name, section.description || "Del corazón a la mesa",
      section.button && section.url ? `[${section.button}](${section.url})` : "", "[Administración](/admin)"].filter(Boolean).join(" · ") }
    : section) };
}

export function mediaUsed(layout: VisualLayout) {
  return [...new Set([layout.style.logoId, layout.style.coverId, ...layout.sections.flatMap(section => section.media)].filter(Boolean))];
}

export function emptySection(id: string, type: SectionKind): VisualSection {
  const title = ["hero", "catalog", "contact", "footer"].includes(type) ? "" : sectionNames[type];
  return visualSection.parse({ id, type, title: type === "info" ? "Hoy se come con gusto." : title,
    description: type === "info" ? "De las entradas al último bocado de postre. Encuentra lo que se te antoja hoy." : "",
    eyebrow: type === "info" ? "Para disfrutar a tu ritmo" : "", hidden: false,
    variant: type === "info" ? "split" : "default", defaultImage: type === "info" ? "pasta" : "none",
    ...(type === "catalog" ? defaultCatalogPresentation : { layout: "grid" as const, autoplay: false, autoplaySeconds: 5 }),
    promotionStyle: "card", media: [], categoryId: "", limit: 12, button: type === "info" ? "Explorar el menú" : "", url: "" });
}
