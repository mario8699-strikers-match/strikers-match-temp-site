type WelcomeLanguage = 'en' | 'es' | 'ru';

interface FighterWelcomeEmailInput {
  fullName: string;
  language?: string | null;
  editProfileUrl: string;
  publicProfileUrl: string;
}

interface WelcomeCopy {
  subject: string;
  greeting: string;
  body: string;
  profileLinkIntro: string;
  visibilityNote: string;
  completeCta: string;
  publicLinkLabel: string;
}

const COPY: Record<WelcomeLanguage, WelcomeCopy> = {
  en: {
    subject: 'Welcome to StrikersMatch',
    greeting: 'Welcome to StrikersMatch, {{name}}!',
    body: 'We recommend completing your profile with up-to-date information and a high-quality photo. The goal of StrikersMatch is to help you find opponents, organizations, or sponsors, enabling you to advance in combat sports and gain visibility among international organizations.',
    profileLinkIntro: 'Here is the unique link to your profile—feel free to share it on your social media!',
    visibilityNote: 'Your public link becomes visible after you complete the required profile information.',
    completeCta: 'Complete my profile',
    publicLinkLabel: 'My unique profile link',
  },
  es: {
    subject: 'Te damos la bienvenida a StrikersMatch',
    greeting: '¡Te damos la bienvenida a StrikersMatch, {{name}}!',
    body: 'Te recomendamos completar tu perfil con información actualizada y una foto de alta calidad. El objetivo de StrikersMatch es ayudarte a encontrar rivales, organizaciones o patrocinadores para avanzar en los deportes de combate y obtener visibilidad ante organizaciones internacionales.',
    profileLinkIntro: 'Este es el enlace único de tu perfil. ¡Compártelo en tus redes sociales!',
    visibilityNote: 'Tu enlace público será visible cuando completes la información obligatoria del perfil.',
    completeCta: 'Completar mi perfil',
    publicLinkLabel: 'Enlace único de mi perfil',
  },
  ru: {
    subject: 'Добро пожаловать в StrikersMatch',
    greeting: 'Добро пожаловать в StrikersMatch, {{name}}!',
    body: 'Рекомендуем заполнить профиль актуальной информацией и добавить качественную фотографию. Цель StrikersMatch — помочь вам находить соперников, организации и спонсоров, развиваться в единоборствах и становиться заметнее для международных организаций.',
    profileLinkIntro: 'Вот уникальная ссылка на ваш профиль — вы можете поделиться ею в социальных сетях!',
    visibilityNote: 'Публичная ссылка станет доступна после заполнения обязательной информации профиля.',
    completeCta: 'Заполнить профиль',
    publicLinkLabel: 'Уникальная ссылка на профиль',
  },
};

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

export function buildFighterWelcomeEmail({
  fullName,
  language,
  editProfileUrl,
  publicProfileUrl,
}: FighterWelcomeEmailInput) {
  const locale: WelcomeLanguage = language === 'es' || language === 'ru' ? language : 'en';
  const copy = COPY[locale];
  const safeName = escapeHtml(fullName.trim() || 'fighter');
  const greeting = copy.greeting.replace('{{name}}', fullName.trim() || 'fighter');

  const text = [
    greeting,
    '',
    copy.body,
    '',
    copy.profileLinkIntro,
    publicProfileUrl,
    '',
    copy.visibilityNote,
    '',
    `${copy.completeCta}: ${editProfileUrl}`,
  ].join('\n');

  const html = `
    <div style="background:#f4f4f5;padding:32px 16px;font-family:Arial,Helvetica,sans-serif;color:#18181b">
      <div style="max-width:620px;margin:0 auto;background:#ffffff;border-top:5px solid #C0001E;padding:32px">
        <p style="margin:0 0 8px;color:#C0001E;font-size:12px;font-weight:700;letter-spacing:2px;text-transform:uppercase">StrikersMatch</p>
        <h1 style="margin:0 0 20px;font-size:28px;line-height:1.15">${escapeHtml(copy.greeting).replace('{{name}}', safeName)}</h1>
        <p style="margin:0 0 20px;font-size:16px;line-height:1.65;color:#3f3f46">${escapeHtml(copy.body)}</p>
        <p style="margin:0 0 12px;font-size:16px;line-height:1.65;color:#3f3f46">${escapeHtml(copy.profileLinkIntro)}</p>
        <p style="margin:0 0 20px;word-break:break-all"><a href="${escapeHtml(publicProfileUrl)}" style="color:#C0001E;font-weight:700">${escapeHtml(copy.publicLinkLabel)}</a></p>
        <p style="margin:0 0 24px;font-size:13px;line-height:1.55;color:#71717a">${escapeHtml(copy.visibilityNote)}</p>
        <a href="${escapeHtml(editProfileUrl)}" style="display:inline-block;background:#C0001E;color:#ffffff;text-decoration:none;padding:14px 20px;font-size:13px;font-weight:700;letter-spacing:1px;text-transform:uppercase">${escapeHtml(copy.completeCta)}</a>
      </div>
    </div>`;

  return { subject: copy.subject, text, html };
}
