export type LangCode = 'en' | 'ar' | 'fr' | 'de' | 'es';

export interface UiStrings {
  dir: 'ltr' | 'rtl';
  tagline: string;
  dropHint: string;
  dropSub: string;
  groupPrivacy: string;
  groupAdvanced: string;
  groupCore: string;
  groupConvert: string;
  footerLeft: string;
  processing: string;
  remove: string;
}

export const LANG_LABELS: Record<LangCode, string> = {
  en: 'EN',
  ar: 'العربية',
  fr: 'FR',
  de: 'DE',
  es: 'ES',
};

export const I18N: Record<LangCode, UiStrings> = {
  en: {
    dir: 'ltr',
    tagline: 'Air-gapped MIT self-hosted PDF & privacy suite · Zero uploads',
    dropHint: 'Drop file(s) here or click to select',
    dropSub: 'Processed 100% inside browser memory · Zero network uploads',
    groupPrivacy: 'Privacy, Forensics & Compliance',
    groupAdvanced: 'Redaction, Diff & AI / Legal',
    groupCore: 'Core PDF Operations',
    groupConvert: 'Convert & Extract',
    footerLeft: 'Utilvo Local PDF v2.0 (MIT License) · Runs 100% locally in browser memory with zero telemetry.',
    processing: 'Processing locally in browser memory...',
    remove: 'Remove',
  },
  ar: {
    dir: 'rtl',
    tagline: 'حزمة PDF وخصوصية مفتوحة المصدر (MIT) معزولة شبكياً · صفر رفع للسيرفر',
    dropHint: 'اسحب الملفات هنا أو اضغط للاختيار',
    dropSub: 'تُعالج الملفات 100% داخل ذاكرة المتصفح فقط · بدون أي اتصال خارجي',
    groupPrivacy: 'الخصوصية والفحص الجنائي والامتثال',
    groupAdvanced: 'التظليل الحقيقي والمقارنة والذكاء الاصطناعي',
    groupCore: 'عمليات PDF الأساسية',
    groupConvert: 'التحويل والاستخراج',
    footerLeft: 'Utilvo Local PDF v2.0 (ترخيص MIT الحر) · يعمل محلياً 100% بدون أي تتبع أو رفع ملفات.',
    processing: 'جارٍ المعالجة محلياً داخل ذاكرة المتصفح...',
    remove: 'إزالة',
  },
  fr: {
    dir: 'ltr',
    tagline: 'Suite PDF et confidentialité auto-hébergée (MIT) · Zéro envoi serveur',
    dropHint: 'Déposez vos fichiers ici ou cliquez pour sélectionner',
    dropSub: 'Traitement 100% dans la mémoire du navigateur · Zéro téléversement',
    groupPrivacy: 'Confidentialité, Audit & Conformité',
    groupAdvanced: 'Caviardage, Diff & Markdown IA',
    groupCore: 'Opérations PDF Essentielles',
    groupConvert: 'Conversion & Extraction',
    footerLeft: 'Utilvo Local PDF v2.0 (Licence MIT) · Exécution 100% locale sans télémétrie.',
    processing: 'Traitement local en mémoire du navigateur...',
    remove: 'Supprimer',
  },
  de: {
    dir: 'ltr',
    tagline: 'Air-Gapped Self-Hosted PDF- & Datenschutz-Suite (MIT) · Kein Upload',
    dropHint: 'Dateien hier ablegen oder zum Auswählen klicken',
    dropSub: '100% lokal im Arbeitsspeicher des Browsers · Keine Server-Uploads',
    groupPrivacy: 'Datenschutz, Forensik & PDF/UA',
    groupAdvanced: 'Schwärzung, Vergleich & KI-Markdown',
    groupCore: 'Kernfunktionen',
    groupConvert: 'Konvertieren & Extrahieren',
    footerLeft: 'Utilvo Local PDF v2.0 (MIT-Lizenz) · 100% lokal ohne Telemetrie.',
    processing: 'Lokale Verarbeitung im Browser-Speicher...',
    remove: 'Entfernen',
  },
  es: {
    dir: 'ltr',
    tagline: 'Suite PDF y privacidad autoalojada (MIT) · Cero subidas al servidor',
    dropHint: 'Arrastra archivos aquí o haz clic para seleccionar',
    dropSub: 'Procesado 100% en la memoria del navegador · Sin envíos externos',
    groupPrivacy: 'Privacidad, Forense y PDF/UA',
    groupAdvanced: 'Censura Real, Diff y Markdown IA',
    groupCore: 'Operaciones PDF Esenciales',
    groupConvert: 'Convertir y Extraer',
    footerLeft: 'Utilvo Local PDF v2.0 (Licencia MIT) · 100% local sin telemetría.',
    processing: 'Procesando localmente en el navegador...',
    remove: 'Quitar',
  },
};
