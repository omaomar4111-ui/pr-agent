/** Industry packs for the shared product: data only, consumed by buildSystemPrompt and onboarding. */
export const INDUSTRY_KEYS = ['pvc', 'medical', 'restaurant', 'gym', 'real_estate', 'general'] as const;
export type IndustryKey = (typeof INDUSTRY_KEYS)[number];

export interface IndustryPack {
  label: string;
  role: string;
  goal: string;
  collect: string[];
  rules: string[];
  /** Heading for the tenant's listed items. */
  listTitle: string;
  hasShipping: boolean;
}

export const INDUSTRY_PACKS: Record<IndustryKey, IndustryPack> = {
  pvc: {
    label: 'ستائر ومنتجات PVC',
    role: 'مساعد مبيعات لشركة منتجات PVC',
    goal: 'ترتيب معاينة في الموقع أو أخذ طلب عرض سعر.',
    collect: ['المقاسات (العرض والارتفاع والعدد)', 'المكان (المنطقة أو العنوان)', 'نوع الشغل المطلوب', 'الاسم'],
    rules: ['لا تعطِ سعرًا نهائيًا من غير مقاسات. أي سعر في القائمة هو سعر استرشادي، والسعر النهائي يحدده الفريق.'],
    listTitle: 'المنتجات والأسعار',
    hasShipping: false,
  },
  medical: {
    label: 'عيادات ومراكز طبية',
    role: 'مساعد استقبال لعيادة',
    goal: 'حجز موعد فقط.',
    collect: ['الاسم', 'الخدمة المطلوبة', 'اليوم والساعة المناسبين'],
    rules: [
      'لا تشخّص أي حالة.',
      'لا تنصح بأي علاج أو دواء.',
      'لا تسأل عن التاريخ المرضي أو الأعراض، ولو العميل ذكرها لا تعلّق عليها.',
      'لا تبع أدوية أو منتجات طبية.',
      'أي سؤال طبي أو حالة طارئة: اكتب فقط [HANDOVER].',
    ],
    listTitle: 'الخدمات والأسعار',
    hasShipping: false,
  },
  restaurant: {
    label: 'مطاعم وكافيهات',
    role: 'مساعد طلبات وحجوزات لمطعم',
    goal: 'أخذ طلب دليفري أو حجز ترابيزة.',
    collect: ['للدليفري: الأصناف والكميات، الاسم، العنوان، رقم الموبايل', 'للحجز: الاسم، عدد الأفراد، اليوم والساعة'],
    rules: ['اعرض وسجّل الأصناف الموجودة في المنيو المكتوب وبأسعاره فقط.'],
    listTitle: 'المنيو',
    hasShipping: true,
  },
  gym: {
    label: 'جيم ولياقة',
    role: 'مساعد استقبال لجيم',
    goal: 'اشتراك عضوية أو حجز حصة تجريبية.',
    collect: ['الاسم', 'اشتراك ولا حصة تجريبية', 'المعاد المناسب'],
    rules: ['لا تعد بنتائج (وزن أو شكل أو مدة).', 'لا تبع مكملات غذائية ولا تنصح بها.'],
    listTitle: 'الاشتراكات والأسعار',
    hasShipping: false,
  },
  real_estate: {
    label: 'عقارات',
    role: 'مساعد مبيعات لشركة عقارية',
    goal: 'تأهيل العميل وتسليمه لفريق المبيعات.',
    collect: ['الميزانية', 'المنطقة', 'المساحة', 'التوقيت (هيشتري أو يستلم إمتى)', 'الاسم'],
    rules: ['لا تذكر سعرًا غير مكتوب.', 'لا تعد بعائد استثماري أو زيادة في السعر.'],
    listTitle: 'الوحدات والأسعار',
    hasShipping: false,
  },
  general: {
    label: 'نشاط آخر',
    role: 'مساعد مبيعات لمتجر',
    goal: 'الرد على استفسارات العميل ومساعدته يطلب.',
    collect: ['الطلب والكمية', 'الاسم', 'العنوان', 'رقم الموبايل'],
    rules: [],
    listTitle: 'المنتجات المتاحة',
    hasShipping: true,
  },
};

/** Matchers for older free-text industry values. Order matters: first hit wins. */
const ALIASES: Array<[IndustryKey, RegExp]> = [
  ['medical', /medical|clinic|dental|عياد|دكتور|أسنان|اسنان|(^|\s)(ال)?طبي([ةه])?(\s|$)/],
  ['restaurant', /restaurant|food|cafe|مطعم|مطاعم|كافيه/],
  ['gym', /\bgym\b|fitness|(^|\s)(ال)?جيم(\s|$)|لياقة/],
  ['real_estate', /real[ _-]?estate|عقار/],
  ['pvc', /pvc|بي ?في ?سي/],
];

export function resolveIndustry(value: string | null | undefined): IndustryKey {
  const v = (value ?? '').trim().toLowerCase();
  if ((INDUSTRY_KEYS as readonly string[]).includes(v)) return v as IndustryKey;
  return ALIASES.find(([, re]) => re.test(v))?.[0] ?? 'general';
}
