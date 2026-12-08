type InvitationLanguage = 'en' | 'es' | 'ru';

interface FighterCreatorInvitationEmailInput {
  fullName: string;
  language?: string | null;
  setPasswordUrl: string;
  publicProfileUrl: string;
}

interface InvitationCopy {
  subject: string;
  greeting: string;
  accountCreated: string;
  passwordHelp: string;
  passwordCta: string;
  profileHelp: string;
  profileCta: string;
  safety: string;
}

const COPY: Record<InvitationLanguage, InvitationCopy> = {
  en: {
    subject: 'Your StrikersMatch fighter profile is ready',
    greeting: 'Welcome to StrikersMatch, {{name}}!',
    accountCreated: 'A restricted StrikersMatch team member created your fighter account using this email address.',
    passwordHelp: 'Set your private password to claim the account and complete your profile. The person who created the profile does not know your password.',
    passwordCta: 'Set my password',
    profileHelp: 'Your unique public profile link is below. It becomes publicly visible after you complete the required profile information.',
    profileCta: 'View my profile link',
    safety: 'If you were not expecting this account, do not use the links and reply to this email so we can review it.',
  },
  es: {
    subject: 'Tu perfil de peleador en StrikersMatch está listo',
    greeting: '¡Te damos la bienvenida a StrikersMatch, {{name}}!',
    accountCreated: 'Un miembro autorizado de StrikersMatch creó tu cuenta de peleador con este correo electrónico.',
    passwordHelp: 'Crea tu contraseña privada para reclamar la cuenta y completar tu perfil. La persona que creó el perfil no conoce tu contraseña.',
    passwordCta: 'Crear mi contraseña',
    profileHelp: 'Abajo encontrarás el enlace único de tu perfil. Será visible públicamente cuando completes la información obligatoria.',
    profileCta: 'Ver el enlace de mi perfil',
    safety: 'Si no esperabas esta cuenta, no uses los enlaces y responde a este correo para que podamos revisarla.',
  },
  ru: {
    subject: 'Ваш профиль бойца StrikersMatch готов',
    greeting: 'Добро пожаловать в StrikersMatch, {{name}}!',
    accountCreated: 'Уполномоченный сотрудник StrikersMatch создал учетную запись бойца с этим адресом электронной почты.',
    passwordHelp: 'Создайте личный пароль, чтобы получить доступ к учетной записи и заполнить профиль. Сотрудник, создавший профиль, не знает вашего пароля.',
    passwordCta: 'Создать пароль',
    profileHelp: 'Ниже указана уникальная ссылка на ваш профиль. Профиль станет общедоступным после заполнения обязательной информации.',
    profileCta: 'Открыть ссылку профиля',
    safety: 'Если вы не ожидали создания этой учетной записи, не переходите по ссылкам и ответьте на это письмо, чтобы мы могли все проверить.',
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

export function buildFighterCreatorInvitationEmail({
  fullName,
  language,
  setPasswordUrl,
  publicProfileUrl,
}: FighterCreatorInvitationEmailInput) {
  const locale: InvitationLanguage = language === 'es' || language === 'ru' ? language : 'en';
  const copy = COPY[locale];
  const name = fullName.trim() || 'fighter';
  const greeting = copy.greeting.replace('{{name}}', name);

  const text = [
    greeting,
    '',
    copy.accountCreated,
    '',
    copy.passwordHelp,
    `${copy.passwordCta}: ${setPasswordUrl}`,
    '',
    copy.profileHelp,
    `${copy.profileCta}: ${publicProfileUrl}`,
    '',
    copy.safety,
  ].join('\n');

  const html = `
    <div style="background:#f4f4f5;padding:32px 16px;font-family:Arial,Helvetica,sans-serif;color:#18181b">
      <div style="max-width:620px;margin:0 auto;background:#ffffff;border-top:5px solid #C0001E;padding:32px">
        <p style="margin:0 0 8px;color:#C0001E;font-size:12px;font-weight:700;letter-spacing:2px;text-transform:uppercase">StrikersMatch</p>
        <h1 style="margin:0 0 20px;font-size:28px;line-height:1.15">${escapeHtml(greeting)}</h1>
        <p style="margin:0 0 16px;font-size:16px;line-height:1.65;color:#3f3f46">${escapeHtml(copy.accountCreated)}</p>
        <p style="margin:0 0 24px;font-size:16px;line-height:1.65;color:#3f3f46">${escapeHtml(copy.passwordHelp)}</p>
        <a href="${escapeHtml(setPasswordUrl)}" style="display:inline-block;background:#C0001E;color:#ffffff;text-decoration:none;padding:14px 20px;font-size:13px;font-weight:700;letter-spacing:1px;text-transform:uppercase">${escapeHtml(copy.passwordCta)}</a>
        <div style="height:1px;background:#e4e4e7;margin:28px 0"></div>
        <p style="margin:0 0 12px;font-size:15px;line-height:1.65;color:#3f3f46">${escapeHtml(copy.profileHelp)}</p>
        <p style="margin:0 0 24px;word-break:break-all"><a href="${escapeHtml(publicProfileUrl)}" style="color:#C0001E;font-weight:700">${escapeHtml(copy.profileCta)}</a></p>
        <p style="margin:0;font-size:12px;line-height:1.55;color:#71717a">${escapeHtml(copy.safety)}</p>
      </div>
    </div>`;

  return { subject: copy.subject, text, html };
}
