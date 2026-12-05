import type { CategoryId } from "@shared/catalog";

// Text of the product-line pages (/productos/<línea>/). Every sentence restates what the company's own technical sheets
// (2009-2011) say about the line (use, material, finish, installation) or what the site already says (no online prices, made to
// measure, the colour is in the last two digits of the reference). Nothing here is new data about the products.
export interface Faq {
  q: string;
  a: string;
}
export interface CategoryPage {
  /** Search-result title (fitted to 60 characters in the page). */
  seoTitle: string;
  /** Meta description, 155 characters at most. */
  metaDescription: string;
  h1: string;
  intro: string[];
  faqs: Faq[];
}

export const LINE_PAGES: Partial<Record<CategoryId, CategoryPage>> = {
  "bandejas-portacables": {
    seoTitle: "Bandejas portacables en Medellín | Ceygom",
    metaDescription: "Bandejas portacables, cruces, tes, curvas y reducciones en acero frío, galvanizadas o con pintura electrostática. Vea la ficha y cotice en línea.",
    h1: "Bandejas portacables para ordenar cables de energía y datos",
    intro: [
      "Las bandejas portacables alojan de manera ordenada y estructurada los cables de energía y datos, facilitan las derivaciones y hacen más cómodo y eficiente el mantenimiento de las redes, según la ficha técnica.",
      "Se fabrican a partir de perfiles de acero frío (cold-rolled) calibres 20 y 18. Los rieles se ofrecen en dos alturas, 85 mm y 55 mm, y los tramos rectos en longitudes de 2,4 m. Pueden incluir una división para separar cables de energía y datos.",
      "Además de los tramos rectos hay accesorios: cruces, tes, curvas horizontales y verticales y reducciones. Se presentan galvanizadas o con pintura electrostática en polvo.",
    ],
    faqs: [
      { q: "¿Qué capacidad de carga tienen?", a: "Depende del vano: simple (sin juntas de unión), doble (una junta) o múltiple (dos o más juntas). Los valores están en la ficha técnica de cada producto." },
      { q: "¿Qué incluyen los tramos rectos?", a: "Incluyen dos platinas de unión para sujetar con tornillos de 1/4 × 1/2 con tuerca." },
      { q: "¿Cómo se instalan?", a: "Según la necesidad de la obra, que define el tipo de soporte y anclaje. Todas las secciones deben unirse con tornillos y puentes de unión para la conexión eléctrica a tierra." },
    ],
  },
  canaletas: {
    seoTitle: "Canaletas metálicas en Medellín | Ceygom",
    metaDescription: "Canaletas metálicas con división para datos y energía, curvas, tes, cruces y tapas de salida. Galvanizadas o con pintura electrostática. Cotice en línea.",
    h1: "Canaletas metálicas para cables de datos y energía",
    intro: [
      "Las canaletas alojan de manera ordenada y estructurada los cables de datos y energía, y hacen más económicos y eficientes los cambios en los puntos de red y de energía, según la ficha técnica.",
      "Cada canaleta es una canal en C de lámina de acero frío (cold-rolled) calibres 22 y 20, con una división soldada para separar los cables de datos y de energía. Incluye dos platinas de unión, soldadas o para fijar con tornillos.",
      "La línea tiene curvas horizontales y verticales, tes, cruces para ductos y tapas de salida (sencillas, dobles y triples) para dar salidas de energía o de datos en un sistema de cableado estructurado.",
    ],
    faqs: [
      { q: "¿Cómo se instalan las canaletas?", a: "Las formas más comunes son como zócalo y colgadas con soportes, como las bandejas portacables. Todas las secciones deben unirse con tornillos y puentes de unión para la conexión eléctrica a tierra." },
      { q: "¿Qué capacidad de carga tienen?", a: "Se calcula según las dimensiones de la canaleta y la cantidad de soportes que se usen en la instalación." },
      { q: "¿Qué acabados hay?", a: "Galvanizado o pintura electrostática en polvo, resistente al golpe, al rayado y al doblez." },
    ],
  },
  "racks-comunicaciones": {
    seoTitle: "Racks y accesorios de 19 pulgadas | Ceygom Medellín",
    metaDescription: "Racks de piso y de pared, bandejas y multitomas de 19 pulgadas, patch panels, organizadores y bandejas para fibra óptica. Ficha técnica y cotización.",
    h1: "Racks y accesorios de 19 pulgadas para equipos de datos y telecomunicaciones",
    intro: [
      "Los racks protegen los equipos de posibles daños por impacto o suciedad y controlan el acceso de personal no autorizado. Según la ficha técnica son ideales para montar patch panels, bandejas y equipos electrónicos de datos y telecomunicaciones.",
      "Se fabrican en acero frío (cold-rolled) con pintura electrostática en polvo, de gran resistencia al golpe y al rayado; el calibre de cada producto está en su ficha (el rack de piso es calibre 18, 1,21 mm). En los racks de piso, los cuatro parales permiten graduar la altura y la profundidad de los equipos.",
      "La línea incluye también bandejas y multitomas de 19 pulgadas, patch panels, organizadores tipo varilla y bandejas para fibra óptica. Las multitomas energizan los equipos dentro del gabinete y tienen polo a tierra.",
    ],
    faqs: [
      { q: "¿Cómo se montan las bandejas y los patch panels?", a: "En los parales del rack, con cuatro tornillos de 3/16 × 3/8, en la posición que se requiera." },
      { q: "¿Qué corriente soportan las multitomas?", a: "Las tomas utilizadas soportan 15 A, según la ficha técnica." },
      { q: "¿Puedo pedir otra medida de rack?", a: "Sí. Fabricamos a medida: envíenos su plano o croquis y le mostramos el modelo en 3D antes de fabricar." },
    ],
  },
  "linea-electrica": {
    seoTitle: "Gabinetes y celdas eléctricas en Medellín | Ceygom",
    metaDescription: "Celdas para seccionador y transformador, equipo de medida y protección, gabinetes de contadores, encerramientos y gabinetes de gas e incendio.",
    h1: "Gabinetes, celdas y encerramientos metálicos para redes eléctricas",
    intro: [
      "Los gabinetes y encerramientos permiten distribuir la energía de manera eficiente, segura y ordenada hacia los circuitos del sistema eléctrico, proteger los equipos de posibles daños por impacto o suciedad y controlar el acceso de personal no autorizado, según las fichas técnicas.",
      "Las fichas de las celdas, del equipo de medida y protección, de los gabinetes de contadores y de los ML indican acero frío (cold-rolled) calibre 18 (1,21 mm) con pintura electrostática en polvo, de gran resistencia al golpe y al rayado.",
      "La línea reúne celdas para seccionador y para transformadores, equipo de medida y protección, gabinetes de contadores, ML de protección, encerramientos metálicos y gabinetes de gas y de incendio.",
    ],
    faqs: [
      { q: "¿Las dimensiones son fijas?", a: "En el equipo de medida y protección, las dimensiones se establecen según la necesidad del cliente y la cantidad de circuitos. En otros productos, la ficha técnica indica las medidas." },
      { q: "¿Dónde se pueden instalar?", a: "Las fichas de los encerramientos, los ML y los gabinetes de contadores indican instalación interior-exterior y fijan las condiciones de operación (temperatura y humedad relativa)." },
      { q: "¿Puedo pedir un gabinete a medida?", a: "Sí. Fabricamos a medida: envíenos su plano o necesidad y le mostramos el modelo en 3D antes de fabricar." },
    ],
  },
  soportes: {
    seoTitle: "Soportes para bandejas y canaletas | Ceygom Medellín",
    metaDescription: "Soportes aéreo, peldaño, plancha, repisa y universal para bandejas portacables y canalizaciones. Acero frío, galvanizados o con pintura electrostática.",
    h1: "Soportes metálicos para canalizaciones y bandejas portacables",
    intro: [
      "Los soportes se utilizan para sostener sistemas de canalizaciones y bandejas portacables. La capacidad de carga del soporte es igual a la de las bandejas portacables, según la ficha técnica.",
      "Se fabrican a partir de láminas de acero frío (cold-rolled) calibres 20 y 18, galvanizados o con pintura electrostática en polvo resistente al golpe, al rayado y al doblez.",
      "La línea tiene cinco tipos: aéreo, peldaño, plancha, repisa y universal.",
    ],
    faqs: [
      { q: "¿Dónde se instalan?", a: "Los soportes se instalan a un cuarto del vano para optimizar la capacidad de carga del vano." },
      { q: "¿Cómo se sujetan?", a: "Depende del tipo. Los soportes aéreos se instalan con espárragos de 3/8 o 1/2 sujetos a la losa; los de repisa, con pernos a la pared." },
    ],
  },
};
