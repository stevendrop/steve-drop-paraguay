// Actualización de textos guardados en la base (diciembre de 2026). Se aplica una sola vez.
// Solo cambia un texto si sigue igual al anterior: lo que se haya editado desde el panel se respeta.
const VERSION = 1;

const HERO_SUBTITLE = [
  'Aprende el mismo sistema que me permitió vivir completamente del Dropshipping desde diciembre de 2025 y que ya ayudó a más de 200 alumnos a construir negocios reales.',
  'Para quienes empiezan de cero o ya lo intentaron y no tuvieron resultados. Te acompaño en vivo cada domingo y tienes una IA que te ayuda a escribir tus anuncios. Ya se formaron más de 200 alumnos.'
];

const TAGLINES = {
  'Aprende el sistema': 'Lo haces tú, con mentoría grupal en vivo',
  'Acelera tus resultados': 'Lo hacemos juntos, con mentoría 1 a 1',
  'Escala tu negocio': 'Mi acompañamiento más cercano, durante 6 meses'
};

const FEATURES = {
  'Acceso a automatzaciones de mensajeria': 'Acceso a automatizaciones de mensajería',
  'Productos ganadores x 30 dias': 'Productos ganadores por 30 días',
  'Importacion desde china': 'Importación desde China'
};

const RENEWAL = 'Después del primer mes, sigues por 45.500 Gs al mes';

const ACCESS_ANSWER = [
  'El acceso al curso es de por vida. La comunidad, soporte y mentorías dependen del nivel que elijas.',
  'Depende de tu nivel: 1 mes en Inicio, 3 meses en Pro y 6 meses en Elite. En Inicio, después del primer mes puedes seguir por 45.500 Gs al mes: es un monto simbólico para saber que sigues en el camino.'
];

const NEW_FAQS = [
  {
    id: 'faq-desde-cero',
    question: '¿Me sirve si empiezo de cero o si ya lo intenté y no me funcionó?',
    answer: 'Sí, la formación está pensada para esos dos casos. Si empiezas de cero, vas paso a paso. Si ya lo intentaste, en las mentorías revisamos qué hiciste y qué conviene cambiar.'
  },
  {
    id: 'faq-publicidad',
    question: '¿Cuánto dinero necesito para empezar?',
    answer: 'Aparte del valor de la formación, te recomiendo tener unos 200.000 Gs para publicidad. Con ese monto ya puedes probar tus primeros anuncios y buscar tus primeras ventas. No es una garantía: depende del producto, del anuncio y de cómo apliques el método.'
  },
  {
    id: 'faq-no-vendo',
    question: '¿Qué pasa si no vendo?',
    answer: 'Al principio puede pasar: no todos los productos funcionan a la primera. Mientras tengas tu acceso activo, traes tu producto y tus anuncios a la mentoría del domingo, vemos qué está fallando y sales con el próximo paso claro. No prometemos ventas garantizadas, pero no vas a estar solo para corregir.'
  },
  {
    id: 'faq-reembolso',
    question: '¿Hay reembolsos?',
    answer: 'No. Como el contenido y las herramientas son digitales, no hacemos reembolsos. Si tienes dudas, escríbenos por WhatsApp antes de inscribirte y te ayudamos a elegir tu nivel.'
  }
];

function updateContent(db) {
  const next = structuredClone(db);

  if (next.hero?.subtitle === HERO_SUBTITLE[0]) next.hero.subtitle = HERO_SUBTITLE[1];

  for (const plan of next.plans || []) {
    plan.tagline = TAGLINES[plan.tagline] || plan.tagline;
    if (!Array.isArray(plan.features)) continue;
    plan.features = plan.features.map(f => FEATURES[f] || f);
    if (plan.name === 'Inicio' && !plan.features.includes(RENEWAL)) plan.features.push(RENEWAL);
  }

  if (!Array.isArray(next.faqs)) next.faqs = [];
  for (const faq of next.faqs) {
    if (faq.answer === ACCESS_ANSWER[0]) faq.answer = ACCESS_ANSWER[1];
  }
  const missing = NEW_FAQS.filter(n => !next.faqs.some(f => f.id === n.id));
  next.faqs = [...missing.map(f => ({ ...f })), ...next.faqs];

  return next;
}

module.exports = { VERSION, updateContent };
