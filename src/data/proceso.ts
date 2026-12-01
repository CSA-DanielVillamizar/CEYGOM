// The five steps of "Lo ve en 3D antes de que lo fabriquemos", shared by Inicio and Empresa.
export interface ProcessStep {
  n: string;
  title: string;
  text: string;
}

const MANUFACTURING_DEFAULT = "Producimos en nuestra planta de la Unidad Industrial de Belén, en Medellín.";

/** `manufacturing` replaces the text of step 4 once the client confirms the real list of processes (see src/data/empresa.ts). */
export function processSteps(manufacturing?: string): ProcessStep[] {
  return [
    { n: "01", title: "Requerimiento", text: "Nos envía su plano, croquis o la referencia del catálogo, con medidas, cantidad y fecha." },
    { n: "02", title: "Diseño 3D", text: "Ingeniería modela piezas, acabados y ensamble." },
    { n: "03", title: "Aprobación", text: "Usted revisa el modelo y el plano acotado. Ajustamos lo necesario antes de producir." },
    { n: "04", title: "Fabricación", text: manufacturing ?? MANUFACTURING_DEFAULT },
    { n: "05", title: "Entrega", text: "El producto sale identificado y listo para instalar." },
  ];
}

// "Por qué Ceygom": promise of each pillar, from the brand strategy (brand-strategy/02-posicionamiento-y-arquitectura.md).
// The proof column of that document (named developments, plant photos, lead times) is NOT published until the client provides it.
export const WHY_CEYGOM = [
  { title: "A medida, sin improvisar", text: "Lo que llega a obra encaja: medidas, perforaciones, troqueles, puertas, ventilación." },
  { title: "Lo ve antes de fabricarse", text: "Render y plano para aprobar; menos reprocesos, menos costo, menos tiempo." },
  { title: "Fabricante directo", text: "Interlocución con quien fabrica: respuesta rápida, control de calidad, repuestos y ajustes." },
] as const;
