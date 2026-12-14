/**
 * The Color Studio's color library (Rogelio 2026-12-14: "fit more colors, offer better color selection").
 * Our own plain names only. Paint brand names and numbers belong to the brands, so visitors who have a store color
 * type it in the "exact color" box instead (see src/colors.ts). Hex values are screen approximations.
 */
import type { Surface } from "./colors.ts";

export type Lang2 = "en" | "es";
export interface LibColor { id: string; hex: string; en: string; es: string }
export interface Family { id: string; en: string; es: string; colors: LibColor[] }

const c = (hex: string, en: string, es: string): LibColor => ({ id: en.toLowerCase().replace(/[^a-z]+/g, "-"), hex, en, es });

/** Light to dark inside each family, so the eye moves in order. */
export const FAMILIES: Family[] = [
  { id: "whites", en: "Whites", es: "Blancos", colors: [
    c("#F7F7F4", "Bright white", "Blanco brillante"), c("#F4F1EA", "Soft white", "Blanco suave"), c("#ECEFEE", "Cool white", "Blanco frío"),
    c("#F1EAD6", "Ivory", "Marfil"), c("#EFE7D8", "Warm white", "Blanco cálido"), c("#E9E1D2", "Linen", "Lino"), c("#EADFC4", "Cream", "Crema"),
  ] },
  { id: "grays", en: "Grays and greiges", es: "Grises", colors: [
    c("#D5D7D6", "Light gray", "Gris claro"), c("#D8D0C2", "Light greige", "Gris beige claro"), c("#C4C3BE", "Dove gray", "Gris paloma"),
    c("#BDB3A3", "Greige", "Gris beige"), c("#B7AFA4", "Warm gray", "Gris cálido"), c("#A3A7A8", "Medium gray", "Gris medio"),
    c("#8F8C85", "Stone gray", "Gris piedra"), c("#7E7F7C", "Pewter", "Peltre"), c("#6B7177", "Slate gray", "Gris pizarra"),
  ] },
  { id: "beiges", en: "Beiges and tans", es: "Beiges", colors: [
    c("#D9C9AE", "Sand", "Arena"), c("#D9C7A7", "Wheat", "Trigo"), c("#CFC2AB", "Oatmeal", "Avena"), c("#CDB99C", "Warm beige", "Beige cálido"),
    c("#B8996F", "Camel", "Camello"), c("#A89A7A", "Khaki", "Caqui"), c("#A3958A", "Mushroom", "Hongo"), c("#8C7B6E", "Taupe", "Topo"),
  ] },
  { id: "blues", en: "Blues", es: "Azules", colors: [
    c("#C9DAE4", "Pale blue", "Azul pálido"), c("#B7CBD6", "Powder blue", "Azul polvo"), c("#A9C6DA", "Sky blue", "Azul cielo"),
    c("#9FB3C2", "Harbor blue", "Azul puerto"), c("#6F879A", "Slate blue", "Azul pizarra"), c("#5F7A94", "Denim", "Mezclilla"),
    c("#4F6A80", "Steel blue", "Azul acero"), c("#3F6E73", "Teal", "Verde azulado"), c("#263A53", "Navy", "Azul marino"), c("#1F2A3C", "Midnight blue", "Azul medianoche"),
  ] },
  { id: "greens", en: "Greens", es: "Verdes", colors: [
    c("#CFE0D3", "Mint", "Menta"), c("#C4CBB6", "Soft sage", "Salvia suave"), c("#A9B59B", "Sage green", "Verde salvia"), c("#8FA295", "Eucalyptus", "Eucalipto"),
    c("#6F7550", "Olive green", "Verde olivo"), c("#6B7356", "Moss", "Musgo"), c("#3B5650", "Spruce", "Abeto"), c("#33483A", "Forest green", "Verde bosque"), c("#2F4A3A", "Hunter green", "Verde cazador"),
  ] },
  { id: "warm", en: "Warm colors", es: "Colores cálidos", colors: [
    c("#F1E3B0", "Soft yellow", "Amarillo suave"), c("#EFD98F", "Butter yellow", "Amarillo mantequilla"), c("#C99A3B", "Mustard", "Mostaza"),
    c("#E8C3A6", "Peach", "Durazno"), c("#E3C6BE", "Blush", "Rosa suave"), c("#C9A27E", "Clay", "Arcilla"), c("#B9694A", "Terracotta", "Terracota"),
    c("#9A4A2E", "Rust", "Óxido"), c("#8E3B2E", "Brick red", "Rojo ladrillo"), c("#7C2D26", "Barn red", "Rojo granero"), c("#5E3B4D", "Plum", "Ciruela"),
  ] },
  { id: "darks", en: "Darks", es: "Oscuros", colors: [
    c("#5A4A3A", "Bronze", "Bronce"), c("#4E382C", "Chocolate brown", "Café chocolate"), c("#3B2E26", "Espresso", "Café expreso"), c("#3F5566", "Deep slate", "Pizarra oscura"),
    c("#4A4D50", "Charcoal", "Carbón"), c("#3A3D40", "Graphite", "Grafito"), c("#2B2B2D", "Soft black", "Negro suave"), c("#1E1E1F", "Black", "Negro"),
  ] },
];

export const ALL_COLORS: LibColor[] = FAMILIES.flatMap((f) => f.colors);
const byId = new Map(ALL_COLORS.map((x) => [x.id, x]));
export const colorById = (id: string): LibColor => {
  const x = byId.get(id);
  if (!x) throw new Error(`unknown color ${id}`);
  return x;
};

/** What a visitor can ask us to paint. The keys match src/colors.ts SURFACES, so the HD picture knows what to change. */
export const SURFACE_LABELS: Record<Surface, { en: string; es: string; outside?: boolean }> = {
  walls: { en: "Walls", es: "Paredes" },
  ceiling: { en: "Ceiling", es: "Techo" },
  trim: { en: "Trim", es: "Molduras" },
  cabinets: { en: "Cabinets", es: "Gabinetes" },
  doors: { en: "Doors", es: "Puertas" },
  front_door: { en: "Front door", es: "Puerta principal", outside: true },
  siding: { en: "House siding", es: "Fachada", outside: true },
  ext_trim: { en: "Outside trim", es: "Molduras de afuera", outside: true },
  garage: { en: "Garage door", es: "Puerta del garaje", outside: true },
  fence: { en: "Fence", es: "Cerca", outside: true },
};

/** "Popular for this" row: changes with what the visitor wants to paint. */
export const POPULAR: Record<Surface, string[]> = {
  walls: ["greige", "soft-white", "light-gray", "sage-green", "warm-beige", "pale-blue", "oatmeal", "dove-gray"],
  ceiling: ["bright-white", "soft-white", "cool-white", "warm-white", "pale-blue", "linen"],
  trim: ["bright-white", "soft-white", "warm-white", "cream", "soft-black", "charcoal"],
  cabinets: ["bright-white", "navy", "sage-green", "soft-black", "greige", "hunter-green", "slate-blue", "espresso"],
  doors: ["bright-white", "soft-black", "charcoal", "navy", "bronze", "greige"],
  front_door: ["barn-red", "navy", "soft-black", "teal", "mustard", "hunter-green", "plum", "bronze"],
  siding: ["soft-white", "greige", "charcoal", "slate-blue", "sand", "taupe", "sage-green", "khaki"],
  ext_trim: ["bright-white", "soft-white", "soft-black", "charcoal", "cream", "bronze"],
  garage: ["soft-white", "charcoal", "bronze", "soft-black", "greige", "espresso"],
  fence: ["chocolate-brown", "espresso", "taupe", "charcoal", "soft-black", "camel"],
};

/** Ready-made sets: one tap fills up to 3 parts of the room or house, so nobody starts from a blank wall of chips. */
export interface Palette { id: string; en: string; es: string; outside: boolean; parts: { surface: Surface; color: string }[] }
export const PALETTES: Palette[] = [
  { id: "warm-calm", en: "Warm and calm", es: "Cálido y tranquilo", outside: false, parts: [{ surface: "walls", color: "greige" }, { surface: "trim", color: "warm-white" }, { surface: "doors", color: "slate-blue" }] },
  { id: "farmhouse", en: "Bright farmhouse", es: "Rústico luminoso", outside: false, parts: [{ surface: "walls", color: "soft-white" }, { surface: "trim", color: "bright-white" }, { surface: "doors", color: "soft-black" }] },
  { id: "coastal", en: "Coastal", es: "Costero", outside: false, parts: [{ surface: "walls", color: "pale-blue" }, { surface: "trim", color: "bright-white" }, { surface: "cabinets", color: "navy" }] },
  { id: "earthy", en: "Earthy and cozy", es: "Natural y acogedor", outside: false, parts: [{ surface: "walls", color: "oatmeal" }, { surface: "trim", color: "warm-white" }, { surface: "cabinets", color: "olive-green" }] },
  { id: "modern", en: "Modern contrast", es: "Moderno con contraste", outside: false, parts: [{ surface: "walls", color: "light-gray" }, { surface: "trim", color: "bright-white" }, { surface: "doors", color: "charcoal" }] },
  { id: "garden", en: "Garden fresh", es: "Fresco de jardín", outside: false, parts: [{ surface: "walls", color: "soft-sage" }, { surface: "trim", color: "soft-white" }, { surface: "cabinets", color: "hunter-green" }] },
  { id: "limestone", en: "Texas limestone", es: "Piedra caliza", outside: true, parts: [{ surface: "siding", color: "sand" }, { surface: "ext_trim", color: "warm-white" }, { surface: "front_door", color: "bronze" }] },
  { id: "classic-white", en: "Classic white house", es: "Casa blanca clásica", outside: true, parts: [{ surface: "siding", color: "bright-white" }, { surface: "ext_trim", color: "soft-black" }, { surface: "front_door", color: "barn-red" }] },
  { id: "modern-dark", en: "Modern dark", es: "Moderno oscuro", outside: true, parts: [{ surface: "siding", color: "charcoal" }, { surface: "ext_trim", color: "soft-white" }, { surface: "front_door", color: "teal" }] },
  { id: "cottage", en: "Cottage blue", es: "Cabaña azul", outside: true, parts: [{ surface: "siding", color: "slate-blue" }, { surface: "ext_trim", color: "bright-white" }, { surface: "front_door", color: "mustard" }] },
];

/** The quick questions. Keys are sent; labels are shown. Code only, so the AI never sees free text it did not need. */
export const QUESTIONS = {
  room: { en: "Which space?", es: "¿Qué espacio?", options: { living: ["Living room", "Sala"], kitchen: ["Kitchen", "Cocina"], bedroom: ["Bedroom", "Recámara"], bath: ["Bathroom", "Baño"], office: ["Office", "Oficina"], outside: ["Outside of the house", "Afuera de la casa"] } },
  floor: { en: "What is staying?", es: "¿Qué se queda igual?", options: { light_wood: ["Light wood floors", "Piso de madera clara"], mid_wood: ["Medium wood", "Madera media"], dark_wood: ["Dark wood", "Madera oscura"], gray_tile: ["Gray tile or stone", "Piso gris o piedra"], beige_tile: ["Beige tile or carpet", "Piso o alfombra beige"], brick: ["Red brick or stone (outside)", "Ladrillo rojo o piedra (afuera)"] } },
  light: { en: "How much light?", es: "¿Cuánta luz?", options: { sunny: ["Lots of sun", "Mucho sol"], medium: ["Some light", "Algo de luz"], dim: ["Not much light", "Poca luz"] } },
  feel: { en: "How should it feel?", es: "¿Cómo quiere que se sienta?", options: { calm: ["Calm", "Tranquilo"], cozy: ["Cozy", "Acogedor"], bright: ["Bright and fresh", "Luminoso y fresco"], bold: ["Bold", "Atrevido"] } },
} as const;
