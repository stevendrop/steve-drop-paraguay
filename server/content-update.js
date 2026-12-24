// Actualizaciones de textos guardados en la base (diciembre de 2026). Cada versión se aplica una sola vez.
// Solo cambia un texto si sigue igual al anterior: lo que se haya editado desde el panel se respeta.
const VERSION = 3;

const HERO_SUBTITLE = [
  'Aprende el mismo sistema que me permitió vivir completamente del Dropshipping desde diciembre de 2025 y que ya ayudó a más de 200 alumnos a construir negocios reales.',
  'Para quienes empiezan de cero o ya lo intentaron y no tuvieron resultados. Te acompaño en vivo cada domingo y tienes una IA que te ayuda a escribir tus anuncios. Ya se formaron más de 200 alumnos.',
  'Para quienes empiezan de cero o ya lo intentaron y no tuvieron resultados. Te acompaño en vivo cada domingo y tienes una IA que te ayuda a escribir tus anuncios. Ya se formaron más de 500 emprendedores en menos de 12 meses.'
];

const HERO_BADGE = ['Formación premium · Paraguay', 'Formación online con Dropi'];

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

const RENEWAL = 'Después del primer mes, sigues con todo por 45.500 Gs al mes';

const ACCESS_ANSWER = [
  'El acceso al curso es de por vida. La comunidad, soporte y mentorías dependen del nivel que elijas.',
  'Depende de tu nivel: 1 mes en Inicio, 3 meses en Pro y 6 meses en Elite. Después, en Inicio sigues con todos los beneficios por 45.500 Gs al mes, un monto simbólico para saber que sigues en el camino. En Pro y Elite, por ese mismo monto sigues con el curso y la comunidad; si también quieres mantener el acompañamiento, se paga el valor completo del nivel.'
];

const ACTIVATION_ANSWER = [
  'En el momento: apenas confirmamos tu comprobante de pago, activamos tu acceso.',
  'En el momento. Después de subir tu comprobante, nos envías tus datos por WhatsApp con un botón. Apenas confirmamos el pago, te llega el acceso a tu correo electrónico. Si no lo ves, mira también en la carpeta de spam.'
];

const NEW_FAQS = [
  {
    id: 'faq-desde-cero',
    question: '¿Me sirve si empiezo de cero o si ya lo intenté y no me funcionó?',
    answer: 'Sí, la formación está pensada para esos dos casos. Si empiezas de cero, vas paso a paso. Si ya lo intentaste, en las mentorías revisamos qué hiciste y qué conviene cambiar.'
  },
  {
    id: 'faq-otro-pais',
    question: '¿Puedo entrar si vivo fuera de Paraguay?',
    answer: 'Sí. El curso, la comunidad y las mentorías son en línea, así que puedes entrar desde cualquier país. Escríbenos por WhatsApp antes de pagar y te decimos cómo aplicarlo donde vives y cómo hacer el pago.'
  },
  {
    id: 'faq-publicidad',
    question: '¿Cuánto dinero necesito para empezar?',
    answer: 'Aparte del valor de la formación, te recomiendo tener unos 210.000 Gs para publicidad. Con ese monto ya puedes probar tus primeros anuncios y buscar tus primeras ventas. No es una garantía: depende del producto, del anuncio y de cómo apliques el método.'
  },
  {
    id: 'faq-no-vendo',
    question: '¿Qué pasa si no vendo?',
    answer: 'Al principio puede pasar: no todos los productos funcionan a la primera. Mientras tengas tu acceso activo, traes tu producto y tus anuncios a la mentoría del domingo, vemos qué está fallando y sales con el próximo paso claro. No prometemos ventas garantizadas, pero no vas a estar solo para corregir.'
  },
  {
    id: 'faq-activacion',
    question: '¿Cuándo recibo mi acceso?',
    answer: ACTIVATION_ANSWER[0]
  },
  {
    id: 'faq-reembolso',
    question: '¿Hay reembolsos?',
    answer: 'No. Debido al acceso digital inmediato al contenido, las herramientas y la comunidad, no se efectúan reembolsos. Los resultados dependen de cada persona: los logros que mostramos son casos individuales y no garantizamos resultados económicos específicos. Si tienes dudas, escríbenos por WhatsApp antes de inscribirte.'
  }
];

function updateContent(db, from = 0) {
  const next = structuredClone(db);
  if (from < 1) version1(next);
  if (from < 2 && next.hero) {
    if (next.hero.subtitle === HERO_SUBTITLE[1]) next.hero.subtitle = HERO_SUBTITLE[2];
    if (next.hero.liveSubtitle) next.hero.liveSubtitle = next.hero.liveSubtitle.replace('Solo para alumnos', 'Solo para emprendedores');
  }
  if (from < 3) {
    for (const faq of next.faqs || []) {
      if (faq.answer === ACTIVATION_ANSWER[0]) faq.answer = ACTIVATION_ANSWER[1];
    }
  }
  return next;
}

function version1(next) {
  if (next.hero?.subtitle === HERO_SUBTITLE[0]) next.hero.subtitle = HERO_SUBTITLE[1];

  if (next.hero?.badge === HERO_BADGE[0]) next.hero.badge = HERO_BADGE[1];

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
}

module.exports = { VERSION, updateContent };
