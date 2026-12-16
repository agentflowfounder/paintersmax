/**
 * Every app screen that has an explainer page (https://paintersmax.app/explain/<id>).
 * Rogelio 2026-12-14: "turn every clickable, button, layout, guide into a clear page that gives more details.
 * We will edit that later once we have enough data." So each screen starts with placeholder text, and the owner
 * rewrites any of it from the explainer page itself (Edit buttons, admin only).
 *
 * `paths` are the addresses that open the screen (the first one is shown as its full link).
 * `files` are the files in public/ that tools/explain-scan.mjs reads to list the buttons, boxes and sections.
 * After adding a screen or changing buttons, run: node tools/explain-scan.mjs  (it rewrites src/explain-items.ts).
 */

export type ScreenGroup = "home" | "work" | "prices" | "money" | "marketing" | "studio" | "business" | "help" | "admin";

export interface Screen {
  id: string;
  group: ScreenGroup;
  paths: string[];
  title: { en: string; es: string };
  summary: { en: string; es: string };
  files: string[];
  admin?: boolean;
}

export const GROUPS: { id: ScreenGroup; en: string; es: string }[] = [
  { id: "home", en: "Home", es: "Inicio" },
  { id: "work", en: "Work", es: "Trabajo" },
  { id: "prices", en: "Estimates and prices", es: "Presupuestos y precios" },
  { id: "money", en: "Money", es: "Dinero" },
  { id: "marketing", en: "Marketing", es: "Mercadeo" },
  { id: "studio", en: "Studio", es: "Estudio" },
  { id: "business", en: "My business", es: "Mi negocio" },
  { id: "help", en: "Help corner", es: "Rincón de ayuda" },
  { id: "admin", en: "Admin (PaintersMax team only)", es: "Administración (solo equipo PaintersMax)" },
];

const s = (
  id: string,
  group: ScreenGroup,
  paths: string[],
  en: string,
  es: string,
  sumEn: string,
  sumEs: string,
  files: string[],
  admin = false,
): Screen => ({ id, group, paths, title: { en, es }, summary: { en: sumEn, es: sumEs }, files, ...(admin ? { admin: true } : {}) });

export const SCREENS: Screen[] = [
  s("dashboard", "home", ["/dashboard"], "Home", "Inicio", "Your starting point: new leads, signatures and what needs you today.", "Su punto de partida: clientes nuevos, firmas y lo que necesita su atención hoy.", ["dashboard.html"]),
  s("jobs", "work", ["/jobs"], "Jobs", "Trabajos", "Every job from first call to final payment: estimates, photos, signatures and notes.", "Cada trabajo desde la primera llamada hasta el pago final: presupuestos, fotos, firmas y notas.", ["jobs.html", "newbid.js"]),
  s("calendar", "work", ["/calendar"], "Calendar", "Calendario", "Your site visits and work days on one calendar.", "Sus visitas y días de trabajo en un solo calendario.", ["calendar.html"]),
  s("reminders", "work", ["/reminders"], "Reminders", "Recordatorios", "Follow-ups and to-dos so nothing slips.", "Seguimientos y pendientes para que nada se le pase.", ["reminders.html"]),
  s("crew", "work", ["/crew"], "Crew", "Equipo", "Your crew members, their hours and their pay.", "Los miembros de su equipo, sus horas y su pago.", ["crew.html"]),
  s("vehicles", "work", ["/vehicles"], "Trucks and vehicles", "Camionetas y vehículos", "Your trucks, mileage and upkeep.", "Sus camionetas, millaje y mantenimiento.", ["vehicles.html"]),
  s("prices", "prices", ["/app"], "My prices", "Mis precios", "The prices PaintersMax uses to build your estimates.", "Los precios que PaintersMax usa para armar sus presupuestos.", ["app.html"]),
  s("builders", "prices", ["/builders"], "Builder rates", "Tarifas para constructores", "Rate sheets for builders and general contractors.", "Hojas de tarifas para constructores y contratistas generales.", ["builders.html"]),
  s("materials", "prices", ["/materials"], "Materials and tools", "Materiales y herramientas", "Your list of materials and tools, with what they cost you.", "Su lista de materiales y herramientas, con lo que le cuestan.", ["materials.html"]),
  s("vendors", "prices", ["/vendors"], "Paint stores and prices", "Tiendas de pintura y precios", "The paint stores you buy from and their prices.", "Las tiendas de pintura donde compra y sus precios.", ["vendors.html"]),
  s("records", "money", ["/records"], "Records", "Registros", "Expenses, receipts, mileage and files for your accountant.", "Gastos, recibos, millaje y archivos para su contador.", ["records.html"]),
  s("pulse", "money", ["/pulse", "/analysis"], "Business health", "Salud del negocio", "How the business is doing: money in, money out and trends.", "Cómo va el negocio: dinero que entra, dinero que sale y tendencias.", ["pulse.html", "analysis.html"]),
  s("site", "marketing", ["/site", "/device-preview"], "My website", "Mi sitio web", "Build, change and publish your company website.", "Arme, cambie y publique el sitio web de su empresa.", ["site.html", "device-preview.html"]),
  s("citypages", "marketing", ["/citypages"], "City pages", "Páginas por ciudad", "Pages that help customers in each town find you.", "Páginas que ayudan a los clientes de cada ciudad a encontrarlo.", ["citypages.html"]),
  s("brand", "marketing", ["/brand"], "Brand kit and campaigns", "Kit de marca y campañas", "Your logo, colors, flyers, emails and campaigns.", "Su logo, colores, volantes, correos y campañas.", ["brand.html"]),
  s("import", "marketing", ["/import"], "Import customers", "Importar clientes", "Bring in your customer list from a spreadsheet or another app.", "Traiga su lista de clientes desde una hoja de cálculo u otra aplicación.", ["import.html"]),
  s("ai-studio", "studio", ["/ai-studio"], "AI Studio", "Estudio de IA", "AI tools for pictures and words for your business.", "Herramientas de IA para imágenes y textos de su negocio.", ["ai-studio.html", "aithumbs.js"]),
  s("colors", "studio", ["/colors"], "Color preview", "Vista previa de colores", "Show a customer a color on their own wall before you paint.", "Muéstrele al cliente un color en su propia pared antes de pintar.", ["colors.html"]),
  s("media-studio", "studio", ["/media-studio"], "Media Studio", "Estudio de medios", "Make, edit and share videos and pictures with your photos, words, music and voice.", "Haga, edite y comparta videos e imágenes con sus fotos, palabras, música y voz.", ["media-studio.html", "mediastudio.js"]),
  s("logo-studio", "studio", ["/logo-studio"], "Logo studio", "Estudio de logos", "Make or change your company logo.", "Haga o cambie el logo de su empresa.", ["logo-studio.html", "logostudio.js"]),
  s("profile", "business", ["/profile"], "My profile", "Mi perfil", "Your name, photo, language and sign-in details.", "Su nombre, foto, idioma y datos para entrar.", ["profile.html"]),
  s("insurance", "business", ["/insurance", "/insurance-guide"], "Insurance", "Seguro", "Your insurance policy, proof of insurance for customers and the insurance guide.", "Su póliza de seguro, el comprobante para clientes y la guía de seguros.", ["insurance.html", "insurance-guide.html"]),
  s("grow", "business", ["/grow"], "Grow your business", "Haga crecer su negocio", "Ideas and tools to win more work.", "Ideas y herramientas para ganar más trabajo.", ["grow.html"]),
  s("credits", "business", ["/credits"], "Plan and AI credits", "Plan y créditos de IA", "Your plan, your AI credits and how to get more.", "Su plan, sus créditos de IA y cómo conseguir más.", ["credits.html"]),
  s("help", "help", ["/help"], "Help", "Ayuda", "Ask a question or browse the guide.", "Haga una pregunta o revise la guía.", ["help.html"]),
  s("your-signin", "help", ["/your-signin"], "Your sign-in", "Su acceso", "See which devices are signed in to your account, sign one out, sign out all of them, and see your sign-in history.", "Vea qué dispositivos tienen la sesión abierta en su cuenta, cierre uno, cierre todos y vea su historial de accesos.", ["your-signin.html"]),
  s("callus", "help", ["/callus"], "Call us", "Llámenos", "Ask the AI helper first, ask for a call back from a person, and find free Life help lines.", "Pregunte primero al asistente de IA, pida que una persona le devuelva la llamada y encuentre líneas gratuitas de Ayuda para la vida.", ["callus.html"]),
  s("lessons", "help", ["/lessons"], "Lessons", "Lecciones", "Short lessons on running a painting business.", "Lecciones cortas para manejar un negocio de pintura.", ["lessons.html"]),
  s("feedback", "help", ["/feedback"], "Feedback", "Comentarios", "Tell us about a problem, an idea or a question.", "Cuéntenos de un problema, una idea o una pregunta.", ["feedback.html"]),
  s("admin", "admin", ["/admin"], "Admin", "Administración", "The PaintersMax control room: clients, plans, credits, domains, websites and settings.", "El centro de control de PaintersMax: clientes, planes, créditos, dominios, sitios web y ajustes.", ["admin.html", "admincp.js", "stripecheck.js"], true),
  s("marketing-admin", "admin", ["/marketing-admin"], "Marketing studio", "Estudio de mercadeo", "Where the PaintersMax team makes marketing for painters: logos, help videos, campaigns.", "Donde el equipo de PaintersMax hace el mercadeo para pintores: logos, videos de ayuda, campañas.", ["marketing-admin.html", "marketing-help.js"], true),
  s("sites-admin", "admin", ["/sites-admin"], "Client websites", "Sitios web de clientes", "Every client website and the painter directory.", "Todos los sitios web de clientes y el directorio de pintores.", ["sites-admin.html"], true),
  s("templates-admin", "admin", ["/templates-admin"], "Website templates", "Plantillas de sitio web", "The website designs painters can pick from.", "Los diseños de sitio web que los pintores pueden escoger.", ["templates-admin.html"], true),
  s("keys-admin", "admin", ["/keys-admin"], "Keys and settings", "Claves y ajustes", "Every key, setting and storage PaintersMax runs on: what it does, who uses it, what it costs and whether it is set.", "Cada clave, ajuste y almacenamiento con que funciona PaintersMax: qué hace, quién lo usa, cuánto cuesta y si está puesto.", ["keys-admin.html"], true),
  s("access-admin", "admin", ["/access-admin"], "Access help", "Ayuda de acceso", "Locked-out requests (one person checks, a different person approves) and private claim links for demo sites.", "Solicitudes de personas que no pueden entrar (una persona revisa y otra aprueba) y enlaces privados para reclamar sitios de demostración.", ["access-admin.html"], true),
  s("callus-admin", "admin", ["/callus-admin"], "Call requests", "Solicitudes de llamada", "Painters who asked for a call back, and the help line settings.", "Pintores que pidieron que les devolvieran la llamada, y los ajustes de la línea de ayuda.", ["callus-admin.html"], true),
  s("studio-pass", "admin", ["/studio-pass"], "Color Studio test links", "Enlaces de prueba del Color Studio", "Test links that let owners try Color Studio on each plan.", "Enlaces de prueba para que los dueños prueben el Color Studio en cada plan.", ["studio-pass.html"], true),
  s("forms-admin", "admin", ["/forms-admin"], "Estimate forms", "Formularios de presupuesto", "Every estimate request that came in from client websites.", "Cada solicitud de presupuesto que llegó desde los sitios web de los clientes.", ["forms-admin.html"], true),
];

export const screenById = (id: string) => SCREENS.find((x) => x.id === id) ?? null;

/** The screen a page address belongs to (/explain pages and unknown pages have none). */
export function screenForPath(path: string): Screen | null {
  const p = (path || "/").replace(/\.html$/, "").replace(/\/$/, "") || "/";
  return SCREENS.find((x) => x.paths.includes(p)) ?? null;
}

export type ItemKind = "button" | "link" | "choice" | "box" | "check" | "picture" | "section" | "column" | "field";
export const ITEM_KINDS: ItemKind[] = ["button", "link", "choice", "box", "check", "picture", "section", "column", "field"];

/** One stable name per thing on a screen: its kind plus its words, e.g. "button:create-client-and-email-sign-in-link". */
export function itemKey(kind: string, label: string): string {
  const slug = String(label || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/, "");
  return slug ? `${kind}:${slug}` : "";
}
