// Ready texts for documents an instructor sends for a remote signature. Each text is written in
// the DOCUMENT's language (he / ar / ru), which may differ from the app's language: a Hebrew-speaking
// instructor can send an Arabic health declaration. These are starting points the instructor edits
// before sending, not legal advice.
import type { Locale } from '@/i18n'
import type { SignTemplate } from '@/lib/platform'
import heDomain from '@/i18n/he/domain.json'
import arDomain from '@/i18n/ar/domain.json'
import ruDomain from '@/i18n/ru/domain.json'

export type DocLang = Locale
export type ReadyTemplate = Exclude<SignTemplate, 'custom'>
export const READY_TEMPLATES: readonly ReadyTemplate[] = ['health', 'service', 'parent', 'cancellation']
export const SIGN_TEMPLATES: readonly SignTemplate[] = [...READY_TEMPLATES, 'custom']

export interface TemplateParams {
  studentName: string
  instructorName: string
  businessName?: string | null
  /** Licence class code, e.g. "B", "A2", "CE". */
  category: string
  lessonPrice: number
  lessonMinutes: number
  testPrice: number
  /** Hours before a lesson until which it can be cancelled for free; 0 = any time. */
  cancelHours: number
}

const CATEGORY_NAMES: Record<DocLang, Record<string, string>> = {
  he: heDomain.categoryNames,
  ar: arDomain.categoryNames,
  ru: ruDomain.categoryNames,
}
const NUMBER_LOCALE: Record<DocLang, string> = { he: 'he-IL', ar: 'ar-IL-u-nu-latn', ru: 'ru-RU' }

const money = (lang: DocLang, n: number) =>
  new Intl.NumberFormat(NUMBER_LOCALE[lang], { style: 'currency', currency: 'ILS', minimumFractionDigits: 0, maximumFractionDigits: Number.isInteger(n) ? 0 : 2 }).format(n)

/** "B (רכב פרטי)"; C+E is written the way people write it. */
function licence(lang: DocLang, category: string) {
  const code = category === 'CE' ? 'C+E' : category
  const name = CATEGORY_NAMES[lang][category]
  return name ? `${code} (${name})` : code
}

const TITLES: Record<ReadyTemplate, Record<DocLang, string>> = {
  health: { he: 'הצהרת בריאות', ar: 'إقرار صحي', ru: 'Декларация о состоянии здоровья' },
  service: { he: 'הסכם שירות ומחירון', ar: 'اتفاقية خدمة وقائمة أسعار', ru: 'Договор об обучении и цены' },
  parent: { he: 'הסכמת הורה ללימוד נהיגה של קטין', ar: 'موافقة ولي الأمر على تعلّم قاصر للسياقة', ru: 'Согласие родителя на обучение несовершеннолетнего' },
  cancellation: { he: 'מדיניות ביטולים', ar: 'سياسة الإلغاء', ru: 'Правила отмены уроков' },
}

export function templateTitle(tpl: SignTemplate, lang: DocLang): string {
  return tpl === 'custom' ? '' : TITLES[tpl][lang]
}

type Ctx = { student: string; teacher: string; lic: string; price: string; test: string; minutes: number; hours: number }

// Each template is a list of lines; numbered points read better on a phone than long paragraphs.
const BODIES: Record<ReadyTemplate, Record<DocLang, (c: Ctx) => string[]>> = {
  health: {
    he: (c) => [
      `אני, ${c.student}, מצהיר/ה כי:`,
      `1. מצבי הבריאותי, כולל הראייה והשמיעה, מאפשר לי ללמוד נהיגה בדרגה ${c.lic}.`,
      '2. אינני נוטל/ת תרופות או חומרים הפוגעים בכושר הנהיגה, ולא אגיע לשיעור תחת השפעתם או כשאינני כשיר/ה לנהוג.',
      '3. מסרתי למורה כל מידע רפואי שנוגע לבטיחות בנהיגה, ואעדכן מיד על כל שינוי.',
      '4. ידוע לי שהצהרה זו אינה מחליפה את הבדיקות והאישורים הרפואיים הנדרשים לפי דין.',
    ],
    ar: (c) => [
      `أنا، ${c.student}، أُقرّ بما يلي:`,
      `1. حالتي الصحية، بما في ذلك النظر والسمع، تسمح لي بتعلّم السياقة في الدرجة ${c.lic}.`,
      '2. لا أتناول أدوية أو مواد تؤثّر على القدرة على السياقة، ولن أحضر إلى الدرس تحت تأثيرها أو وأنا غير مؤهَّل للسياقة.',
      '3. أبلغتُ المعلّم بكل معلومة طبية تتعلّق بالسلامة على الطريق، وسأبلغه فورًا بأي تغيير.',
      '4. أعلم أن هذا الإقرار لا يُغني عن الفحوصات والمصادقات الطبية المطلوبة قانونيًا.',
    ],
    ru: (c) => [
      `Я, ${c.student}, заявляю, что:`,
      `1. Состояние моего здоровья, включая зрение и слух, позволяет мне учиться вождению по категории ${c.lic}.`,
      '2. Я не принимаю лекарства или вещества, ухудшающие способность управлять ТС, и не приду на урок под их воздействием или в состоянии, когда мне нельзя садиться за руль.',
      '3. Я сообщил(а) инструктору все медицинские сведения, важные для безопасности вождения, и сразу сообщу о любых изменениях.',
      '4. Мне известно, что эта декларация не заменяет медицинские проверки и справки, которых требует закон.',
    ],
  },
  service: {
    he: (c) => [
      `הסכם בין ${c.student} (להלן: התלמיד/ה) לבין ${c.teacher} (להלן: המורה) ללימוד נהיגה לקראת רישיון בדרגה ${c.lic}.`,
      '',
      'מחירון',
      `• שיעור נהיגה (${c.minutes} דקות): ${c.price}`,
      `• שיעור טסט: ${c.test}`,
      '',
      'תנאים',
      '1. התשלום עבור שיעור ייעשה עד מועד השיעור, אלא אם סוכם אחרת.',
      c.hours > 0
        ? `2. אפשר לבטל או להזיז שיעור ללא חיוב עד ${c.hours} שעות לפני מועדו. שיעור שבוטל מאוחר יותר, או שהתלמיד/ה לא הגיע/ה אליו, יחויב במלואו.`
        : '2. אפשר לבטל או להזיז שיעור ללא חיוב עד תחילתו. שיעור שהתלמיד/ה לא הגיע/ה אליו יחויב במלואו.',
      '3. המורה רשאי/ת לבטל שיעור מסיבות בטיחות, מזג אוויר או תקלה בכלי. שיעור כזה יתואם מחדש ללא חיוב.',
      '4. מספר השיעורים תלוי בהתקדמות. המורה ימליץ/תמליץ על מועד הטסט כשהתלמיד/ה מוכן/ה לו.',
      '5. אגרות משרד התחבורה ובדיקות רפואיות אינן כלולות במחירים.',
      '',
      'קראתי את ההסכם ואני מסכים/ה לתנאיו.',
    ],
    ar: (c) => [
      `اتفاقية بين ${c.student} (فيما يلي: الطالب) وبين ${c.teacher} (فيما يلي: المعلّم) لتعلّم السياقة استعدادًا لرخصة من الدرجة ${c.lic}.`,
      '',
      'قائمة الأسعار',
      `• درس سياقة (${c.minutes} دقيقة): ${c.price}`,
      `• درس الامتحان العملي (تيست): ${c.test}`,
      '',
      'الشروط',
      '1. يُدفع ثمن الدرس حتى موعده، إلا إذا اتُّفق على غير ذلك.',
      c.hours > 0
        ? `2. يمكن إلغاء الدرس أو تأجيله دون رسوم حتى ${c.hours} ساعة قبل موعده. الدرس الذي يُلغى بعد ذلك، أو لا يحضر إليه الطالب، يُدفع ثمنه كاملًا.`
        : '2. يمكن إلغاء الدرس أو تأجيله دون رسوم حتى بدايته. الدرس الذي لا يحضر إليه الطالب يُدفع ثمنه كاملًا.',
      '3. يحق للمعلّم إلغاء الدرس لأسباب تتعلّق بالسلامة أو الطقس أو عطل في المركبة، ويُحدَّد له موعد جديد دون رسوم.',
      '4. عدد الدروس يتعلّق بمدى التقدّم، ويوصي المعلّم بموعد الامتحان حين يكون الطالب جاهزًا له.',
      '5. رسوم وزارة المواصلات والفحوصات الطبية غير مشمولة في الأسعار.',
      '',
      'قرأتُ الاتفاقية وأوافق على شروطها.',
    ],
    ru: (c) => [
      `Договор между ${c.student} (далее — ученик) и ${c.teacher} (далее — инструктор) об обучении вождению для получения прав категории ${c.lic}.`,
      '',
      'Цены',
      `• Урок вождения (${c.minutes} мин): ${c.price}`,
      `• Урок-экзамен (тест): ${c.test}`,
      '',
      'Условия',
      '1. Урок оплачивается не позднее его начала, если не договорились иначе.',
      c.hours > 0
        ? `2. Урок можно бесплатно отменить или перенести не позднее чем за ${c.hours} ч до начала. Урок, отменённый позже, или пропущенный урок оплачивается полностью.`
        : '2. Урок можно бесплатно отменить или перенести до его начала. Пропущенный урок оплачивается полностью.',
      '3. Инструктор может отменить урок из-за безопасности, погоды или неисправности ТС; такой урок переносится без оплаты.',
      '4. Количество уроков зависит от успехов ученика. Инструктор предложит дату экзамена, когда ученик будет готов.',
      '5. Сборы Министерства транспорта и медицинские проверки в цены не входят.',
      '',
      'Я прочитал(а) договор и согласен(на) с его условиями.',
    ],
  },
  parent: {
    he: (c) => [
      `אני, ההורה או האפוטרופוס של ${c.student}, מאשר/ת כי:`,
      `1. אני מסכים/ה ש${c.student} ילמד/תלמד נהיגה לקראת רישיון בדרגה ${c.lic} אצל ${c.teacher}.`,
      '2. ידוע לי שהשיעורים מתקיימים בדרכים ציבוריות, בכלי לימוד ובליווי המורה.',
      '3. קראתי את תנאי השירות והמחירון, ואני אחראי/ת לתשלום עבור השיעורים.',
      '4. אעדכן את המורה על כל מידע רפואי או אחר שנוגע לבטיחות.',
      '',
      'השם שנכתב בחתימה הוא שם ההורה או האפוטרופוס.',
    ],
    ar: (c) => [
      `أنا، وليّ أمر ${c.student} أو الوصيّ عليه، أُصادق على ما يلي:`,
      `1. أوافق على أن يتعلّم ${c.student} السياقة استعدادًا لرخصة من الدرجة ${c.lic} لدى ${c.teacher}.`,
      '2. أعلم أن الدروس تجري في طرق عامة، بمركبة تعليم وبمرافقة المعلّم.',
      '3. قرأتُ شروط الخدمة وقائمة الأسعار، وأنا مسؤول عن دفع ثمن الدروس.',
      '4. سأبلغ المعلّم بكل معلومة طبية أو غيرها تتعلّق بالسلامة.',
      '',
      'الاسم المكتوب مع التوقيع هو اسم وليّ الأمر أو الوصيّ.',
    ],
    ru: (c) => [
      `Я, родитель или опекун ученика ${c.student}, подтверждаю, что:`,
      `1. Я согласен(на), чтобы ${c.student} учился(-лась) вождению по категории ${c.lic} у инструктора ${c.teacher}.`,
      '2. Мне известно, что уроки проходят на дорогах общего пользования, на учебном ТС и в присутствии инструктора.',
      '3. Я прочитал(а) условия обучения и цены и отвечаю за оплату уроков.',
      '4. Я сообщу инструктору любые медицинские и другие сведения, важные для безопасности.',
      '',
      'Имя, указанное при подписи, — имя родителя или опекуна.',
    ],
  },
  cancellation: {
    he: (c) => [
      `מדיניות הביטולים של ${c.teacher}:`,
      c.hours > 0
        ? `1. אפשר לבטל או להזיז שיעור ללא חיוב עד ${c.hours} שעות לפני מועדו.`
        : '1. אפשר לבטל או להזיז שיעור ללא חיוב עד תחילתו.',
      `2. ביטול מאוחר יותר, או אי־הגעה לשיעור, יחויבו במחיר שיעור מלא (${c.price}).`,
      '3. איחור של התלמיד/ה לא מאריך את השיעור.',
      '4. המורה רשאי/ת לבטל שיעור מסיבות בטיחות, מזג אוויר או תקלה בכלי, ללא חיוב, ולתאם מועד חלופי.',
      '5. ביטול טסט שנקבע כפוף גם לכללי משרד התחבורה ולאגרה ששולמה.',
      '',
      `אני, ${c.student}, קראתי את המדיניות ואני מסכים/ה לה.`,
    ],
    ar: (c) => [
      `سياسة الإلغاء لدى ${c.teacher}:`,
      c.hours > 0
        ? `1. يمكن إلغاء الدرس أو تأجيله دون رسوم حتى ${c.hours} ساعة قبل موعده.`
        : '1. يمكن إلغاء الدرس أو تأجيله دون رسوم حتى بدايته.',
      `2. الإلغاء بعد ذلك، أو عدم الحضور إلى الدرس، يُدفع عنه ثمن درس كامل (${c.price}).`,
      '3. تأخّر الطالب لا يُطيل مدة الدرس.',
      '4. يحق للمعلّم إلغاء الدرس لأسباب تتعلّق بالسلامة أو الطقس أو عطل في المركبة، دون رسوم، مع تحديد موعد بديل.',
      '5. إلغاء امتحان عملي محدَّد يخضع أيضًا لأنظمة وزارة المواصلات وللرسوم المدفوعة.',
      '',
      `أنا، ${c.student}، قرأتُ هذه السياسة وأوافق عليها.`,
    ],
    ru: (c) => [
      `Правила отмены уроков у инструктора ${c.teacher}:`,
      c.hours > 0
        ? `1. Урок можно бесплатно отменить или перенести не позднее чем за ${c.hours} ч до начала.`
        : '1. Урок можно бесплатно отменить или перенести до его начала.',
      `2. Более поздняя отмена или неявка оплачивается как полный урок (${c.price}).`,
      '3. Если ученик опаздывает, урок не продлевается.',
      '4. Инструктор может отменить урок из-за безопасности, погоды или неисправности ТС без оплаты и предложить другое время.',
      '5. Отмена назначенного экзамена также подчиняется правилам Министерства транспорта и уплаченному сбору.',
      '',
      `Я, ${c.student}, прочитал(а) эти правила и согласен(на) с ними.`,
    ],
  },
}

export function templateBody(tpl: SignTemplate, lang: DocLang, p: TemplateParams): string {
  if (tpl === 'custom') return ''
  const teacher = p.businessName?.trim() ? `${p.instructorName.trim()} (${p.businessName.trim()})` : p.instructorName.trim()
  const ctx: Ctx = {
    student: p.studentName.trim(),
    teacher,
    lic: licence(lang, p.category),
    price: money(lang, p.lessonPrice),
    test: money(lang, p.testPrice),
    minutes: p.lessonMinutes,
    hours: Math.max(0, Math.round(p.cancelHours)),
  }
  return BODIES[tpl][lang](ctx).join('\n')
}

export function buildTemplate(tpl: SignTemplate, lang: DocLang, p: TemplateParams): { title: string; body: string } {
  return { title: templateTitle(tpl, lang), body: templateBody(tpl, lang, p) }
}

/** Right-to-left if the text's first strong character is Hebrew or Arabic. */
export function textDir(text: string): 'rtl' | 'ltr' {
  const m = text.match(/[֐-ࣿיִ-﷿ﹰ-﻿]|[A-Za-zÀ-ɏЀ-ӿ]/)
  return m && /[֐-ࣿיִ-﷿ﹰ-﻿]/.test(m[0]) ? 'rtl' : 'ltr'
}
