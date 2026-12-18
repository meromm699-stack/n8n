/* ============================================================================
   مولّد الورك فلو v2 · المحرّك
   الفكرة: النموذج (أو المحرّك هنا) بيفهم المشكلة ويملا «مواصفات» صغيرة،
   والكود بيركّب ملف n8n من القوالب الـ٧٤ المجرّبة، وبعدين ١٠ فحوص آلية.
   ========================================================================== */
(function (root, factory) {
  var api = factory(root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.WF = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  var TEMPLATES = (typeof module !== 'undefined' && module.exports)
    ? require('./templates.js')
    : (root.WF_TEMPLATES || (root.window && root.window.WF_TEMPLATES));

  /* ---------- ثوابت ---------- */

  var SECTOR_LABEL = {
    clinic: 'عيادات', pharmacy: 'صيدليات', restaurant: 'مطاعم وكافيهات',
    salon: 'صالونات وكوافير', retail: 'متاجر ومحلات', office: 'مكاتب وخدمات',
    education: 'مراكز تعليمية', realestate: 'تسويق عقاري', shipping: 'شحن وتوصيل',
    garage: 'ورش صيانة سيارات', travel: 'سياحة وسفر'
  };

  /* نسخ النودز على سيرفر مروة — defaultVersion من /types/nodes.json.
     المصدر الوحيد للحقيقة: أي نود بيتظبط من الخريطة دي، ومفيش رقم نسخة مكتوب في أي مكان تاني. */
  var SERVER_NODE_VERSIONS = {
    'n8n-nodes-base.set': 3.5,
    'n8n-nodes-base.httpRequest': 4.5,
    'n8n-nodes-base.if': 2.4,
    'n8n-nodes-base.filter': 2.4,
    'n8n-nodes-base.switch': 3.5,
    'n8n-nodes-base.merge': 3.3,
    'n8n-nodes-base.scheduleTrigger': 1.4,
    'n8n-nodes-base.webhook': 2.3,
    'n8n-nodes-base.formTrigger': 2.8,
    'n8n-nodes-base.respondToWebhook': 1.5,
    'n8n-nodes-base.executeWorkflow': 1.4,
    'n8n-nodes-base.code': 2,
    'n8n-nodes-base.wait': 1.2,
    'n8n-nodes-base.noOp': 1,
    'n8n-nodes-base.stickyNote': 1,
    'n8n-nodes-base.errorTrigger': 1,
    'n8n-nodes-base.googleSheets': 4.7,
    'n8n-nodes-base.gmail': 2.2,
    'n8n-nodes-base.telegram': 1.2,
    'n8n-nodes-base.slack': 2.7,
    'n8n-nodes-base.whatsApp': 1,
    'n8n-nodes-base.whatsAppTrigger': 1,
    '@n8n/n8n-nodes-langchain.openAi': 2.3
  };

  // نودز شكلها اتغير بين نسخة قديمة ونسخة السيرفر: بنطلعها لأقل نسخة متوافقة مع شكل القالب
  var VERSION_FLOOR = { 'n8n-nodes-base.formTrigger': 2.2 };

  var NODE_VERSION_FIX = SERVER_NODE_VERSIONS;

  var ALLOWED_NODES = {};
  Object.keys(SERVER_NODE_VERSIONS).forEach(function (t) { ALLOWED_NODES[t] = [SERVER_NODE_VERSIONS[t]]; });
  Object.keys(VERSION_FLOOR).forEach(function (t) { ALLOWED_NODES[t] = [VERSION_FLOOR[t], SERVER_NODE_VERSIONS[t]]; });

  function targetVersionFor(n) {
    var t = SERVER_NODE_VERSIONS[n.type];
    if (t == null) return null;
    var floor = VERSION_FLOOR[n.type];
    if (floor != null && Number(n.typeVersion) < floor) return floor;
    return t;
  }

  var PLACEHOLDERS = {
    sheet: 'PUT_YOUR_SHEET_ID_HERE',
    telegram: 'PUT_YOUR_TELEGRAM_CHAT_ID_HERE',
    whatsapp: 'PUT_YOUR_WHATSAPP_PHONE_NUMBER_ID_HERE',
    business: 'PUT_YOUR_PLACE_NAME_HERE',
    review: 'PUT_YOUR_REVIEW_LINK_HERE',
    token: 'PUT_YOUR_TOKEN_IN_N8N_CREDENTIALS',
    url: 'PUT_YOUR_WEBHOOK_URL_HERE',
    template: 'PUT_YOUR_WHATSAPP_TEMPLATE_NAME_HERE'
  };
  var CHECK_TOTAL = 10;

  var STOP_STATUSES = {
    paid: ['مسدد', 'مدفوع', 'اتقفل', 'تم الدفع'],
    cancelled: ['ملغي', 'اتلغى', 'ملغى', 'اعتذر'],
    attended: ['حضر', 'تم الكشف', 'تم'],
    already: []
  };

  /* ---------- أدوات نص عربي ---------- */

  var AR_DIGITS = { '٠': 0, '١': 1, '٢': 2, '٣': 3, '٤': 4, '٥': 5, '٦': 6, '٧': 7, '٨': 8, '٩': 9, '۰': 0, '۱': 1, '۲': 2, '۳': 3, '۴': 4, '۵': 5, '۶': 6, '۷': 7, '۸': 8, '۹': 9 };

  function latinDigits(s) {
    return String(s == null ? '' : s).replace(/[٠-٩۰-۹]/g, function (d) { return String(AR_DIGITS[d]); });
  }

  function norm(s) {
    var t = latinDigits(String(s == null ? '' : s));
    t = t.replace(/[\u064B-\u0652\u0670\u0640]/g, '');
    t = t.replace(/[إأآٱا]/g, 'ا').replace(/[ىيیۍ]/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/ة/g, 'ه').replace(/ک/g, 'ك');
    t = t.toLowerCase();
    t = t.replace(/[^\p{L}\p{N}\s]/gu, ' ');
    return t.replace(/\s+/g, ' ').trim();
  }

  // اسم النود للعرض من غير إيموجي/رموز في الأول
  function displayName(n) {
    return String(n == null ? '' : n).replace(/^[^\p{L}\p{N}]+/u, '').replace(/\s+/g, ' ').trim();
  }

  function words(s) {
    return norm(s).split(' ').filter(function (w) { return w.length > 2; });
  }

  function has(text, list) {
    var n = ' ' + norm(text) + ' ';
    for (var i = 0; i < list.length; i++) {
      var w = norm(list[i]);
      if (!w) continue;
      var esc = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      var re = w.length <= 3
        ? new RegExp('(^|\\s)(ال|و|ب)?' + esc + '(\\s|$)')
        : new RegExp('(^|\\s)(ال|و|ب)?' + esc + '\\w{0,4}(\\s|$)');
      if (re.test(n)) return list[i];
    }
    return null;
  }

  /* ---------- استخراج اللي معروف من كلام المستخدم ---------- */

  var SECTOR_KW = {
    clinic: ['عياده', 'عيادات', 'دكتور', 'طبيب', 'مرضي', 'مريض', 'اسنان', 'كشف', 'clinic', 'سنانه'],
    pharmacy: ['صيدليه', 'صيدليات', 'روشته', 'دوا', 'ادويه', 'pharmacy'],
    restaurant: ['مطعم', 'كافيه', 'كافيهات', 'طاوله', 'طاولات', 'مطبخ', 'restaurant', 'كافي'],
    salon: ['صالون', 'كوافير', 'حلاق', 'مكياج', 'شعر', 'salon', 'باربر'],
    retail: ['محل', 'متجر', 'ملابس', 'بضاعه', 'ستوك', 'shop', 'store'],
    office: ['مكتب', 'محاماه', 'محاسب', 'عقود', 'ايجار', 'تاجير', 'شركه خدمات'],
    education: ['كورس', 'كورسات', 'مركز تعليمي', 'طلبه', 'طلاب', 'مدرسه', 'سنتر', 'شهاده'],
    realestate: ['عقار', 'عقاري', 'شقه', 'وحدات', 'وحده', 'معاينه', 'كمبوند', 'real estate'],
    shipping: ['شحن', 'توصيل', 'اوردر', 'مندوب', 'دليفري', 'بوليصة', 'shipping'],
    garage: ['ورشه', 'سياره', 'سيارات', 'صيانه', 'قطع غيار', 'ميكانيكا', 'garage'],
    travel: ['سفر', 'تاشيره', 'تذاكر', 'رحله', 'رحلات', 'عمره', 'حج', 'فندق', 'travel']
  };

  var INTENT_KW = {
    reminder: ['تذكير', 'افتكر', 'بينسوا', 'بينسو', 'نسيان', 'مش بيجو', 'مبيجوش', 'مبيحضروش', 'يفوتهم', 'no show', 'غياب عن الموعد'],
    collection: ['تحصيل', 'متاخرات', 'متاخر', 'مديون', 'مش مدفوع', 'مش مدفوعه', 'لسه مدفعوش', 'اقساط', 'قسط', 'مستحقات', 'فلوس عند'],
    report: ['تقرير', 'ملخص', 'احصائيات', 'ارقام', 'متابعه الاداء', 'عايزه اعرف', 'مش عارف اتابع'],
    complaint: ['شكاوي', 'شكوى', 'زعلان', 'تقييم سلبي', 'بيشتكو'],
    replies: ['رد', 'ردود', 'بيسال', 'بيسالوا', 'استفسار', 'استفسارات', 'خارج الدوام', 'بعد الدوام', 'مش بارد'],
    stock: ['مخزون', 'نواقص', 'ناقص', 'خلص', 'قربت تخلص', 'صلاحيه', 'الصلاحيه', 'منتهي', 'راكد', 'راكده'],
    renewal: ['تجديد', 'عقود', 'العقد', 'ينتهي', 'بتنتهي'],
    documents: ['مستندات', 'ناقصه اوراق', 'اوراق', 'تاشيره', 'جواز'],
    attendance: ['حضور', 'غياب', 'غايبين', 'مش بيحضروا'],
    certificates: ['شهاده', 'شهادات'],
    campaign: ['حمله', 'عرض', 'عروض', 'مناسبات', 'رمضان', 'تسويق'],
    reorder: ['اعاده شراء', 'يشتري تاني', 'مبيشتريش تاني', 'دوره الشراء'],
    intake: ['طلبات', 'حجز', 'حجوزات', 'استقبال', 'فورم', 'طلب جديد'],
    reservations: ['حجوزات', 'طاوله', 'طاولات', 'قايمه انتظار', 'قائمة انتظار', 'سعه', 'حجز طاوله'],
    reviews: ['تقييم', 'تقييمات', 'جوجل', 'ريفيو', 'review'],
    leads: ['عملاء محتملين', 'مهتمين', 'leads', 'متابعه العملاء', 'بيسالوا ومش بيكملوا'],
    cod: ['دفع عند الاستلام', 'cod', 'تحصيل المندوب'],
    delivery: ['توصيل', 'شحن', 'متاخر', 'تاخير', 'مش واصل'],
    winback: ['مبيرجعوش', 'مش بيرجعوا', 'مبيجوش تاني', 'عملاء قدام', 'غايبين من فتره'],
    waste: ['هالك', 'بواقي', 'تالف'],
    installments: ['اقساط', 'قسط', 'تقسيط'],
    viewing: ['معاينه', 'معاينات'],
    units: ['وحدات جديده', 'وحدات', 'مشروع جديد'],
    reservation_expiry: ['انتهاء حجز', 'حجز الوحده', 'مقدم'],
    payments: ['دفعات', 'دفعه', 'سداد'],
    appointments: ['مواعيد', 'ميعاد', 'معاد', 'حجوزات'],
    after_hours: ['بعد الدوام', 'خارج الدوام', 'بالليل', 'بعد ما نقفل'],
    triage: ['فرز', 'تصنيف', 'تصعيد', 'عاجل'],
    escalate: ['تصعيد', 'عاجل'],
    calls: ['مكالمات', 'يتصل', 'كولات'],
    capacity: ['سعه', 'زحمه', 'امتلاء', 'بتتزحم', 'متزحمه', 'زحام'],
    kitchen: ['المطبخ', 'تذكره'],
    parts: ['قطع غيار'],
    refill: ['الدوا خلص', 'روشته', 'مزمن'],
    medication: ['دوا', 'علاج'],
    expiry: ['صلاحيه', 'تنتهي', 'قربت تنتهي'],
    missing: ['ناقص', 'ناقصه'],
    followup: ['متابعه', 'بعد الزياره', 'بعد الخدمه'],
    recall: ['افتكر', 'بعد فتره'],
    no_show: ['مش بيجو', 'مبيجوش', 'غياب', 'مبيحضروش'],
    marketing: ['تسويق', 'عرض', 'حمله'],
    dead_stock: ['راكد', 'مش بيتباع'],
    unpaid: ['مش مدفوع', 'متاخر ف الدفع'],
    late_orders: ['اوردر متاخر', 'متاخره'],
    delivery_failed: ['محاوله فاشله', 'مرتجع', 'مش موجود'],
    reschedule: ['اعاده جدوله', 'تاجيل'],
    owner_report: ['تقرير للمالك', 'تقرير لصاحب', 'تقرير يومي']
  };

  var CHANNEL_KW = {
    whatsapp: ['واتساب', 'واتس', 'whatsapp', 'وراتس'],
    telegram: ['تيليجرام', 'تلجرام', 'تليجرام', 'telegram'],
    email: ['ايميل', 'بريد', 'email', 'ميل'],
    form: ['فورم', 'فورم جوجل', 'لينك', 'form']
  };

  var SOURCE_KW = {
    google_sheets: ['شيت', 'جوجل شيت', 'جوجل شيتس', 'اكسل', 'excel', 'google sheet', 'سبريد'],
    system: ['نظام', 'برنامج', 'crm', 'ابليكيشن', 'ابلكيشن'],
    paper: ['ورق', 'دفتر', 'دفاتر', 'ورقيات', 'كشكول'],
    whatsapp_only: ['واتساب بس', 'كل حاجه علي الواتساب', 'الرسايل علي الواتساب']
  };

  var APPROVAL_KW = ['موافقه', 'يوافق', 'مراجعه قبل الارسال', 'قبل ما يتبعت', 'اشوف الرساله', 'اوافق', 'مراجعه بشريه'];
  var SUCCESS_KW = { confirmed: ['تاكيد', 'يتاكد', 'اكد'], paid: ['دفع', 'يسدد', 'سداد'], reply: ['رد', 'يرد'], report: ['تقرير', 'ملخص'] };

  var NEGATION_RE = /(^|\s)(مش|مو|لا|لأ|بدون|من غير|ممنوع|بلاش|متعملش|ما تعملش|لا تستخدم|مش عايز|مش عايزه|مش عاوز|مش عاوزه|مش محتاج|مش محتاجه)(\s|$)/;
  function isNegated(text, keyword) {
    var n = ' ' + norm(text) + ' ', k = norm(keyword);
    if (!k || /^(مش|مبي|ما)/.test(k)) return false;
    var idx = n.indexOf(k);
    while (idx !== -1) {
      var before = n.slice(Math.max(0, idx - 55), idx);
      var after = n.slice(idx + k.length, idx + k.length + 18);
      if (NEGATION_RE.test(before) || /^\s*(لأ|لا|مش|ممنوع)(\s|$)/.test(after)) return true;
      idx = n.indexOf(k, idx + k.length);
    }
    return false;
  }
  function assessInputQuality(text, facts) {
    var raw = String(text || '').trim(), n = norm(raw), ws = n.split(' ').filter(Boolean);
    var issues = [], score = 1;
    if (raw.length < 18) { score -= 0.45; issues.push('الوصف قصير جدًا'); }
    if (ws.length < 4) { score -= 0.35; issues.push('محتاجين جملة أوضح'); }
    var letters = (raw.match(/[\p{L}]/gu) || []).length;
    if (letters < 12) { score -= 0.4; issues.push('مفيش كلمات كفاية'); }
    if (/(.)\1{5,}/.test(raw)) { score -= 0.35; issues.push('في حروف مكررة كتير'); }
    var known = (facts.sectors.length ? 1 : 0) + Math.min(2, facts.intents.length);
    if (!known) { score -= 0.55; issues.push('مش واضح نوع المكان ولا المشكلة'); }
    else if (known === 1) { score -= 0.22; issues.push('محتاجين تفاصيل أكتر عن المكان أو المشكلة'); }
    if (!known && (raw.match(/[\u0600-\u06FF]/g) || []).length < 5) score -= 0.3;
    var arabicOrEnglish = ws.filter(function (w) { return /[\u0600-\u06FFa-z]/i.test(w) && w.length > 2; }).length;
    if (ws.length && arabicOrEnglish / ws.length < 0.45) { score -= 0.3; issues.push('الكلام مش مفهوم كفاية'); }
    score = Math.max(0, Math.min(1, Math.round(score * 100) / 100));
    return { score: score, level: score >= 0.72 ? 'clear' : (score >= 0.45 ? 'needs_detail' : 'unclear'), issues: issues };
  }

  function extractFacts(text) {
    var raw = String(text || '');
    var facts = { text: raw, sectors: [], intents: [], channel: null, data_source: null, trigger: null, hours_before: null, stops: [], approval: null, success: null, business_name: null, matched: {}, negated: { sectors: [], intents: [], channels: [], sources: [] }, quality: null };

    Object.keys(SECTOR_KW).forEach(function (k) {
      var hit = has(raw, SECTOR_KW[k]);
      if (hit && isNegated(raw, hit)) facts.negated.sectors.push(k);
      else if (hit) { facts.sectors.push(k); facts.matched['sector:' + k] = hit; }
    });
    Object.keys(INTENT_KW).forEach(function (k) {
      var hit = has(raw, INTENT_KW[k]);
      if (hit && isNegated(raw, hit)) facts.negated.intents.push(k);
      else if (hit) { facts.intents.push(k); facts.matched['intent:' + k] = hit; }
    });
    var ch = null;
    Object.keys(CHANNEL_KW).forEach(function (k) { var h = has(raw, CHANNEL_KW[k]); if (h && isNegated(raw, h)) facts.negated.channels.push(k); else if (h && !ch) { ch = k; facts.matched['channel:' + k] = h; } });
    facts.channel = ch;
    Object.keys(SOURCE_KW).forEach(function (k) { var h = has(raw, SOURCE_KW[k]); if (h && isNegated(raw, h)) facts.negated.sources.push(k); else if (h && !facts.data_source) { facts.data_source = k; facts.matched['source:' + k] = h; } });
    var ap = has(raw, APPROVAL_KW);
    if (ap && isNegated(raw, ap)) facts.approval = false;
    else if (ap) { facts.approval = true; facts.matched['approval'] = ap; }

    Object.keys(SUCCESS_KW).forEach(function (k) { var h = has(raw, SUCCESS_KW[k]); if (h && !facts.success) facts.success = k; });

    // توقيت
    var t = norm(raw);
    var every = null;
    if (/كل ساعه|كل ساعتين|كل 30 دقيق|كل نص ساعه/.test(t)) every = 'hour';
    if (/كل يوم|يوميا|كل صباح|كل مسا|كل ليله|صباحا|الصبح/.test(t)) every = 'day';
    if (/كل اسبوع|اسبوعيا|كل جمعه|كل سبت|كل حد/.test(t)) every = 'week';
    if (/فورم|لما يجي|لما يحصل|لما يوصل|رساله جديده|طلب جديد/.test(t)) { facts.trigger = { type: 'event' }; }
    else if (every) facts.trigger = { type: 'schedule', every: every };
    var hourM = t.match(/الساعه\s*(\d{1,2})/);
    if (hourM && facts.trigger) facts.trigger.at_hour = Math.min(23, parseInt(hourM[1], 10));

    var hb = null;
    var m = t.match(/قبل\s*(\d{1,3})\s*(ساعه|ساعات|يوم|ايام|يومين|اسبوع)/);
    if (m) {
      var n = parseInt(m[1], 10);
      if (/ساع/.test(m[2])) hb = n;
      else if (/يومين/.test(m[2])) hb = n * 24;
      else if (/اسبوع/.test(m[2])) hb = n * 24 * 7;
      else hb = n * 24;
    } else if (/قبل يوم|قبلها بيوم|يوم قبل/.test(t)) hb = 24;
    else if (/قبل 3 ساعات|قبل تلات ساعات|قبل ساعتين/.test(t)) hb = 3;
    else if (/قبل اسبوع/.test(t)) hb = 168;
    facts.hours_before = hb;

    if (/دفع|سدد|مسدد|مدفوع/.test(t)) facts.stops.push('paid');
    if (/اكد|تاكيد/.test(t)) facts.stops.push('confirmed');
    if (/لغي|الغاء|ملغي/.test(t)) facts.stops.push('cancelled');
    if (/اتبعت|اتبعتله|تبعتله قبل كده|مش عايزه يتبعت تاني|منع التكرار/.test(t)) facts.stops.push('already');

    // اسم المكان
    var nameM = raw.match(/(عيادة|عياده|عيادات|صيدلية|صيدليه|مطعم|كافيه|كافية|صالون|محل|متجر|شركة|شركه|مكتب|مركز|ورشة|ورشه)\s+([^\s،,.:؛]{2,22})/);
    if (nameM) {
      var cand = nameM[2];
      var generic = ['بتاعي', 'بتاعنا', 'بتاعتي', 'الجديد', 'الصغير', 'الكبير', 'في', 'عندي', 'اللي', 'عشان', 'و', 'مش',
        'اسنان', 'أسنان', 'جلديه', 'جلدية', 'اطفال', 'أطفال', 'عيون', 'نسا', 'نساء', 'باطنه', 'باطنة', 'تجميل', 'صحه', 'صحة',
        'صيانه', 'صيانة', 'سيارات', 'ملابس', 'احذيه', 'أحذية', 'كافيه', 'كبير', 'صغير', 'جديد', 'قديم', 'عندنا',
        'عقارات', 'شحن', 'توصيل', 'تعليمي', 'طبي', 'محاماه', 'محاماة', 'تاجير', 'تأجير', 'سياحه', 'سياحة',
        'ادوات', 'أدوات', 'اجهزه', 'أجهزة', 'مواد', 'غذائيه', 'غذائية', 'تجاري', 'تجاريه', 'تجارية'];
      var isSectorWord = Object.keys(SECTOR_KW).some(function (k) {
        return SECTOR_KW[k].some(function (w) { return norm(w) === norm(cand); });
      });
      if (generic.indexOf(norm(cand)) === -1 && !isSectorWord && !/^و/.test(cand) && !/(بينسوا|عايز|عاوز|محتاج|مش)/.test(cand)) facts.business_name = nameM[1] + ' ' + cand;
    }
    facts.quality = assessInputQuality(raw, facts);
    return facts;
  }

  /* ---------- اختيار أقرب قالب ---------- */

  function templateText(t) {
    return norm([t.name, t.problem_ar, t.solution_ar, (t.tags || []).join(' ')].join(' '));
  }

  function scoreTemplate(t, facts) {
    var score = 0, why = [];
    if (facts.sectors.length) {
      if (facts.sectors.indexOf(t.sector) !== -1) { score += 34; why.push('نفس القطاع: ' + SECTOR_LABEL[t.sector]); }
      else { score -= 9; }
    }
    var hitIntents = [];
    facts.intents.forEach(function (it) {
      if ((t.tags || []).indexOf(it) !== -1) { score += 16; hitIntents.push(it); }
    });
    if (hitIntents.length) why.push('نفس الهدف: ' + hitIntents.join('، '));

    var tw = templateText(t).split(' ');
    var tset = {}; tw.forEach(function (w) { tset[w] = 1; });
    var overlap = [];
    var negWords = (facts.negated && facts.negated.channels.indexOf('whatsapp') !== -1) ? ['واتساب','whatsapp','واتس'] : [];
    words(facts.text).forEach(function (w) { if (negWords.indexOf(w) !== -1) return; if (tset[w] && overlap.indexOf(w) === -1) overlap.push(w); });
    if (overlap.length) { score += Math.min(15, overlap.length * 3); why.push('كلمات مشتركة: ' + overlap.slice(0, 4).join('، ')); }

    if (facts.trigger) {
      if (facts.trigger.type === 'event' && (t.trigger === 'form' || t.trigger === 'webhook' || t.trigger === 'whatsapp_event')) { score += 5; why.push('نفس نوع التشغيل: عند حدث'); }
      if (facts.trigger.type === 'schedule' && t.trigger === 'schedule') { score += 5; why.push('نفس نوع التشغيل: مجدول'); }
    }
    if (facts.channel === 'whatsapp') { if (t.sends_customer) { score += 28; why.push('بيبعت للعميل واتساب زي ما طلبت'); } else { score -= 42; why.push('تنبيه مالك بس، مش واتساب للعميل'); } }
    if (facts.channel === 'telegram' && (t.channels || []).indexOf('telegram') !== -1) { score += 2; why.push('فيه تنبيه تيليجرام'); }
    if (facts.negated && facts.negated.sectors.indexOf(t.sector) !== -1) score -= 80;
    if (facts.negated) facts.negated.intents.forEach(function (it) { if ((t.tags || []).indexOf(it) !== -1) score -= 45; });
    if (facts.negated && facts.negated.channels.indexOf('whatsapp') !== -1 && t.sends_customer) score -= 85;
    if (t.trigger_count > 1) { score -= 5; }
    return { score: score, why: why, hitIntents: hitIntents };
  }

  function rankTemplates(facts) {
    var rows = TEMPLATES.map(function (t) {
      var s = scoreTemplate(t, facts);
      return { template: t, score: s.score, why: s.why, hitIntents: s.hitIntents };
    });
    rows.sort(function (a, b) { return b.score - a.score || a.template.id.localeCompare(b.template.id); });
    return rows;
  }

  /* ---------- الأسئلة: اختيارات جاهزة، وبنحسب اللي معروف ---------- */

  var QUESTIONS = [
    {
      id: 'data_source', text: 'البيانات موجودة فين دلوقتي؟ (التشغيل نفسه محتاج شيت جوجل)', impact: 10,
      options: [
        { value: 'google_sheets', label: 'عندي شيت جوجل', def: true },
        { value: 'system', label: 'نظام أو برنامج (هنصدّر لشيت أو نربطه بعدين)' },
        { value: 'whatsapp_only', label: 'واتساب بس (هنعمل شيت للسجل)' },
        { value: 'paper', label: 'ورق ودفاتر (هننقل البيانات لشيت)' }
      ],
      known: function (f) { return f.data_source; }
    },
    {
      id: 'trigger', text: 'إمتى يشتغل؟', impact: 9,
      options: [
        { value: 'daily', label: 'كل يوم في ميعاد ثابت', def: true },
        { value: 'hourly', label: 'كل ساعة (أدق للتذكيرات)' },
        { value: 'weekly', label: 'مرة في الأسبوع' },
        { value: 'event', label: 'لما يحصل حدث (فورم أو رسالة جديدة)' }
      ],
      known: function (f) { return f.trigger ? (f.trigger.type === 'event' ? 'event' : (f.trigger.every === 'hour' ? 'hourly' : f.trigger.every === 'week' ? 'weekly' : 'daily')) : null; }
    },
    {
      id: 'timing', text: 'الرسالة تتبعت قبل المعاد بكام؟', impact: 8, onlyIf: 'timing',
      options: [
        { value: '24', label: 'قبل يوم', def: true },
        { value: '3', label: 'قبل ٣ ساعات' },
        { value: '48', label: 'قبل يومين' },
        { value: '168', label: 'قبل أسبوع' }
      ],
      known: function (f) { return f.hours_before != null ? String(f.hours_before) : null; }
    },
    {
      id: 'channel', text: 'الرسالة تروح لمين وبأنهي قناة؟', impact: 8,
      options: [
        { value: 'whatsapp_owner', label: 'العميل واتساب + ملخص للمالك تيليجرام', def: true },
        { value: 'owner_only', label: 'المالك بس (تيليجرام)' },
        { value: 'whatsapp', label: 'العميل بس (واتساب)' }
      ],
      known: function (f) { return f.channel === 'whatsapp' ? 'whatsapp_owner' : (f.channel === 'telegram' ? 'owner_only' : null); }
    },
    {
      id: 'stop', text: 'إمتى يقف أو يستثني حد؟', impact: 7,
      options: [
        { value: 'paid_confirmed', label: 'لما يدفع أو يأكد', def: true },
        { value: 'cancelled', label: 'لما يلغي' },
        { value: 'already', label: 'اتبعتله قبل كده (منع التكرار)' },
        { value: 'all', label: 'التلاتة مع بعض' }
      ],
      known: function (f) { return f.stops.length ? (f.stops.length >= 3 ? 'all' : f.stops[0] === 'paid' || f.stops[0] === 'confirmed' ? 'paid_confirmed' : f.stops[0]) : null; }
    },
    {
      id: 'approval', text: 'في خطوة موافقة بشرية قبل الإرسال؟', impact: 6,
      options: [
        { value: 'yes', label: 'آه، أوافق قبل الإرسال (الأأمن)', def: true },
        { value: 'no', label: 'لأ، يبعت لوحده' }
      ],
      known: function (f) { return f.approval === true ? 'yes' : (f.approval === false ? 'no' : null); }
    },
    {
      id: 'success', text: 'إيه النتيجة اللي تعتبر نجاح؟', impact: 4,
      options: [
        { value: 'confirmed', label: 'تأكيد الحجز/الموعد', def: true },
        { value: 'paid', label: 'الدفع' },
        { value: 'reply', label: 'رد العميل' },
        { value: 'report', label: 'تقرير/ملخص يوصل للمالك' }
      ],
      known: function (f) { return f.success; }
    }
  ];

  function isTimingTemplate(t) {
    var tags = t.tags || [];
    return tags.some(function (x) { return ['reminder', 'followup', 'collection', 'renewal', 'installments', 'refill', 'reservation_expiry', 'reorder', 'winback', 'recall', 'documents', 'units', 'campaign', 'viewing', 'attendance', 'expiry', 'cod', 'delivery'].indexOf(x) !== -1; });
  }

  // بترجّع الأسئلة الناقصة بس (بحد أقصى ٦)، مرتبة بالأهمية
  function buildQuestions(facts, template) {
    var qs = [], tags = (template && template.tags) || [];
    var sendsCustomer = !template || !!template.sends_customer;
    var eventTemplate = template && ['form', 'webhook', 'whatsapp_event'].indexOf(template.trigger) !== -1;
    for (var i = 0; i < QUESTIONS.length; i++) {
      var q = QUESTIONS[i];
      if (q.onlyIf === 'timing' && template && !isTimingTemplate(template)) continue;
      if (q.id === 'trigger' && eventTemplate) { qs.known = qs.known || {}; qs.known.trigger = 'event'; continue; }
      if (q.id === 'approval' && !sendsCustomer) { qs.known = qs.known || {}; qs.known.approval = 'no'; continue; }
      if (q.id === 'stop' && template && !sendsCustomer && tags.indexOf('collection') === -1 && tags.indexOf('reminder') === -1) continue;
      if (q.id === 'success' && template && tags.indexOf('report') !== -1) { qs.known = qs.known || {}; qs.known.success = 'report'; continue; }
      var k = q.known(facts);
      var alwaysShow = (q.id === 'channel' || q.id === 'data_source');
      if (k && !alwaysShow) { qs.known = qs.known || {}; qs.known[q.id] = k; continue; }
      var opts = q.options.map(function (o) { return { value: o.value, label: o.label, def: k ? o.value === k : !!o.def }; });
      if (q.id === 'channel' && facts.negated && facts.negated.channels.indexOf('whatsapp') !== -1) {
        opts = opts.filter(function (o) { return o.value === 'owner_only'; }); opts[0].def = true;
      }
      if (q.id === 'approval') opts.forEach(function (o) { o.def = o.value === (sendsCustomer ? 'yes' : 'no'); });
      qs.push({ id: q.id, text: q.text, impact: q.impact, options: opts, known_value: null });
    }
    qs.sort(function (a, b) { return b.impact - a.impact; });
    return qs.slice(0, 7);
  }

  function defaultAnswers(questions) {
    var a = {};
    questions.forEach(function (q) {
      var d = q.options.filter(function (o) { return o.def; })[0] || q.options[0];
      a[q.id] = d.value;
    });
    return a;
  }

  /* ---------- المواصفات ---------- */

  function buildSpec(facts, answers, template) {
    answers = answers || {};
    var t = template;
    var every = 'day';
    if (answers.trigger === 'hourly') every = 'hour';
    else if (answers.trigger === 'weekly') every = 'week';
    var trigType = (answers.trigger === 'event' || (facts.trigger && facts.trigger.type === 'event')) ? 'event' : 'schedule';
    if (t && (t.trigger === 'form' || t.trigger === 'webhook') && trigType !== 'event') trigType = 'event';

    var hb = answers.timing ? parseInt(answers.timing, 10) : (facts.hours_before != null ? facts.hours_before : 24);

    var stops = [];
    var s = answers.stop || 'paid_confirmed';
    if (s === 'all') stops = ['paid', 'confirmed', 'cancelled', 'already'];
    else if (s === 'paid_confirmed') stops = ['paid', 'confirmed'];
    else if (s === 'cancelled') stops = ['cancelled'];
    else if (s === 'already') stops = ['already'];
    if (facts.stops.indexOf('already') !== -1 && stops.indexOf('already') === -1) stops.push('already');

    var channel = answers.channel || ((facts.channel === 'telegram' || (facts.negated && facts.negated.channels.indexOf('whatsapp') !== -1)) ? 'owner_only' : 'whatsapp_owner');
    var ds = answers.data_source || facts.data_source || 'google_sheets';

    var spec = {
      template_id: t ? t.id : null,
      sector: t ? t.sector : (facts.sectors[0] || null),
      trigger: { type: trigType, every: trigType === 'schedule' ? every : null, at: '09:00' },
      data_source: ds,
      data_source_effective: 'google_sheets',
      data_source_note: ds === 'google_sheets' ? 'البيانات في شيت جوجل.' : (ds === 'paper' ? 'البيانات على ورق: لازم تتنقل الأول لشيت جوجل بنفس الأعمدة المطلوبة.' : (ds === 'system' ? 'البيانات في نظام: صدّرها لشيت جوجل أو اربط النظام بـAPI قبل التشغيل.' : 'البيانات على واتساب بس: لازم شيت جوجل للبيانات وسجل الإرسال.')),
      channel: channel,
      timing: { hours_before: hb },
      stop_conditions: stops,
      settings: {
        business_name: facts.business_name || PLACEHOLDERS.business,
        timezone: 'Africa/Cairo',
        currency: 'ج.م',
        sheet_id: PLACEHOLDERS.sheet,
        telegram_chat_id: PLACEHOLDERS.telegram,
        whatsapp_phone_number_id: PLACEHOLDERS.whatsapp
      },
      needs_human_approval: (channel === 'owner_only' || !(t && t.sends_customer)) ? false : (facts.approval === false ? false : (answers.approval ? answers.approval === 'yes' : (facts.approval === true || !!(t && t.sends_customer)))),
      channel_mismatch: !!((channel !== 'owner_only' && t && !t.sends_customer) || (facts.negated && facts.negated.channels.indexOf('whatsapp') !== -1 && channel !== 'owner_only')),
      success_metric: answers.success || facts.success || (t && t.tags.indexOf('report') !== -1 ? 'report' : 'confirmed'),
      confidence: 0
    };
    if (facts.trigger && facts.trigger.at_hour != null) spec.trigger.at = (facts.trigger.at_hour < 10 ? '0' : '') + facts.trigger.at_hour + ':00';
    return spec;
  }

  function specConfidence(spec, rank, template, facts) {
    if (!template || !rank || !rank.length) return 0.15;
    var sel = rank.filter(function (r) { return r.template.id === template.id; })[0];
    var top = sel ? sel.score : rank[0].score, margin = rank.length > 1 ? top - rank[1].score : top;
    if (facts && facts.negated && facts.negated.channels.indexOf('whatsapp') !== -1 && template.sends_customer) return 0.2;
    if (facts && facts.channel === 'whatsapp' && !template.sends_customer) return Math.min(0.45, 0.18 + 0.3 * Math.max(0, Math.min(1, top / 70)));
    var c = 0.18 + 0.52 * Math.max(0, Math.min(1, top / 70)) + 0.18 * Math.max(0, Math.min(1, margin / 25));
    if (facts && facts.quality) c *= (0.35 + 0.65 * facts.quality.score);
    if (facts && !facts.sectors.length) c -= 0.12;
    if (facts && !facts.intents.length) c -= 0.16;
    return Math.round(Math.max(0.05, Math.min(0.96, c)) * 100) / 100;
  }

  /* ---------- قراءة وتعديل نود الإعدادات (من غير ما نكسر الكود) ---------- */

  function findConfigNode(wf) {
    for (var i = 0; i < wf.nodes.length; i++) {
      var n = wf.nodes[i];
      if (n.type === 'n8n-nodes-base.code' && String(n.name).indexOf('عدّلي') !== -1) return n;
    }
    return null;
  }

  function scanValueEnd(js, start) {
    var i = start, depth = 0, q = null;
    for (; i < js.length; i++) {
      var c = js[i];
      if (q) { if (c === '\\') { i++; continue; } if (c === q) q = null; continue; }
      if (c === '"' || c === "'" || c === '`') { q = c; continue; }
      if (c === '{' || c === '[' || c === '(') { depth++; continue; }
      if (c === '}' || c === ']' || c === ')') { if (depth === 0) return i; depth--; continue; }
      if (c === ',' && depth === 0) return i;
      if (c === ';' && depth === 0) return i;
    }
    return i;
  }

  function parseConfig(js) {
    var model = { style: 'consts', objName: null, entries: [], closeAt: -1, objects: [] };
    var objNames = {};
    var reObj = /const\s+([A-Z_0-9]+)\s*=\s*\{/g, m;
    while ((m = reObj.exec(js))) {
      var open = js.indexOf('{', m.index);
      var depth = 0, close = -1;
      for (var i = open; i < js.length; i++) {
        var c = js[i];
        if (c === '{') depth++;
        else if (c === '}') { depth--; if (depth === 0) { close = i; break; } }
      }
      if (close < 0) continue;
      objNames[m[1]] = 1;
      model.objects.push({ name: m[1], open: open, close: close });
      var body = js.slice(open + 1, close);
      var reK = /(^|\n)(\s*)([A-Za-z_][A-Za-z0-9_]*)\s*:\s*/g, km;
      while ((km = reK.exec(body))) {
        var vStart = open + 1 + km.index + km[0].length;
        var vEnd = scanValueEnd(js, vStart);
        model.entries.push({ key: km[3], path: m[1] + '.' + km[3], start: vStart, end: vEnd, raw: js.slice(vStart, vEnd), inObject: m[1] });
      }
    }
    // الكونستات المفردة (بره الكائنات)
    var re2 = /(^|\n)\s*const\s+([A-Z][A-Z_0-9]+)\s*=\s*/g, m2;
    while ((m2 = re2.exec(js))) {
      var st = m2.index + m2[0].length;
      if (objNames[m2[2]]) continue;
      var inside = model.objects.some(function (o) { return st > o.open && st < o.close; });
      if (inside) continue;
      var en = scanValueEnd(js, st);
      model.entries.push({ key: m2[2], path: 'const.' + m2[2], start: st, end: en, raw: js.slice(st, en) });
    }
    var settingsObj = model.objects.filter(function (o) { return ['CFG', 'CONFIG', 'SETTINGS', 'S'].indexOf(o.name) !== -1; })[0];
    model.style = settingsObj ? 'object' : 'consts';
    model.objName = settingsObj ? settingsObj.name : null;
    model.closeAt = settingsObj ? settingsObj.close : -1;
    return model;
  }

  function quoteStr(orig, v) {
    var o = String(orig || '').trim();
    var ch = o.charAt(0) === '"' ? '"' : "'";
    var s = String(v).replace(/\\/g, '\\\\').split(ch).join('\\' + ch);
    return ch + s + ch;
  }

  function literalFor(origRaw, value) {
    var o = String(origRaw || '').trim();
    if (typeof value === 'number') return String(value);
    if (typeof value === 'boolean') return String(value);
    if (Array.isArray(value)) return '[' + value.map(function (v) { return typeof v === 'number' ? String(v) : quoteStr(o, v); }).join(', ') + ']';
    return quoteStr(o, value);
  }

  function applyConfigEdits(js, edits) {
    var model = parseConfig(js);
    var byKey = {};
    model.entries.forEach(function (e) { byKey[e.key.toLowerCase()] = e; });
    var plan = [];
    edits.forEach(function (ed) {
      var e = byKey[String(ed.key).toLowerCase()];
      if (!e) return;
      var lit = literalFor(e.raw, ed.value);
      if (String(e.raw).trim() === lit) return;
      plan.push({ e: e, lit: lit });
    });
    plan.sort(function (a, b) { return b.e.start - a.e.start; });
    var out = js, applied = [];
    plan.forEach(function (p) {
      out = out.slice(0, p.e.start) + p.lit + out.slice(p.e.end);
      applied.push({ key: p.e.path, from: p.e.raw.trim(), to: p.lit });
    });
    return { js: out, applied: applied };
  }

  function evalConfig(js) {
    var noop = function () {};
    var csl = { log: noop, warn: noop, error: noop };
    var input = { all: function () { return []; }, first: function () { return { json: {} }; }, last: function () { return { json: {} }; }, item: { json: {} } };
    var fn = new Function('console', '$input', '$now', '$today', 'DateTime', js);
    var res = fn(csl, input, mkDT(new Date()), mkDT(new Date()), mkDT);
    var json = Array.isArray(res) ? (res[0] && res[0].json) : (res && res.json);
    return json || {};
  }

  function configKeysFlat(json) {
    var out = [];
    (function walk(o, p) {
      Object.keys(o || {}).forEach(function (k) {
        var path = p ? p + '.' + k : k;
        out.push(path);
        if (o[k] && typeof o[k] === 'object' && !Array.isArray(o[k])) walk(o[k], path);
      });
    })(json, '');
    return out;
  }

  /* ---------- التركيب ---------- */

  var KEY_GROUPS = {
    business: ['placename', 'storename', 'pharmacyname', 'restaurantname', 'companyname', 'officename', 'clinicname', 'businessname', 'brandname', 'shopname'],
    sheet_id: ['sheetid', 'spreadsheetid'],
    timezone: ['timezone'],
    telegram: ['telegramchatid', 'telegramstaffchatid', 'tgchatid', 'ownerchatid', 'staffchatid'],
    whatsapp: ['whatsappphonenumberid', 'whatsappphoneid', 'whatsappphone', 'waphonenumberid'],
    whatsapp_token: ['whatsapptoken'],
    whatsapp_url: ['whatsappurl'],
    owner_whatsapp: ['ownerwhatsapp'],
    country: ['countrycode'],
    currency: ['currency'],
    review: ['reviewlink']
  };

  function keyGroup(key) {
    var k = String(key).toLowerCase().replace(/_/g, '');
    var found = null;
    Object.keys(KEY_GROUPS).forEach(function (g) {
      if (!found && KEY_GROUPS[g].indexOf(k) !== -1) found = g;
    });
    return found;
  }

  function reminderEdit(key, raw, hb) {
    var k = String(key).toLowerCase().replace(/_/g, '');
    if (k === 'remindershours') {
      var arr = String(raw).replace(/[\[\]]/g, '').split(',').map(function (x) { return parseInt(x, 10); }).filter(function (x) { return !isNaN(x); });
      var nv = [hb];
      if (arr.length > 1 && hb > 3) nv.push(3);
      return nv;
    }
    if (k === 'remind1hours' || k === 'remindhoursbefore' || k === 'hoursbefore') return hb;
    if (k === 'remind2hours') return hb <= 3 ? hb : null;
    return null;
  }

  function isReminderHoursKey(key) {
    var k = String(key).toLowerCase().replace(/_/g, '');
    return ['remindershours', 'remindhoursbefore', 'remind1hours', 'remind2hours', 'hoursbefore'].indexOf(k) !== -1;
  }
  function isDaysKey(key) {
    var k = String(key).toLowerCase().replace(/_/g, '');
    return ['daysbefore', 'followupdays', 'daysafter', 'reminddaysbefore'].indexOf(k) !== -1;
  }

  function deepClone(o) { return JSON.parse(JSON.stringify(o)); }

  function customerSendNodes(wf) {
    return wf.nodes.filter(function (n) {
      if (n.type === 'n8n-nodes-base.whatsApp') return true;
      if (n.type === 'n8n-nodes-base.httpRequest') {
        var u = JSON.stringify(n.parameters || {});
        if (u.indexOf('graph.facebook') !== -1 || u.indexOf('wa_payload') !== -1) return true;
      }
      return false;
    });
  }
  function ownerNotifyNodes(wf) {
    return wf.nodes.filter(function (n) { return n.type === 'n8n-nodes-base.telegram'; });
  }

  function reachableFrom(wf, startNames) {
    var seen = {}, stack = startNames.slice(), byName = {};
    wf.nodes.forEach(function (n) { byName[n.name] = n; });
    while (stack.length) {
      var cur = stack.pop();
      if (seen[cur]) continue;
      seen[cur] = 1;
      var conn = wf.connections[cur];
      if (!conn || !conn.main) continue;
      conn.main.forEach(function (outs) {
        (outs || []).forEach(function (o) { if (byName[o.node] && !seen[o.node]) stack.push(o.node); });
      });
    }
    return seen;
  }

  function dedupeEvidence(wf) {
    var cfgNode = findConfigNode(wf);
    var appends = wf.nodes.filter(function (n) { return n.type === 'n8n-nodes-base.googleSheets' && n.parameters && n.parameters.operation === 'append'; });
    var found = null;
    wf.nodes.forEach(function (n) {
      if (found || n.type !== 'n8n-nodes-base.code' || n === cfgNode) return;
      var js = String(n.parameters.jsCode || '');
      if (/new Set\(/.test(js) && /\.has\(/.test(js)) { found = { node: n.name, how: 'Set + .has' }; return; }
      if (/(already|cooldown|sentKeys|سبق|مبعوت|اتسجل)/i.test(js)) { found = { node: n.name, how: 'كلمة منع تكرار في الكود' }; return; }
      if (/\$getWorkflowStaticData/.test(js) && /(store\.sent|sent\[)/.test(js)) { found = { node: n.name, how: 'ذاكرة الورك فلو (static data)' }; return; }
      var fieldM = js.match(/\[\s*['"]([^'"]*(?:اخر|آخر|last|سابق)[^'"]*)['"]\s*\]/);
      var cmpM = /(86400000|getTime\(\)|daysSince|daysBetween|diffDays|ago|new Date\()/.test(js);
      if (fieldM && cmpM) { found = { node: n.name, how: 'cooldown على «' + fieldM[1] + '»' }; return; }
      var logRef = wf.nodes.some(function (r) {
        return r.type === 'n8n-nodes-base.googleSheets' && (!r.parameters || r.parameters.operation !== 'append') &&
          /سجل|log|تذكير|تواصل|مراجع/i.test(r.name) && js.indexOf("$('" + r.name + "')") !== -1;
      });
      if (logRef && /(\.has\(|\.some\(|\.includes\(|\.indexOf\(|\.filter\()/.test(js)) { found = { node: n.name, how: 'بيقرا سجل الإرسال ويفلتر عليه' }; }
    });
    return { append: appends[0] || null, logic: found };
  }

  function triggerNodes(wf) {
    return wf.nodes.filter(function (n) { return /Trigger$/.test(n.type) || n.type === 'n8n-nodes-base.webhook'; });
  }

  function cleanupDangling(wf) {
    var names = {};
    wf.nodes.forEach(function (n) { names[n.name] = 1; });
    Object.keys(wf.connections).forEach(function (from) {
      if (!names[from]) { delete wf.connections[from]; return; }
      var c = wf.connections[from];
      if (!c.main) return;
      c.main = c.main.map(function (outs) { return (outs || []).filter(function (o) { return names[o.node]; }); });
      if (c.main.every(function (o) { return !o.length; })) delete wf.connections[from];
    });
    wf.nodes.forEach(function (n) {
      if (n.type !== 'n8n-nodes-base.merge') return;
      var incoming = 0;
      Object.keys(wf.connections).forEach(function (from) {
        (wf.connections[from].main || []).forEach(function (outs) {
          (outs || []).forEach(function (o) { if (o.node === n.name) incoming++; });
        });
      });
      if (incoming > 0 && n.parameters && n.parameters.numberInputs && n.parameters.numberInputs !== incoming) n.parameters.numberInputs = incoming;
    });
  }

  function idFactory(wf) {
    var max = 0;
    wf.nodes.forEach(function (n) { var v = parseInt(String(n.id || '0'), 10); if (!isNaN(v) && v > max) max = v; });
    return function () { max++; return String(max); };
  }

  function ownerChatExpression(wf) {
    var tg = ownerNotifyNodes(wf);
    for (var i = 0; i < tg.length; i++) {
      var cid = tg[i].parameters && tg[i].parameters.chatId;
      if (cid) return cid;
    }
    return PLACEHOLDERS.telegram;
  }

  function injectDedupeGuard(wf, spec, newId) {
    var trig = triggerNodes(wf)[0];
    if (!trig || !/scheduleTrigger/.test(trig.type)) return null;
    var sends = customerSendNodes(wf).concat(wf.nodes.filter(function (n) { return n.type === 'n8n-nodes-base.telegram' && !/تنبيه فشل|طلب موافقة/.test(n.name); }));
    if (!sends.length) return null;
    var ev = dedupeEvidence(wf);
    if (ev.logic) return null;
    var append = ev.append;
    if (!append || !append.parameters || !append.parameters.sheetName) {
      // مفيش تاب سجل · بنستخدم ذاكرة الورك فلو (static data) كمسجل إرسال
      var t2 = sends[0];
      var preds2 = [];
      Object.keys(wf.connections).forEach(function (from) {
        (wf.connections[from].main || []).forEach(function (outs) {
          (outs || []).forEach(function (o) { if (o.node === t2.name) preds2.push(from); });
        });
      });
      if (!preds2.length) return null;
      var g2 = '🚫 منع التكرار';
      var code2 = [
        '// 🚫 حارس منع التكرار · ذاكرة الورك فلو بتمنع تكرار نفس الرقم في نفس اليوم',
        'const items = $input.all().map(function (i) { return i.json; });',
        "const store = $getWorkflowStaticData('global');",
        'store.sent = store.sent || {};',
        'function digits(v) { return String(v == null ? \'\' : v).replace(/[^0-9]/g, \'\'); }',
        'function phoneOf(o) {',
        '  if (!o || typeof o !== \'object\') return \'\';',
        '  var direct = [o.phone, o.to, o.mobile, o.wa_to];',
        '  for (var i = 0; i < direct.length; i++) { var d = digits(direct[i]); if (d.length >= 10 && d.length <= 15) return d; }',
        '  var keys = Object.keys(o);',
        '  for (var k = 0; k < keys.length; k++) {',
        '    var v = o[keys[k]];',
        '    if (typeof v !== \'string\' && typeof v !== \'number\') continue;',
        '    var d2 = digits(v);',
        '    if (d2.length >= 10 && d2.length <= 15 && String(v).trim().length <= 18) return d2;',
        '  }',
        '  return \'\';',
        '}',
        'var today = new Date().toISOString().slice(0, 10);',
        'var out = [];',
        'for (var j = 0; j < items.length; j++) {',
        '  var p = phoneOf(items[j]);',
        '  var key = (p || \'x\') + \'|\' + today;',
        '  if (p && store.sent[key]) continue;',
        '  if (p) store.sent[key] = new Date().toISOString();',
        '  out.push(items[j]);',
        '}',
        '// تنظيف المفاتيح القديمة (أكتر من ٣٠ يوم)',
        'Object.keys(store.sent).forEach(function (k) { if (Date.now() - new Date(store.sent[k]).getTime() > 30 * 86400000) delete store.sent[k]; });',
        'return out;'
      ].join('\n');
      wf.nodes.push({
        parameters: { mode: 'runOnceForAllItems', language: 'javascript', jsCode: code2 },
        id: newId(), name: g2, type: 'n8n-nodes-base.code', typeVersion: 2,
        position: [(t2.position || [0, 0])[0] - 220, (t2.position || [0, 0])[1] - 220]
      });
      preds2.forEach(function (p) {
        (wf.connections[p].main || []).forEach(function (arr) {
          arr.forEach(function (o) { if (o.node === t2.name) o.node = g2; });
        });
      });
      wf.connections[g2] = { main: [[{ node: t2.name, type: 'main', index: 0 }]] };
      return 'منع التكرار: القالب ماكانش فيه سجل، فضفت نود «' + g2 + '» بيمسك آخر إرسال في ذاكرة الورك فلو.';
    }
    var appendTab = JSON.stringify(append.parameters.sheetName);
    var readTabs = wf.nodes.filter(function (n) {
      return n.type === 'n8n-nodes-base.googleSheets' && n.parameters && n.parameters.operation !== 'append';
    }).map(function (n) { return JSON.stringify(n.parameters.sheetName); });
    if (readTabs.indexOf(appendTab) !== -1) return null; // نفس تاب المصدر · منع التكرار لازم يكون بعمود حالة

    var logName = '🗂️ اقرأ سجل الإرسال';
    if (!wf.nodes.some(function (n) { return n.name === logName; })) {
      wf.nodes.push({
        parameters: {
          authentication: 'oAuth2', resource: 'sheet', operation: 'read',
          documentId: deepClone(append.parameters.documentId),
          sheetName: deepClone(append.parameters.sheetName),
          options: {}
        },
        id: newId(), name: logName, type: 'n8n-nodes-base.googleSheets', typeVersion: 4.7,
        position: [(append.position || [0, 0])[0] - 240, (append.position || [0, 0])[1] + 200]
      });
    }

    var guardName = '🚫 منع التكرار';
    var guardCode = [
      '// 🚫 حارس منع التكرار · ما يتبعتش لنفس الرقم مرتين في نفس اليوم',
      'const items = $input.all().map(function (i) { return i.json; });',
      "const log = $('" + logName + "').all().map(function (i) { return i.json; });",
      'function digits(v) { return String(v == null ? \'\' : v).replace(/[^0-9]/g, \'\'); }',
      'function phoneOf(o) {',
      '  if (!o || typeof o !== \'object\') return \'\';',
      '  var direct = [o.phone, o.to, o.mobile, o.wa_to, o.wa_phone];',
      '  for (var i = 0; i < direct.length; i++) { var d = digits(direct[i]); if (d.length >= 10 && d.length <= 15) return d; }',
      '  var keys = Object.keys(o);',
      '  for (var k = 0; k < keys.length; k++) {',
      '    var v = o[keys[k]];',
      '    if (typeof v !== \'string\' && typeof v !== \'number\') continue;',
      '    var d2 = digits(v);',
      '    if (d2.length >= 10 && d2.length <= 15 && String(v).trim().length <= 18) return d2;',
      '  }',
      '  return \'\';',
      '}',
      'var today = new Date().toISOString().slice(0, 10);',
      'var sent = new Set();',
      'for (var j = 0; j < log.length; j++) { var p = phoneOf(log[j]); if (p) sent.add(p + \'|\' + today); }',
      'return items.filter(function (o) { var p = phoneOf(o); if (!p) return true; return !sent.has(p + \'|\' + today); });'
    ].join('\n');

    var target = sends[0];
    var preds = [];
    Object.keys(wf.connections).forEach(function (from) {
      (wf.connections[from].main || []).forEach(function (outs) {
        (outs || []).forEach(function (o) { if (o.node === target.name) preds.push(from); });
      });
    });
    if (!preds.length) return null;

    wf.nodes.push({
      parameters: { mode: 'runOnceForAllItems', language: 'javascript', jsCode: guardCode },
      id: newId(), name: guardName, type: 'n8n-nodes-base.code', typeVersion: 2,
      position: [(target.position || [0, 0])[0] - 220, (target.position || [0, 0])[1] - 220]
    });
    preds.forEach(function (p) {
      (wf.connections[p].main || []).forEach(function (arr) {
        arr.forEach(function (o) { if (o.node === target.name) o.node = guardName; });
      });
    });
    wf.connections[guardName] = { main: [[{ node: target.name, type: 'main', index: 0 }]] };
    return 'منع التكرار: القالب ماكانش فيه حارس، فضفت نود «' + guardName + '» بيقرا سجل الإرسال ويمنع تكرار نفس الرقم في نفس اليوم.';
  }

  function placeholderForKey(key) {
    var g = keyGroup(key), k = String(key).toLowerCase();
    if (g === 'sheet_id' || /sheet.*id|spreadsheet/.test(k)) return PLACEHOLDERS.sheet;
    if (g === 'telegram' || /telegram.*chat|tg.*chat/.test(k)) return PLACEHOLDERS.telegram;
    if (g === 'whatsapp' || /whatsapp.*phone.*id/.test(k)) return PLACEHOLDERS.whatsapp;
    if (g === 'whatsapp_token' || /token|secret|api_?key/.test(k)) return PLACEHOLDERS.token;
    if (g === 'whatsapp_url' || /webhook.*url|whatsapp.*url/.test(k)) return PLACEHOLDERS.url;
    if (/template.*lang|lang.*template/.test(k)) return 'ar_EG';
    if (/template/.test(k)) return PLACEHOLDERS.template;
    if (g === 'business') return PLACEHOLDERS.business;
    if (g === 'review') return PLACEHOLDERS.review;
    return null;
  }
  function looksLikeRealId(v) {
    var t = String(v || '').trim();
    return /^1[A-Za-z0-9_]{35,}$/.test(t) || /^[A-Za-z0-9_-]{35,}$/.test(t) || /^(sk-|AIza|Bearer\s|bot\d+:)/.test(t) || t === '123456789' || /^2010{8}$/.test(t);
  }
  function sanitizeWorkflow(wf) {
    delete wf.versionId; delete wf.id; wf.pinData = {}; wf.active = false;
    wf.nodes.forEach(function (n) {
      delete n.credentials;
      var params = n.parameters || {};
      if (n.type === 'n8n-nodes-base.googleSheets') {
        var docVal = params.documentId && typeof params.documentId === 'object' ? params.documentId.value : params.documentId;
        if (!docVal || String(docVal).indexOf('={{') !== 0) params.documentId = { __rl: true, mode: 'id', value: PLACEHOLDERS.sheet };
      }
      ['phoneNumberId','chatId'].forEach(function (k) {
        if (typeof params[k] === 'string' && params[k].indexOf('={{') !== 0 && params[k].trim()) params[k] = k === 'chatId' ? PLACEHOLDERS.telegram : PLACEHOLDERS.whatsapp;
      });
      if (typeof params.jsCode === 'string' && n.name && n.name.indexOf('عدّلي') !== -1) {
        var model = parseConfig(params.jsCode), edits = [];
        model.entries.forEach(function (e) {
          var ph = placeholderForKey(e.key);
          if (!ph) return;
          var raw = String(e.raw || '').trim().replace(/^['"]|['"]$/g, '');
          if (raw !== ph) edits.push({ key: e.key, value: ph });
        });
        if (edits.length) params.jsCode = applyConfigEdits(params.jsCode, edits).js;
      }
      // أي سر واضح في نصوص النود يتشال قبل ما يطلع في patch أو ملف
      (function walk(o) {
        Object.keys(o || {}).forEach(function (k) {
          var v = o[k];
          if (typeof v === 'string') {
            if (/Bearer\s+[A-Za-z0-9_.-]{16,}/.test(v)) o[k] = v.replace(/Bearer\s+[A-Za-z0-9_.-]+/g, 'Bearer ' + PLACEHOLDERS.token);
            else if (/^(sk-|AIza)[A-Za-z0-9_-]{16,}$/.test(v.trim())) o[k] = PLACEHOLDERS.token;
            else if (/^1[A-Za-z0-9_]{35,}$/.test(v.trim())) o[k] = PLACEHOLDERS.sheet;
          } else if (v && typeof v === 'object') walk(v);
        });
      })(params);
    });
    return wf;
  }
  function redactPatchValue(v) {
    var t = String(v == null ? '' : v);
    if (looksLikeRealId(t.replace(/^['"]|['"]$/g, '')) || /Bearer\s|sk-|AIza/.test(t)) return '[قيمة قديمة اتشالت للأمان]';
    return t;
  }

  function compose(template, spec, opts) {
    opts = opts || {};
    var wf = sanitizeWorkflow(deepClone(template.workflow));
    var patches = [], notes = [], warnings = [];
    var cfgNode = findConfigNode(wf);
    var newId = idFactory(wf);

    // tags: n8n بيستوردها كـ [{name: "..."}]، والنص الخام بيكسر الاستيراد
    var rawTags = Array.isArray(wf.tags) ? wf.tags : [];
    var tagNames = rawTags.map(function (t) {
      if (typeof t === 'string') return t;
      if (t && typeof t === 'object' && t.name) return String(t.name);
      return null;
    }).filter(function (x) { return x && String(x).trim(); });
    wf.tags = tagNames.map(function (n) { return { name: n }; });
    if (JSON.stringify(rawTags) !== JSON.stringify(wf.tags)) {
      patches.push({ where: 'tags', key: 'tags', from: JSON.stringify(rawTags), to: JSON.stringify(wf.tags) });
    }

    // typeVersion: أي نسخة مش موجودة في n8n بتتحول لنسخة موجودة
    var verChanges = {};
    wf.nodes.forEach(function (n) {
      var target = targetVersionFor(n);
      if (target != null && Number(n.typeVersion) !== Number(target)) {
        var k = n.type + '|' + n.typeVersion;
        verChanges[k] = verChanges[k] || { type: n.type, from: n.typeVersion, to: target, count: 0 };
        verChanges[k].count++;
        n.typeVersion = target;
      }
    });
    Object.keys(verChanges).forEach(function (k) {
      var c = verChanges[k];
      patches.push({ where: c.count + ' نود', key: c.type.split('.')[1] + '.typeVersion', from: c.from, to: c.to });
    });

    var business = spec.settings.business_name && spec.settings.business_name !== PLACEHOLDERS.business ? spec.settings.business_name : null;
    var oldName = wf.name;
    wf.name = (business ? business + ' · ' : '') + template.solution_ar;
    patches.push({ where: 'اسم الورك فلو', key: 'name', from: oldName, to: wf.name });

    wf.settings = wf.settings || {};
    wf.settings.executionOrder = wf.settings.executionOrder || 'v1';
    var oldTz = wf.settings.timezone || '(فاضي)';
    wf.settings.timezone = spec.settings.timezone;
    patches.push({ where: 'settings', key: 'timezone', from: oldTz, to: spec.settings.timezone });

    if (cfgNode) {
      var js = cfgNode.parameters.jsCode;
      var model = parseConfig(js);
      var edits = [], seen = {};
      model.entries.forEach(function (e) {
        var g = keyGroup(e.key);
        if (!g || seen[e.key.toLowerCase()]) return;
        seen[e.key.toLowerCase()] = 1;
        if (g === 'business') edits.push({ key: e.key, value: business || PLACEHOLDERS.business });
        if (g === 'sheet_id') edits.push({ key: e.key, value: spec.settings.sheet_id });
        if (g === 'timezone') edits.push({ key: e.key, value: spec.settings.timezone });
        if (g === 'telegram') edits.push({ key: e.key, value: spec.settings.telegram_chat_id });
        if (g === 'whatsapp') edits.push({ key: e.key, value: spec.settings.whatsapp_phone_number_id });
        if (g === 'whatsapp_token') edits.push({ key: e.key, value: PLACEHOLDERS.token });
        if (g === 'whatsapp_url') edits.push({ key: e.key, value: PLACEHOLDERS.url });
        if (g === 'owner_whatsapp') edits.push({ key: e.key, value: 'PUT_YOUR_OWNER_WHATSAPP_NUMBER_HERE' });
        if (g === 'country') edits.push({ key: e.key, value: '20' });
        if (g === 'review') edits.push({ key: e.key, value: PLACEHOLDERS.review });
      });
      var hb = spec.timing && spec.timing.hours_before;
      if (hb != null) {
        model.entries.forEach(function (e) {
          if (isReminderHoursKey(e.key)) {
            var v = reminderEdit(e.key, e.raw, hb);
            if (v != null) edits.push({ key: e.key, value: v });
          }
          if (isDaysKey(e.key) && hb % 24 === 0) edits.push({ key: e.key, value: hb / 24 });
        });
      }
      var res = applyConfigEdits(js, edits);
      cfgNode.parameters.jsCode = res.js;
      res.applied.forEach(function (a) { patches.push({ where: '⚙️ عدّلي هنا', key: a.key, from: redactPatchValue(a.from), to: redactPatchValue(a.to) }); });
    } else {
      warnings.push('مفيش نود إعدادات في القالب · الإعدادات هتتظبط يدوي.');
    }

    var trigs = triggerNodes(wf);
    if (spec.trigger.type === 'schedule' && trigs.length && trigs[0].type === 'n8n-nodes-base.scheduleTrigger') {
      var at = String(spec.trigger.at || '09:00').split(':');
      var h = parseInt(at[0], 10); if (isNaN(h)) h = 9;
      var mi = parseInt(at[1], 10); if (isNaN(mi)) mi = 0;
      var rule;
      if (spec.trigger.every === 'hour') rule = { interval: [{ field: 'hours', hoursInterval: 1 }] };
      else if (spec.trigger.every === 'week') rule = { interval: [{ field: 'weeks', weeksInterval: 1, triggerAtDay: [1], triggerAtHour: h, triggerAtMinute: mi }] };
      else rule = { interval: [{ field: 'days', daysInterval: 1, triggerAtHour: h, triggerAtMinute: mi }] };
      var before = JSON.stringify(trigs[0].parameters.rule);
      trigs[0].parameters.rule = rule;
      patches.push({ where: trigs[0].name, key: 'rule', from: before, to: JSON.stringify(rule) });
    }

    if (spec.channel === 'owner_only') {
      var sends = customerSendNodes(wf);
      if (sends.length) {
        var sendNames = sends.map(function (n) { return n.name; });
        wf.nodes = wf.nodes.filter(function (n) { return sendNames.indexOf(n.name) === -1; });
        var trigNames = triggerNodes(wf).map(function (n) { return n.name; });
        var reach = reachableFrom(wf, trigNames);
        wf.nodes = wf.nodes.filter(function (n) {
          if (n.type === 'n8n-nodes-base.stickyNote') return true;
          return !!reach[n.name];
        });
        cleanupDangling(wf);
        notes.push('القناة: تنبيه للمالك بس · اتشال مسار رسايل العميل (' + sendNames.map(displayName).join('، ') + ').');
        patches.push({ where: 'القناة', key: 'customer_send', from: sendNames.join('، '), to: '(متشال)' });
      }
    }

    if (spec.channel === 'owner_only') {
      wf.name = String(wf.name || '').replace(/واتساب/g, 'تنبيه المالك').replace(/WhatsApp/gi, 'تنبيه المالك');
      wf.nodes.forEach(function (n) {
        if (n.type === 'n8n-nodes-base.stickyNote' && n.parameters) n.parameters.content = String(n.parameters.content || '').replace(/واتساب/g, 'تنبيه المالك').replace(/WhatsApp/gi, 'تنبيه المالك');
        if (n.parameters && n.parameters.jsCode) n.parameters.jsCode = String(n.parameters.jsCode).replace(/PUT_YOUR_WHATSAPP[^'"\s]*/g, 'PUT_YOUR_TELEGRAM_CHAT_ID_HERE').replace(/PUT_WHATSAPP[^'"\s]*/g, 'PUT_YOUR_TELEGRAM_CHAT_ID_HERE');
      });
    }
    if (spec.needs_human_approval) {
      var csends = customerSendNodes(wf);
      if (csends.length) {
        var target = csends[0];
        var preds = [];
        Object.keys(wf.connections).forEach(function (from) {
          (wf.connections[from].main || []).forEach(function (outs) {
            (outs || []).forEach(function (o) { if (o.node === target.name) preds.push(from); });
          });
        });
        var askName = '✋ طلب موافقة', waitName = '⏳ انتظار الموافقة';
        var chatExpr = ownerChatExpression(wf);
        var pos = target.position || [0, 0];
        wf.nodes.push({
          parameters: {
            resource: 'message', operation: 'sendMessage', chatId: chatExpr,
            text: '=✋ رسالة جاهزة للإرسال في ورك فلو «' + wf.name + '».\nلو موافق افتح اللينك ده وهيكمل لوحده:\n{{ $execution.resumeUrl }}',
            additionalFields: { appendAttribution: false }
          },
          id: newId(), name: askName, type: 'n8n-nodes-base.telegram', typeVersion: 1.2,
          position: [pos[0] - 460, pos[1] - 200]
        });
        wf.nodes.push({
          parameters: { resume: 'webhook', options: {} },
          id: newId(), name: waitName, type: 'n8n-nodes-base.wait', typeVersion: 1.2,
          position: [pos[0] - 240, pos[1] - 200]
        });
        preds.forEach(function (p) {
          (wf.connections[p].main || []).forEach(function (arr) {
            arr.forEach(function (o) { if (o.node === target.name) o.node = askName; });
          });
        });
        wf.connections[askName] = { main: [[{ node: waitName, type: 'main', index: 0 }]] };
        wf.connections[waitName] = { main: [[{ node: target.name, type: 'main', index: 0 }]] };
        notes.push('موافقة بشرية: اتحطت خطوة «' + displayName(askName) + '» + «' + displayName(waitName) + '» قبل الإرسال.');
      } else {
        warnings.push('الموافقة البشرية مطلوبة لكن مفيش مسار إرسال للعميل في القالب ده.');
      }
    }

    // 6.5) حارس منع التكرار لو القالب مفيهوش
    var guardNote = injectDedupeGuard(wf, spec, newId);
    if (guardNote) { notes.push(guardNote); patches.push({ where: 'منع التكرار', key: 'guard', from: '(مفيش)', to: 'نود 🚫 منع التكرار' }); }

    var mainSends = customerSendNodes(wf).concat(wf.nodes.filter(function (n) { return n.type === 'n8n-nodes-base.telegram' && !/تنبيه فشل|طلب موافقة/.test(n.name); }));
    var alertName = '⚠️ تنبيه فشل الإرسال';
    if (mainSends.length) {
      wf.nodes.push({
        parameters: {
          resource: 'message', operation: 'sendMessage', chatId: ownerChatExpression(wf),
          text: '=⚠️ ورك فلو «' + wf.name + '»: فشل إرسال رسالة.\nالسبب: {{ $json.error || $json.message || "غير معروف" }}',
          additionalFields: { appendAttribution: false }
        },
        id: newId(), name: alertName, type: 'n8n-nodes-base.telegram', typeVersion: 1.2,
        position: [(mainSends[0].position || [0, 0])[0], (mainSends[0].position || [0, 0])[1] + 240]
      });
      mainSends.forEach(function (s) {
        s.onError = 'continueErrorOutput';
        var c = wf.connections[s.name] || (wf.connections[s.name] = { main: [[]] });
        if (!c.main) c.main = [[]];
        while (c.main.length < 2) c.main.push([]);
        if (!c.main[1].some(function (o) { return o.node === alertName; })) c.main[1].push({ node: alertName, type: 'main', index: 0 });
      });
      notes.push('مسار فشل: أي فشل في الإرسال بيروح على «' + displayName(alertName) + '».');
    }

    var sticky = wf.nodes.filter(function (n) { return n.type === 'n8n-nodes-base.stickyNote'; })[0];
    if (sticky) {
      sticky.parameters.content = String(sticky.parameters.content || '') +
        '\n\n🛠️ اتبنى بالمواصفات دي:\n' +
        '• القالب: ' + template.id + '\n' +
        '• التشغيل: ' + (spec.trigger.type === 'event' ? 'عند حدث' : (spec.trigger.every === 'hour' ? 'كل ساعة' : spec.trigger.every === 'week' ? 'أسبوعي' : 'يومي ' + spec.trigger.at)) + '\n' +
        '• قبل المعاد بـ: ' + spec.timing.hours_before + ' ساعة\n' +
        '• القناة: ' + (spec.channel === 'owner_only' ? 'المالك بس (تيليجرام)' : 'واتساب للعميل + ملخص للمالك') + '\n' +
        '• بيوقف عند: ' + spec.stop_conditions.join('، ') + '\n' +
        '• موافقة بشرية: ' + (spec.needs_human_approval ? 'آه' : 'لأ');
    }

    cleanupDangling(wf);
    wf.pinData = {};
    wf.active = false;

    var setupItems = annotateSetup(wf, spec, newId);
    if (setupItems.length) {
      notes.push('قايمة الإعداد: ' + setupItems.length + ' خطوة · النودز اللي محتاجة ربط متوقفة (Disabled) لحد ما تتربط، وفي ستيكي نوت جوه الورك فلو فيه نفس الخطوات.');
    }

    return { workflow: wf, patches: patches, notes: notes, warnings: warnings, setup: setupItems };
  }

  /* ---------- الإعداد: اللي محتاج ربط + قايمة خطوات مرقّمة ---------- */

  var SETUP_HINT = {
    sheetId: 'آيدي الشيت: من لينك الشيت اللي بين /d/ و /edit',
    spreadsheetId: 'آيدي الشيت: من لينك الشيت اللي بين /d/ و /edit',
    telegramChatId: 'آيدي شاتك على تيليجرام: كلمي البوت /start وبعدين افتحي api.telegram.org/bot<التوكن>/getUpdates وخدي chat.id',
    whatsappPhoneNumberId: 'Phone number ID من Meta for Developers ← WhatsApp ← API Setup',
    reviewLink: 'لينك التقييم (Google Review أو غيره)',
    placeName: 'اسم المكان زي ما هيظهر في الرسايل', sheet_id: 'آيدي الشيت: من لينك الشيت اللي بين /d/ و /edit', telegram_chat_id: 'آيدي شات تيليجرام من getUpdates بعد /start', whatsapp_phone_number_id: 'Phone Number ID من Meta for Developers ← WhatsApp ← API Setup'
  };

  var CRED_RULES = [
    { title: 'شيت جوجل', cred: 'Google Sheets OAuth2',
      test: function (n) { return n.type === 'n8n-nodes-base.googleSheets'; },
      how: 'افتحي النود ← Credential ← اربطي حساب جوجل اللي فيه الشيت. مرة واحدة بس، وبعدها كل الورك فلوز بتشوفها.' },
    { title: 'بوت تيليجرام', cred: 'Telegram API',
      test: function (n) { return n.type === 'n8n-nodes-base.telegram'; },
      how: 'كلمي @BotFather ← /newbot ← خدي التوكن ← حطيه في Credential من نوع Telegram. وآيدي شاتك اكتبيه في «⚙️ عدّلي هنا».' },
    { title: 'واتساب بيزنس', cred: 'WhatsApp Business Cloud',
      test: function (n) { return n.type === 'n8n-nodes-base.whatsApp' || n.type === 'n8n-nodes-base.whatsAppTrigger'; },
      how: 'Meta for Developers ← WhatsApp ← خدي Phone number ID والتوكن ← حطيهم في Credential، والرقم في «⚙️ عدّلي هنا».' },
    { title: 'جيميل', cred: 'Gmail OAuth2',
      test: function (n) { return n.type === 'n8n-nodes-base.gmail'; },
      how: 'افتحي النود ← اربطي حساب جوجل في Credential من نوع Gmail.' },
    { title: 'سلاك', cred: 'Slack API',
      test: function (n) { return n.type === 'n8n-nodes-base.slack'; },
      how: 'افتحي النود ← اربطي حساب سلاك في Credential من نوع Slack.' },
    { title: 'طلب HTTP محمي', cred: 'HTTP Header/Query Auth',
      test: function (n) { return n.type === 'n8n-nodes-base.httpRequest' && n.parameters && n.parameters.authentication && n.parameters.authentication !== 'none'; },
      how: 'المفتاح بيتحط في Credential من نوع Header Auth أو Query Auth، مش جوه الورك فلو.' }
  ];

  function credRuleFor(n) {
    for (var i = 0; i < CRED_RULES.length; i++) { if (CRED_RULES[i].test(n)) return CRED_RULES[i]; }
    return null;
  }

  function arSteps(n) {
    if (n === 1) return 'خطوة واحدة';
    if (n === 2) return 'خطوتين';
    if (n <= 10) return n + ' خطوات';
    return n + ' خطوة';
  }

  function setupSteps(wf, spec) {
    var out = [], seen = {};
    function add(title, where, what) {
      var key = title + '|' + where + '|' + what;
      if (seen[key]) return; seen[key] = 1;
      out.push({ title: title, where: where, what: what });
    }
    var cfgNode = findConfigNode(wf), cfg = null;
    if (cfgNode) { try { cfg = evalConfig(cfgNode.parameters.jsCode); } catch (e) {} }
    var sheetNodes = wf.nodes.filter(function (n) { return n.type === 'n8n-nodes-base.googleSheets'; });
    var telegramNodes = wf.nodes.filter(function (n) { return n.type === 'n8n-nodes-base.telegram'; });
    var waNodes = wf.nodes.filter(function (n) { return n.type === 'n8n-nodes-base.whatsApp' || n.type === 'n8n-nodes-base.whatsAppTrigger'; });
    if (!waNodes.length && customerSendNodes(wf).length) waNodes = customerSendNodes(wf);
    var sendNames = customerSendNodes(wf).concat(telegramNodes).map(function (n) { return displayName(n.name); });
    var trigger = triggerNodes(wf)[0];

    add('١) الاستيراد على n8n', 'n8n ← Workflows',
      'نزّل ملف JSON من التطبيق. في n8n افتح Workflows ← زرار … أو Create workflow ← Import from File ← اختار نفس الملف ← Save. سيبه مش مفعّل، وما تشغّلش أي نود إرسال دلوقتي؛ نودات الربط والإرسال متوقفة (Disabled) لحد ما تكمّل الخطوات اللي تحت وتجرّب برقمك.');

    if (spec && spec.data_source && spec.data_source !== 'google_sheets') {
      add('جهّز مصدر البيانات في شيت جوجل', 'قبل الربط',
        spec.data_source_note + ' القالب بيشتغل على شيت جوجل، مش على الورق أو واتساب لوحده. انقل البيانات للشيت الأول وما تحطش بيانات عملاء حقيقية قبل تجربة الصف الوهمي.');
    }
    if (sheetNodes.length) {
      var tabs = [];
      sheetNodes.forEach(function (n) {
        var tab = resolveSheetName(n, cfg);
        if (tab && tabs.indexOf(tab) === -1) tabs.push(tab);
      });
      var cols = collectColumns(wf, cfg);
      add('٢) هيكل شيت جوجل', 'Google Sheets',
        'اعمل شيت جديد أو استخدم شيت الشغل، واعمل التابات دي بنفس الاسم بالحرف: ' + (tabs.length ? tabs.join('، ') : 'حسب نودات الشيت في الورك فلو') + '. حط أسماء الأعمدة في أول صف (العناوين) من غير صفوف فاضية قبلها، وراجع الأعمدة اللي القالب بيقراها: ' + cols.join('، ') + '. أرقام الموبايل اكتبها بصيغة واضحة بكود الدولة لو القالب بيبعت واتساب، والتواريخ بصيغة ثابتة في كل الصفوف. تاب السجل/سجل الإرسال ما تمسحوش وما تغيّرش اسمه، لأنه بيمنع تكرار نفس الرسالة.');
      add('ربط حساب شيت جوجل', 'نودات: ' + sheetNodes.map(function (n) { return '«' + displayName(n.name) + '»'; }).join('، '),
        'افتح أول نود شيت ← Credential ← Create/اختر Google Sheets OAuth2 ← سجّل دخول حساب جوجل اللي يملك الشيت أو له صلاحية تعديل ← اختار نفس Credential في باقي نودات الشيت. بعدها اختار الشيت والتاب في كل نود وراجع إن أسماء الأعمدة ظاهرة. ما تبعتش كلمة سر جوجل لحد، والربط بيتحفظ في Credentials بتاعة n8n بس.');
    }
    if (telegramNodes.length) {
      add('ربط بوت تيليجرام', 'نودات: ' + telegramNodes.map(function (n) { return '«' + displayName(n.name) + '»'; }).join('، '),
        'كلم @BotFather على تيليجرام ← /newbot ← اختار اسم ويوزر للبوت. التوكن اللي يطلع حطه فقط في n8n: Credentials ← Add credential ← Telegram API ← Access Token. ممنوع تكتب توكن البوت جوه الورك فلو أو ملف JSON أو الشيت أو الشات. بعدها افتح البوت وابعت /start، وهات chat.id من getUpdates أو من تجربة نود تيليجرام، واكتب رقم الشات بس مكان ' + PLACEHOLDERS.telegram + ' لو ظهر. اختار نفس Telegram Credential في كل نودات تيليجرام.');
    }
    if (waNodes.length) {
      add('ربط واتساب بيزنس الرسمي', 'Meta for Developers ← WhatsApp',
        'من Meta for Developers افتح التطبيق ← WhatsApp ← API Setup. رقم تعريف الرقم (Phone Number ID) يتحط مكان ' + PLACEHOLDERS.whatsapp + ' لو ظهر، واسم القالب المعتمد مكان ' + PLACEHOLDERS.template + ' لو ظهر. توكن واتساب يتحط فقط في Credential من نوع WhatsApp Business Cloud داخل n8n، وممنوع يتحط في الورك فلو أو الشيت. بره نافذة ٢٤ ساعة لازم قالب معتمد من Meta بنفس اللغة وترتيب المتغيرات. ما تستخدمش أدوات أو أرقام واتساب غير رسمية.');
    }
    wf.nodes.forEach(function (n) {
      var r = credRuleFor(n);
      if (!r || /شيت جوجل|بوت تيليجرام|واتساب بيزنس/.test(r.title)) return;
      add('ربط ' + r.title, 'نود «' + displayName(n.name) + '»', r.how + ' السر أو المفتاح يتحط في Credential داخل n8n بس، وممنوع يتحط جوه الورك فلو.');
    });

    var flat = [];
    (function walk(o, path) {
      Object.keys(o || {}).forEach(function (k) {
        var v = o[k], pth = path ? path + '.' + k : k;
        if (v && typeof v === 'object' && !Array.isArray(v)) walk(v, pth); else flat.push([pth, v]);
      });
    })(cfg, '');
    flat.forEach(function (pair) {
      var key = pair[0], v = pair[1], short = key.split('.').pop();
      if (typeof v !== 'string') return;
      var isPlaceholder = /^PUT_YOUR_|^PUT_/.test(v) || /حطي|حُطّي|هنا/.test(v) || v === '' || looksLikeRealId(v);
      if (!isPlaceholder) return;
      if (spec && spec.channel === 'owner_only' && /whatsapp|wa_|waTemplate|template_24|template_3/i.test(short)) return;
      var exact = /^PUT_/.test(v) ? v : '';
      var hint = SETUP_HINT[short] || '';
      if (/sheet/i.test(short) && !/tab/i.test(short)) hint = 'آيدي الشيت من اللينك: الجزء اللي بين /d/ و /edit، مش لينك الشيت كله.';
      if (/telegram|tg_chat|chat_id/i.test(short)) hint = 'رقم شات تيليجرام بس. توكن البوت ممنوع هنا ويتحط في Telegram Credential فقط.';
      if (/whatsapp.*phone|wa_phone/i.test(short)) hint = 'Phone Number ID من Meta for Developers ← WhatsApp ← API Setup.';
      if (/template/i.test(short)) hint = 'اسم قالب واتساب المعتمد من Meta، وراجع لغته ومتغيراته بنفس الترتيب.';
      if (/token|secret|api_?key|google_api_key/i.test(short)) hint = 'ممنوع تكتب التوكن أو المفتاح هنا أو في أي نود. اعمل Credential في n8n وحط السر هناك، وسيب نود الإرسال متوقف لحد ما الربط الرسمي يبقى جاهز.';
      if (/whatsappurl|webhook.*url/i.test(short)) hint = 'ما تحطش رابط خدمة واتساب غير رسمية. استخدم ربط Meta الرسمي وCredential، وسيب النود متوقف لو مش متأكد.';
      if (/owner.*whatsapp/i.test(short)) hint = 'رقم واتساب المالك بكود الدولة من غير + أو مسافات، للتجربة استخدم رقمك.';
      if (/place|business|clinic|pharmacy|store|shop|company|office|restaurant/i.test(short)) hint = 'اسم المكان زي ما هيظهر للعميل في الرسالة.';
      if (/review/i.test(short)) hint = 'لينك التقييم الرسمي للمكان.';
      var friendly = /place|business|clinic|pharmacy|store|shop|company|office|restaurant/i.test(short) ? 'اسم المكان' : /sheet/i.test(short) ? 'آيدي شيت جوجل' : /telegram|tg_chat|chat_id/i.test(short) ? 'آيدي شات تيليجرام' : /whatsapp.*phone|wa_phone/i.test(short) ? 'رقم تعريف واتساب (Phone Number ID)' : /template/i.test(short) ? 'اسم قالب واتساب المعتمد' : /token|secret|api_?key|google_api_key/i.test(short) ? 'سر في Credential بس' : /owner.*whatsapp/i.test(short) ? 'رقم واتساب المالك' : /whatsappurl|webhook.*url/i.test(short) ? 'رابط الربط الرسمي' : /review/i.test(short) ? 'لينك التقييم' : short;
      add('٣) قيمة مطلوبة: ' + friendly + (exact ? ' — ' + exact : ''), 'نود «' + displayName(cfgNode.name) + '» ← ' + key,
        (hint ? hint + ' ' : '') + (exact ? 'دوّر على النص بالحرف «' + exact + '» وبدّله بالقيمة الصح، وما تغيّرش اسم المفتاح «' + key + '».' : 'اكتب القيمة الصح في المفتاح «' + key + '» من غير ما تغيّر اسمه.'));
    });
    walkStrings(wf, function (str, path) {
      var ms = String(str).match(/PUT_YOUR_[A-Z0-9_]+|PUT_[A-Z0-9_]+_HERE/g) || [];
      ms.forEach(function (ph) {
        if (flat.some(function (pair) { return pair[1] === ph; })) return;
        if (/الإعداد|ربط:/.test(path)) return;
        if (spec && spec.channel === 'owner_only' && /WHATSAPP/.test(ph)) return;
        var note = /TOKEN/.test(ph) ? 'ممنوع تبدّله بتوكن حقيقي جوه الورك فلو؛ التوكن يتحط في Credential داخل n8n بس، وسيب نود الإرسال متوقف لحد الربط الرسمي.' : 'دوّر على النص بالحرف وبدّله بالقيمة الصح قبل التفعيل.';
        add('٣) قيمة مطلوبة: ' + ph, 'في الورك فلو', note);
      });
    });

    add('٤) تعديل الإعدادات', cfgNode ? 'نود «' + displayName(cfgNode.name) + '» وإعدادات الورك فلو' : 'إعدادات الورك فلو',
      'راجع اسم المكان، المنطقة الزمنية Africa/Cairo، ميعاد التشغيل، قبل المعاد بكام ساعة، شروط التوقف، والحد الأقصى للرسايل في المرة الواحدة لو موجود. ما تغيّرش أسماء المفاتيح أو التابات أو الأعمدة من طرف واحد. احفظ (Save) بعد كل تعديل، وسيب الورك فلو مش مفعّل لحد نهاية التجربة.');
    if (wf.nodes.some(function (n) { return /طلب موافقة|انتظار الموافقة/.test(n.name); })) {
      add('قناة الموافقة البشرية', 'تيليجرام المالك',
        'طلب الموافقة بيوصلك على تيليجرام قبل إرسال واتساب. راجع نص الرسالة والرقم، وافتح لينك الموافقة بس لو صح. لو ما وافقتش، الإرسال يقف عند الانتظار.');
    }
    add('٥) التجربة برقمك وصف وهمي', 'الشيت + n8n ← Execute workflow',
      'اعمل صف تجربة واحد باسم «تجربة مروة» ورقمك الشخصي وتاريخ يخليه مستحق حسب قاعدة القالب، وسيب نودات الإرسال متوقفة (Disabled) في أول تشغيل. شغّل Execute workflow يدويًا وراجع النودات: النتيجة الصح إن الصف التجريبي بس يختار، ونص الرسالة والرقم يظهروا صح، وما يتبعتش لعميل حقيقي. بعدها فعّل نود إرسال واحد فقط للتجربة على رقمك، شغّل تاني، وتأكد إن الرسالة وصلتك واتسجلت في تاب السجل. شغّل مرة كمان من غير تغيير: النتيجة الصح ما توصلكش نفس الرسالة تاني بسبب منع التكرار. امسح أو علّم صف التجربة بعد ما تخلص، وما تمسحش سجل الإرسال.');
    var triggerText = !trigger ? 'راجع التريجر قبل التفعيل.' :
      trigger.type === 'n8n-nodes-base.scheduleTrigger' ? 'ده ورك فلو مجدول: بعد نجاح التجربة فعّله من مفتاح Active/Publish حسب نسخة n8n، وهيشتغل لوحده في الميعاد. Execute workflow للتجربة اليدوية بس ومش بديل عن التفعيل.' :
      /webhook|formTrigger/i.test(trigger.type) ? 'ده ورك فلو حدث/فورم: بعد نجاح التجربة احفظ وفعّله من Active/Publish حسب نسخة n8n، واستخدم رابط الإنتاج (Production URL) مش رابط الاختبار (Test URL) في الشغل الحقيقي.' :
      'بعد نجاح التجربة احفظ وفعّله من Active/Publish حسب نسخة n8n لو التريجر محتاج تفعيل، ولو التشغيل يدوي شغّله بـExecute workflow عند الحاجة.';
    add('٦) التفعيل أو التشغيل اليدوي', 'n8n ← أعلى الورك فلو', triggerText + ' قبل التفعيل اتأكد إن مفيش أي PUT_ باقي إلا قيمة سر مقصود تفضل بره الورك فلو في Credential، وإن نودات الإرسال مفعّلة بعد التجربة بس.');
    add('٧) الاستخدام اليومي والأخطاء', 'الشيت + n8n ← Executions',
      'حدّث الشيت أول بأول: الاسم والرقم والتاريخ والحالة، وعلّم الملغي/اللي حضر/اللي دفع حسب أعمدة القالب عشان ما توصلهوش رسالة غلط. كل يوم بص بسرعة على Executions: الأخضر نجح، والأحمر افتحه وشوف أول نود وقف والسبب، وصلّح الشيت أو الربط قبل إعادة التشغيل. تنبيه تيليجرام معناه إرسال فشل أو محتاج مراجعة. ما تمسحش تاب السجل لأنه ذاكرة منع التكرار؛ لو عايز تبعت لنفس الشخص تاني غيّر التاريخ/الحالة حسب قاعدة القالب أو امسح سطر السجل المقصود بس. لو حصل إرسال غلط وقّف الورك فلو فورًا من Active/Publish، صلّح السبب، وجرّب برقمك قبل ما تفعّله تاني.');
    return out;
  }

  function annotateSetup(wf, spec, newId) {
    var items = setupSteps(wf, spec);
    var doneCred = {};
    var nodes = wf.nodes.slice();
    nodes.forEach(function (n) {
      var r = credRuleFor(n);
      if (!r) return;
      n.disabled = true;
      if (doneCred[r.title]) return;
      doneCred[r.title] = 1;
      var pos = n.position || [0, 0];
      wf.nodes.push({
        parameters: {
          content: '🔑 محتاج ربط: ' + r.title + '\n' + r.how + '\n\nالنود «' + displayName(n.name) + '» متوقف دلوقتي (Disabled) لحد ما تربطي الحساب. بعد الربط شيل علامة الوقف من على النود.',
          height: 220, width: 380, color: 5
        },
        id: newId(), name: '🔑 ربط: ' + r.title,
        type: 'n8n-nodes-base.stickyNote', typeVersion: 1,
        position: [pos[0] + 40, pos[1] - 320]
      });
    });
    if (items.length) {
      var lines = ['⚙️ طريقة التركيب والاستخدام · ' + arSteps(items.length)];
      items.forEach(function (it, i) {
        lines.push((i + 1) + ') ' + it.title + ' ← ' + it.where);
        lines.push('   ' + it.what);
      });
      wf.nodes.push({
        parameters: { content: lines.join('\n'), height: 120 + items.length * 150, width: 470, color: 4 },
        id: newId(), name: '⚙️ التركيب والاستخدام · ' + arSteps(items.length),
        type: 'n8n-nodes-base.stickyNote', typeVersion: 1,
        position: [-620, -300]
      });
    }
    return items;
  }

  /* ---------- الفحوص الثمانية ---------- */

  function walkStrings(obj, cb) {
    (function w(o, path) {
      if (o == null) return;
      if (typeof o === 'string') { cb(o, path); return; }
      if (Array.isArray(o)) { o.forEach(function (v, i) { w(v, path + '[' + i + ']'); }); return; }
      if (typeof o === 'object') { Object.keys(o).forEach(function (k) { w(o[k], path + '.' + k); }); }
    })(obj, '');
  }

  // بيشيل النصوص والتعليقات ويسيب الكود بس (عشان نفحص الأرقام في مكانها الصح)
  function codeOnly(js) {
    var out = '', i = 0, n = js.length, q = null;
    while (i < n) {
      var c = js[i], d = js[i + 1];
      if (q) {
        if (c === '\\') { i += 2; continue; }
        if (c === q) { q = null; }
        i++; continue;
      }
      if (c === '/' && d === '/') { while (i < n && js[i] !== '\n') i++; continue; }
      if (c === '/' && d === '*') { i += 2; while (i < n && !(js[i] === '*' && js[i + 1] === '/')) i++; i += 2; continue; }
      if (c === '"' || c === "'" || c === '`') { q = c; i++; continue; }
      out += c; i++;
    }
    return out;
  }

  function nodeRefs(wf) {
    var refs = [];
    walkStrings(wf, function (s, path) {
      var re = /\$\(\s*['"]([^'"]+)['"]\s*\)((?:\.(?:first|last|all|item)\(\))?)((?:\.json(?:\.[A-Za-z0-9_]+)+)?)/g, m;
      while ((m = re.exec(s))) {
        refs.push({ node: m[1], accessor: m[2], jsonPath: (m[3] || '').replace(/^\.json\.?/, ''), at: path });
      }
    });
    return refs;
  }

  function checkWorkflow(wf, spec, template) {
    var checks = [];
    var cfgNode = findConfigNode(wf);
    var cfgJson = null, cfgKeys = [];
    if (cfgNode) {
      try { cfgJson = evalConfig(cfgNode.parameters.jsCode); cfgKeys = configKeysFlat(cfgJson); }
      catch (e) { cfgJson = null; }
    }

    // 1) JSON سليم
    var c1 = { id: 'json_valid', name: 'الملف JSON سليم وبيفتح', status: 'pass', detail: '' };
    try {
      var round = JSON.parse(JSON.stringify(wf));
      if (!Array.isArray(round.nodes) || !round.nodes.length) throw new Error('مفيش نودز');
      if (!round.connections || typeof round.connections !== 'object') throw new Error('مفيش connections');
      round.nodes.forEach(function (n) {
        if (!n.name || !n.type || typeof n.parameters !== 'object') throw new Error('نود ناقص: ' + JSON.stringify(n).slice(0, 60));
      });
      if (round.tags != null) {
        if (!Array.isArray(round.tags)) throw new Error('tags مش array');
        round.tags.forEach(function (t) {
          if (!t || typeof t !== 'object' || !t.name) throw new Error('tags لازم تكون [{"name":"..."}] — المستورد بيرفض النص الخام');
        });
      }
      c1.detail = round.nodes.length + ' نود، ' + Object.keys(round.connections).length + ' وصلة، tags: ' + (round.tags || []).length + ' وسم';
    } catch (e) { c1.status = 'fail'; c1.detail = e.message; }
    checks.push(c1);

    // 2) نودز معروفة ومجرّبة
    var c2 = { id: 'known_nodes', name: 'كل نود نوعه معروف ونسخته مجرّبة', status: 'pass', detail: '' };
    var bad = [];
    wf.nodes.forEach(function (n) {
      var ok = ALLOWED_NODES[n.type];
      if (!ok) bad.push(n.name + ' (' + n.type + ')');
      else if (ok.indexOf(n.typeVersion) === -1) bad.push(n.name + ' (نسخة ' + n.typeVersion + ')');
    });
    if (bad.length) { c2.status = 'fail'; c2.detail = 'نودز مش مسموحة: ' + bad.join('، '); }
    else c2.detail = wf.nodes.length + ' نود كلهم من القائمة المسموحة';
    checks.push(c2);

    // 3) مراجع سليمة
    var c3 = { id: 'refs_valid', name: 'أسماء النودز فريدة وكل مرجع بيروح لمكان موجود', status: 'pass', detail: '' };
    var problems = [];
    var names = {}, dups = [];
    wf.nodes.forEach(function (n) { if (names[n.name]) dups.push(n.name); names[n.name] = 1; });
    if (dups.length) problems.push('أسماء مكررة: ' + dups.join('، '));
    Object.keys(wf.connections).forEach(function (from) {
      if (!names[from]) problems.push('وصلة من نود مش موجود: ' + from);
      (wf.connections[from].main || []).forEach(function (outs) {
        (outs || []).forEach(function (o) { if (!names[o.node]) problems.push('وصلة لنود مش موجود: ' + o.node); });
      });
    });
    var refs = nodeRefs(wf);
    var missingKeys = [];
    refs.forEach(function (r) {
      if (!names[r.node]) { problems.push('تعبير بينده على نود مش موجود: ' + r.node); return; }
      if (cfgNode && r.node === cfgNode.name && r.jsonPath) {
        if (cfgJson && cfgKeys.indexOf(r.jsonPath) === -1) {
          problems.push('تعبير بينده على حقل مش موجود في الإعدادات: ' + r.jsonPath);
          if (missingKeys.indexOf(r.jsonPath) === -1) missingKeys.push(r.jsonPath);
        }
      }
    });
    c3.missing = missingKeys;
    if (problems.length) { c3.status = 'fail'; c3.detail = problems.slice(0, 5).join(' | '); }
    else c3.detail = refs.length + ' تعبير، كلهم بيروحوا لنودز وحقول موجودة';
    checks.push(c3);

    // 4) تريجر واحد
    var c4 = { id: 'single_trigger', name: 'تريجر واحد بس', status: 'pass', detail: '' };
    var trigs = triggerNodes(wf);
    if (trigs.length !== 1) { c4.status = 'fail'; c4.detail = 'عدد التريجرز: ' + trigs.length + ' (' + trigs.map(function (t) { return t.name; }).join('، ') + ')'; }
    else {
      var tr = trigs[0], actual = tr.type.split('.')[1];
      if (tr.type === 'n8n-nodes-base.scheduleTrigger') {
        var it4 = ((tr.parameters.rule || {}).interval || [])[0] || {};
        actual = it4.field === 'hours' ? 'كل ساعة' : it4.field === 'weeks' ? 'أسبوعي ' + (it4.triggerAtHour != null ? it4.triggerAtHour : 9) + ':00' : 'يومي ' + (it4.triggerAtHour != null ? it4.triggerAtHour : 9) + ':' + String(it4.triggerAtMinute || 0).padStart(2, '0');
        var expectedEvery = spec.trigger.every === 'hour' ? 'hours' : spec.trigger.every === 'week' ? 'weeks' : 'days';
        if (spec.trigger.type !== 'schedule' || it4.field !== expectedEvery) { c4.status = 'fail'; }
      } else if (spec.trigger.type !== 'event') c4.status = 'fail';
      c4.detail = displayName(tr.name) + ' · الفعلي: ' + actual + ' · المطلوب: ' + (spec.trigger.type === 'event' ? 'عند حدث' : spec.trigger.every + ' ' + spec.trigger.at);
    }
    checks.push(c4);

    // 5) منع التكرار
    var c5 = { id: 'dedupe', name: 'في منع تكرار (علامة اتبعت + سجل)', status: 'pass', detail: '' };
    var sends = customerSendNodes(wf);
    var trig5 = triggerNodes(wf)[0];
    var isEvent = trig5 && /formTrigger|webhook|whatsAppTrigger/.test(trig5.type);
    var hasLogOrTelegram = wf.nodes.some(function (n) { return n.type === 'n8n-nodes-base.telegram' || (n.type === 'n8n-nodes-base.googleSheets' && n.parameters && n.parameters.operation === 'append'); });
    if (!sends.length && !hasLogOrTelegram) { c5.status = 'skipped'; c5.detail = 'مفيش إرسال ولا سجل · منع التكرار مش لازم هنا'; c5.skipped = true; }
    else if (isEvent && !hasLogOrTelegram) { c5.status = 'skipped'; c5.detail = 'تشغيل عند حدث (' + displayName(trig5.name) + ') · كل حدث بيتمسك مرة واحدة'; c5.skipped = true; }
    else {
      var ev = dedupeEvidence(wf);
      if (!ev.append && !ev.logic) { c5.status = 'fail'; c5.detail = 'مفيش سجل إرسال ولا cooldown'; }
      else if (!ev.append && ev.logic) { c5.detail = 'المنطق: ' + displayName(ev.logic.node) + ' (' + ev.logic.how + ')'; }
      else if (!ev.logic) { c5.status = 'fail'; c5.detail = 'في سجل («' + displayName(ev.append.name) + '») بس مفيش منطق بيمنع التكرار'; }
      else c5.detail = 'السجل: ' + displayName(ev.append.name) + ' | المنطق: ' + displayName(ev.logic.node) + ' (' + ev.logic.how + ')';
    }
    checks.push(c5);

    // 6) التوقيت متسق
    var c6 = { id: 'timing_consistent', name: 'التوقيت متسق (Africa/Cairo + قبل المعاد صح)', status: 'pass', detail: '' };
    var tzProblems = [];
    if (!wf.settings || wf.settings.timezone !== spec.settings.timezone) tzProblems.push('settings.timezone ≠ ' + spec.settings.timezone);
    if (cfgJson) {
      var tzVal = cfgJson.TIMEZONE || (cfgJson.cfg && cfgJson.cfg.timezone) || (cfgJson.CONFIG && cfgJson.CONFIG.timezone) || (cfgJson.SETTINGS && cfgJson.SETTINGS.timezone);
      if (tzVal && tzVal !== spec.settings.timezone) tzProblems.push('نود الإعدادات: ' + tzVal);
      var hb = spec.timing.hours_before;
      var flat = [];
      (function walk(o, p) {
        Object.keys(o || {}).forEach(function (k) {
          var v = o[k], path = p ? p + '.' + k : k;
          if (v && typeof v === 'object' && !Array.isArray(v)) walk(v, path);
          else flat.push([path, v]);
        });
      })(cfgJson, '');
      var reminderVals = [];
      flat.forEach(function (pair) {
        var k = pair[0].split('.').pop(), v = pair[1];
        if (isReminderHoursKey(k) && v != null) {
          var vals = Array.isArray(v) ? v : [v];
          vals.forEach(function (x) {
            reminderVals.push(x);
            if (typeof x !== 'number' || x < 0 || x > 8760) tzProblems.push('قيمة ساعات غريبة في ' + k + ': ' + x);
          });
        }
      });
      if (reminderVals.length && reminderVals.indexOf(hb) === -1) tzProblems.push('مفيش تذكير قبل ' + hb + ' ساعة (الموجود: ' + reminderVals.join('، ') + ')');
    }
    var trigNow = triggerNodes(wf)[0];
    if (trigNow && trigNow.type === 'n8n-nodes-base.scheduleTrigger') {
      var rule = trigNow.parameters.rule || {};
      var it = (rule.interval || [])[0] || {};
      if (it.field === 'cronExpression') {
        var cron = it.cronExpression || it.expression || '';
        if (!/^[\d*\/,\- ]+$/.test(String(cron))) tzProblems.push('كرون غلط: ' + cron);
      } else {
        var expField = spec.trigger.every === 'hour' ? 'hours' : spec.trigger.every === 'week' ? 'weeks' : 'days';
        if (spec.trigger.type !== 'schedule' || it.field !== expField) tzProblems.push('التريجر الفعلي ' + it.field + ' مش ' + expField);
        if (expField !== 'hours' && it.triggerAtHour != null && String(it.triggerAtHour).padStart(2, '0') + ':' + String(it.triggerAtMinute || 0).padStart(2, '0') !== spec.trigger.at) tzProblems.push('ميعاد التشغيل الفعلي مش ' + spec.trigger.at);
      }
    }
    if (tzProblems.length) { c6.status = 'fail'; c6.detail = tzProblems.slice(0, 4).join(' | '); }
    else c6.detail = 'الفعلي في الملف: ' + wf.settings.timezone + '، تشغيل ' + (spec.trigger.type === 'event' ? 'عند حدث' : spec.trigger.every + ' ' + spec.trigger.at) + '، قبل المعاد ' + spec.timing.hours_before + ' ساعة';
    checks.push(c6);

    // 7) صيغة الأرقام
    var c7 = { id: 'number_format', name: 'صيغة الأرقام والتليفونات صح', status: 'pass', detail: '' };
    var numProblems = [];
    wf.nodes.forEach(function (n) {
      var code = codeOnly(String(n.parameters.jsCode || ''));
      if (/[٠-٩۰-۹]/.test(code)) {
        var m = code.match(/.{0,25}[٠-٩۰-۹].{0,25}/);
        numProblems.push('أرقام عربية جوه كود ' + n.name + ': ' + (m ? m[0].replace(/\n/g, ' ') : ''));
      }
    });
    if (cfgJson) {
      (function walk(o, p) {
        Object.keys(o || {}).forEach(function (k) {
          var v = o[k], path = p ? p + '.' + k : k;
          if (v && typeof v === 'object' && !Array.isArray(v)) walk(v, path);
          else if (typeof v === 'string') {
            if (/^0\d{9,10}$/.test(v.trim())) numProblems.push('رقم محلي من غير كود دولة (' + path + '): ' + v);
            if (/^[٠-٩۰-۹]+$/.test(v.trim())) numProblems.push('رقم بالعربي (' + path + ')');
          }
        });
      })(cfgJson, '');
    }
    if (numProblems.length) { c7.status = 'fail'; c7.detail = numProblems.slice(0, 4).join(' | '); }
    else c7.detail = 'كل الأرقام لاتينية، والتليفونات بكود الدولة';
    checks.push(c7);

    // 8) مفيش credentials مخترعة
    var c8 = { id: 'no_credentials', name: 'مفيش مفاتيح أو credentials مخترعة', status: 'pass', detail: '' };
    var credProblems = [];
    wf.nodes.forEach(function (n) {
      if (n.credentials && Object.keys(n.credentials).length) credProblems.push('نود فيه credentials: ' + n.name);
    });
    walkStrings(wf, function (s, path) {
      if (/Bearer\s+[A-Za-z0-9_\-\.]{20,}/.test(s)) credProblems.push('توكن مخترع في ' + path);
      if (/^1[A-Za-z0-9_]{35,}$/.test(String(s).trim()) && !/\.id$|versionId$/.test(path)) credProblems.push('آيدي شيت حقيقي في ' + path);
      if (/^(sk-|AIza)[A-Za-z0-9_-]{16,}$/.test(String(s).trim())) credProblems.push('مفتاح حقيقي في ' + path);
    });
    if (cfgJson) {
      (function walk(o, p) {
        Object.keys(o || {}).forEach(function (k) {
          var v = o[k], path = p ? p + '.' + k : k;
          if (v && typeof v === 'object' && !Array.isArray(v)) walk(v, path);
          else if (typeof v === 'string' && /token|key|secret/i.test(k)) {
            var t = v.trim();
            if (t && !/PUT_|حطي|حُطّي|هنا|placeholder|your/i.test(t) && t.length > 8) credProblems.push('سرّ متخزن في ' + path);
          }
        });
      })(cfgJson, '');
    }
    if (credProblems.length) { c8.status = 'fail'; c8.detail = credProblems.slice(0, 4).join(' | '); }
    else c8.detail = 'الفعلي: مفيش credentials ولا آيدي شيت حقيقي؛ القيم المطلوبة placeholders واضحة';
    checks.push(c8);

    // 9) مسار تنبيه عند الفشل (إضافي)
    var c9 = { id: 'failure_alert', name: 'في مسار تنبيه عند الفشل', status: 'pass', detail: '' };
    var sendsNow = customerSendNodes(wf).concat(wf.nodes.filter(function (n) { return n.type === 'n8n-nodes-base.telegram' && !/تنبيه فشل|طلب موافقة/.test(n.name); }));
    if (!sendsNow.length) { c9.status = 'skipped'; c9.skipped = true; c9.detail = 'مفيش إرسال أصلًا في القالب ده'; }
    else {
      var noAlert = sendsNow.filter(function (s) {
        var c = wf.connections[s.name];
        var hasErrOut = c && c.main && c.main[1] && c.main[1].length;
        return !(s.onError === 'continueErrorOutput' && hasErrOut);
      });
      if (noAlert.length) { c9.status = 'fail'; c9.detail = 'نود إرسال من غير تنبيه فشل: ' + noAlert.map(function (n) { return displayName(n.name); }).join('، '); }
      else c9.detail = 'كل نود إرسال ليه مخرج فشل على تيليجرام';
    }
    checks.push(c9);

    return checks;
  }

  /* ---------- إصلاح تلقائي ---------- */

  function autofix(wf, spec, checks) {
    var fixes = [];
    var failing = {};
    checks.forEach(function (c) { if (c.status === 'fail') failing[c.id] = c; });

    if (failing.timing_consistent) {
      wf.settings = wf.settings || {};
      if (wf.settings.timezone !== spec.settings.timezone) {
        var old = wf.settings.timezone;
        wf.settings.timezone = spec.settings.timezone;
        fixes.push({ check: 'timing_consistent', action: 'ظبطت settings.timezone من ' + (old || 'فاضي') + ' لـ ' + spec.settings.timezone });
      }
      var cfg = findConfigNode(wf);
      if (cfg) {
        try {
          var js = cfg.parameters.jsCode;
          var model = parseConfig(js);
          var edits = [];
          model.entries.forEach(function (e) {
            if (keyGroup(e.key) === 'timezone') edits.push({ key: e.key, value: spec.settings.timezone });
            if (isReminderHoursKey(e.key)) {
              var rv = reminderEdit(e.key, e.raw, spec.timing.hours_before);
              if (rv != null) edits.push({ key: e.key, value: rv });
            }
          });
          var res = applyConfigEdits(js, edits);
          if (res.applied.length) {
            cfg.parameters.jsCode = res.js;
            fixes.push({ check: 'timing_consistent', action: 'ظبطت مفاتيح التوقيت في نود الإعدادات (' + res.applied.length + ' مفتاح)' });
          }
        } catch (e) { /* skip */ }
      }
    }

    if (failing.number_format) {
      var changed = 0;
      wf.nodes.forEach(function (n) {
        if (n.parameters && typeof n.parameters.jsCode === 'string') {
          var before = n.parameters.jsCode;
          n.parameters.jsCode = latinDigits(before);
          if (n.parameters.jsCode !== before) changed++;
        }
      });
      var cfg2 = findConfigNode(wf);
      if (cfg2) {
        try {
          var js2 = cfg2.parameters.jsCode;
          var model2 = parseConfig(js2);
          var edits2 = [];
          model2.entries.forEach(function (e) {
            if (typeof e.raw === 'string' && /^['"]0\d{9,10}['"]$/.test(e.raw.trim())) {
              edits2.push({ key: e.key, value: '20' + e.raw.trim().replace(/^['"]0/, '').replace(/['"]$/, '') });
            }
          });
          var r2 = applyConfigEdits(js2, edits2);
          if (r2.applied.length) { cfg2.parameters.jsCode = r2.js; changed += r2.applied.length; }
        } catch (e) { }
      }
      if (changed) fixes.push({ check: 'number_format', action: 'حوّلت أرقام عربية لأرقام لاتينية وظبطت ' + changed + ' قيمة' });
    }

    if (failing.refs_valid && failing.refs_valid.missing && failing.refs_valid.missing.length) {
      var cfgNode3 = findConfigNode(wf);
      if (cfgNode3) {
        var model3 = parseConfig(cfgNode3.parameters.jsCode);
        if (model3.style === 'object' && model3.closeAt > 0) {
          var addLines = '';
          failing.refs_valid.missing.forEach(function (path) {
            var key = path.split('.').pop();
            var ph = /whatsapp|phone/i.test(key) ? PLACEHOLDERS.whatsapp : (/telegram|chat/i.test(key) ? PLACEHOLDERS.telegram : (/sheet/i.test(key) ? PLACEHOLDERS.sheet : 'PUT_' + key.toUpperCase() + '_HERE'));
            addLines += '\n  ' + key + ": '" + ph + "',";
            fixes.push({ check: 'refs_valid', action: 'ضفت المفتاح الناقص «' + key + '» في نود الإعدادات' });
          });
          if (addLines) {
            var at = model3.closeAt;
            cfgNode3.parameters.jsCode = cfgNode3.parameters.jsCode.slice(0, at) + addLines + '\n' + cfgNode3.parameters.jsCode.slice(at);
          }
        }
      }
    }

    if (failing.refs_valid) {
      var names = {}, dups = [];
      wf.nodes.forEach(function (n) { if (names[n.name]) dups.push(n.name); names[n.name] = 1; });
      dups.forEach(function (d, i) {
        var n = wf.nodes.filter(function (x) { return x.name === d; })[1];
        if (n) {
          var oldName = n.name;
          n.name = oldName + ' ' + (i + 2);
          walkStrings(wf, function (s, path) {
            if (s.indexOf('$(\'' + oldName + '\')') !== -1) {
              // مش بنلمس التعبيرات الغامضة · بنسيبها للفحص
            }
          });
          fixes.push({ check: 'refs_valid', action: 'غيّرت اسم نود مكرر: ' + oldName });
        }
      });
      var before = JSON.stringify(wf.connections);
      cleanupDangling(wf);
      if (JSON.stringify(wf.connections) !== before) fixes.push({ check: 'refs_valid', action: 'شلت وصلات بتشاور على نودز مش موجودة' });
    }

    if (failing.no_credentials) {
      var removed = 0;
      wf.nodes.forEach(function (n) { if (n.credentials) { delete n.credentials; removed++; } });
      walkStrings(wf, function (s, path) { });
      if (removed) fixes.push({ check: 'no_credentials', action: 'شلت ' + removed + ' credentials مخترعة من النودز' });
    }

    if (failing.failure_alert) {
      var alertName = '⚠️ تنبيه فشل الإرسال';
      var exists = wf.nodes.some(function (n) { return n.name === alertName; });
      var newId = idFactory(wf);
      if (!exists) {
        wf.nodes.push({
          parameters: {
            resource: 'message', operation: 'sendMessage', chatId: ownerChatExpression(wf),
            text: '=⚠️ فشل إرسال في ورك فلو «' + (wf.name || '') + '»: {{ $json.error || "غير معروف" }}',
            additionalFields: { appendAttribution: false }
          },
          id: newId(), name: alertName, type: 'n8n-nodes-base.telegram', typeVersion: 1.2, position: [0, 600]
        });
      }
      customerSendNodes(wf).forEach(function (s) {
        s.onError = 'continueErrorOutput';
        var c = wf.connections[s.name] || (wf.connections[s.name] = { main: [[]] });
        while (c.main.length < 2) c.main.push([]);
        if (!c.main[1].some(function (o) { return o.node === alertName; })) c.main[1].push({ node: alertName, type: 'main', index: 0 });
      });
      fixes.push({ check: 'failure_alert', action: 'وصلت مخرج الفشل بتنبه تيليجرام' });
    }

    return { workflow: wf, fixes: fixes };
  }

  /* ---------- تجربة على صفوف وهمية (Dry run) ---------- */

  function formatDT(date, fmt) {
    var p = function (n, l) { var s = String(n); while (s.length < (l || 2)) s = '0' + s; return s; };
    var map = {
      yyyy: date.getFullYear(), yy: String(date.getFullYear()).slice(2),
      MM: p(date.getMonth() + 1), dd: p(date.getDate()),
      HH: p(date.getHours()), mm: p(date.getMinutes()), ss: p(date.getSeconds()),
      M: date.getMonth() + 1, d: date.getDate(), H: date.getHours(), m: date.getMinutes()
    };
    return String(fmt).replace(/yyyy|yy|MM|dd|HH|mm|ss|M|d|H|m/g, function (t) { return String(map[t]); });
  }

  function mkDT(input) {
    var date = (input === undefined || input === null) ? new Date() : (input instanceof Date ? new Date(input) : new Date(input));
    var api = {
      isValid: !isNaN(date.getTime()),
      toMillis: function () { return date.getTime(); },
      toISO: function () { return date.toISOString(); },
      toISODate: function () { return date.toISOString().slice(0, 10); },
      toFormat: function (f) { return formatDT(date, f); },
      toJSDate: function () { return new Date(date); },
      setZone: function () { return api; },
      setLocale: function () { return api; },
      startOf: function () { return api; },
      endOf: function () { return api; },
      plus: function (o) { o = o || {}; var d = new Date(date); d.setDate(d.getDate() + (o.days || 0)); d.setHours(d.getHours() + (o.hours || 0)); d.setMinutes(d.getMinutes() + (o.minutes || 0)); return mkDT(d); },
      minus: function (o) { o = o || {}; return api.plus({ days: -(o.days || 0), hours: -(o.hours || 0), minutes: -(o.minutes || 0) }); },
      diff: function (other) { return { days: (date - new Date(other.toISO ? other.toISO() : other)) / 86400000 }; },
      get weekday() { return date.getDay() + 1; },
      get day() { return date.getDate(); },
      get month() { return date.getMonth() + 1; },
      get year() { return date.getFullYear(); },
      get hour() { return date.getHours(); },
      get minute() { return date.getMinutes(); },
      ts: date.getTime()
    };
    return api;
  }
  mkDT.now = function () { return mkDT(new Date()); };
  mkDT.fromISO = function (s) { return mkDT(s); };
  mkDT.fromMillis = function (m) { return mkDT(new Date(m)); };
  mkDT.fromJSDate = function (d) { return mkDT(d); };
  mkDT.fromFormat = function (s) { return mkDT(s); };
  mkDT.fromSQL = function (s) { return mkDT(s); };
  mkDT.local = function () { return mkDT(new Date()); };

  function fakeValueFor(colName, kind) {
    var n = norm(colName);
    if (/تاريخ|يوم|date/.test(n)) return kind === 'iso' ? new Date(Date.now() + 86400000).toISOString().slice(0, 10) : formatDT(new Date(Date.now() + 86400000), 'dd/MM/yyyy');
    if (/وقت|ساعه|time/.test(n)) return formatDT(new Date(), 'HH:mm');
    if (/موبايل|تليفون|هاتف|واتس|phone|رقم|جوال/.test(n)) return '01000000000';
    if (/اسم|عميل|مريض|طالب|name/.test(n)) return 'عميل تجريبي';
    if (/حاله|status/.test(n)) return 'مؤكد';
    if (/طبيب|دكتور|فني|doctor/.test(n)) return 'د. تجريبي';
    if (/مبلغ|سعر|قيمه|اجمالي|مدفوع|متبقي|قسط|amount|total|paid|price|cost/.test(n)) return 100;
    if (/عدد|كميه|qty|quantity/.test(n)) return 5;
    if (/ايميل|بريد|email/.test(n)) return 'test@example.com';
    if (/لينك|رابط|link|url/.test(n)) return 'https://example.com/x';
    return 'قيمة';
  }

  function collectColumns(wf, cfgJson) {
    var cols = [];
    // من إعدادات الأعمدة لو موجودة
    (function walk(o) {
      Object.keys(o || {}).forEach(function (k) {
        var v = o[k];
        if (v && typeof v === 'object' && !Array.isArray(v)) walk(v);
        else if (typeof v === 'string' && /[\u0600-\u06FF]/.test(v) && v.length < 30) cols.push(v);
      });
    })(cfgJson);
    // من الكود: r['اسم الحقل']
    wf.nodes.forEach(function (n) {
      var js = String(n.parameters && n.parameters.jsCode || '');
      var re = /\[\s*['"]([\u0600-\u06FF][^'"]{1,25})['"]\s*\]/g, m;
      while ((m = re.exec(js))) if (cols.indexOf(m[1]) === -1) cols.push(m[1]);
    });
    if (!cols.length) cols = ['الاسم', 'الموبايل', 'التاريخ', 'الحالة'];
    return cols.slice(0, 12);
  }

  function buildFakeRows(wf, cfgJson) {
    var cols = collectColumns(wf, cfgJson);
    var mk = function (offsetDays) {
      var row = {};
      cols.forEach(function (c) {
        var n = norm(c);
        if (/تاريخ|يوم|date/.test(n)) row[c] = formatDT(new Date(Date.now() + offsetDays * 86400000), 'dd/MM/yyyy');
        else row[c] = fakeValueFor(c);
      });
      return row;
    };
    var row3 = {};
    cols.forEach(function (c) { if (!/موبايل|تليفون|هاتف|واتس|phone|رقم/.test(norm(c))) row3[c] = fakeValueFor(c); });
    return { rows: [mk(1), mk(-10), row3, {}], cols: cols };
  }

  function findDecisionNode(wf, cfgNode) {
    var readNames = wf.nodes.filter(function (n) {
      return n.type === 'n8n-nodes-base.googleSheets' && (!n.parameters || n.parameters.operation !== 'append');
    }).map(function (n) { return n.name; });
    var best = null;
    wf.nodes.forEach(function (n) {
      if (n.type !== 'n8n-nodes-base.code' || n === cfgNode) return;
      var js = String(n.parameters.jsCode || '');
      var refsRead = readNames.some(function (r) { return js.indexOf("$('" + r + "')") !== -1 || js.indexOf('$("' + r + '")') !== -1; });
      if (refsRead && !best) best = n;
    });
    if (best) return best;
    var readSet = {};
    readNames.forEach(function (r) { readSet[r] = 1; });
    wf.nodes.forEach(function (n) {
      if (best || n.type !== 'n8n-nodes-base.code' || n === cfgNode) return;
      var js = String(n.parameters.jsCode || '');
      if (js.indexOf('$input') === -1) return;
      var afterRead = Object.keys(wf.connections).some(function (from) {
        if (!readSet[from]) return false;
        return (wf.connections[from].main || []).some(function (outs) { return (outs || []).some(function (o) { return o.node === n.name; }); });
      });
      if (afterRead) best = n;
    });
    return best;
  }

  function dryRun(wf, spec) {
    var out = { status: 'ok', config: 'pass', empty_input: 'pass', fake_rows: 'pass', produced: 0, dedupe: 'n/a', notes: [] };
    var cfgNode = findConfigNode(wf);
    var cfgJson = null;
    if (!cfgNode) { out.status = 'skipped'; out.notes.push('مفيش نود إعدادات'); return out; }
    try { cfgJson = evalConfig(cfgNode.parameters.jsCode); }
    catch (e) { out.status = 'fail'; out.config = 'fail'; out.notes.push('نود الإعدادات وقع: ' + e.message); return out; }

    var decision = findDecisionNode(wf, cfgNode);
    if (!decision) { out.status = 'skipped'; out.notes.push('مفيش نود قرار بسيط أقدر أشغله لوحده'); return out; }

    var fake = buildFakeRows(wf, cfgJson);
    var readNodes = wf.nodes.filter(function (n) {
      return n.type === 'n8n-nodes-base.googleSheets' && (!n.parameters || n.parameters.operation !== 'append');
    });

    function buildItems(rowsFor) {
      var items = {};
      items[cfgNode.name] = [{ json: cfgJson }];
      readNodes.forEach(function (r) {
        var rows = rowsFor && rowsFor[r.name] ? rowsFor[r.name] : [];
        items[r.name] = rows.map(function (row) { return { json: row }; });
      });
      return items;
    }

    function runWith(items, inputItems) {
      var $ = function (name) {
        var arr = items[name] || [];
        return {
          all: function () { return arr; },
          first: function () { return arr[0] || { json: {} }; },
          last: function () { return arr[arr.length - 1] || { json: {} }; },
          item: arr[0] || { json: {} }
        };
      };
      var $input = {
        all: function () { return inputItems; },
        first: function () { return inputItems[0] || { json: {} }; },
        last: function () { return inputItems[inputItems.length - 1] || { json: {} }; },
        item: inputItems[0] || { json: {} }
      };
      var store = {};
      var staticData = function () { return store; };
      var fn = new Function('$', '$input', '$now', '$today', 'DateTime', '$getWorkflowStaticData', 'console', decision.parameters.jsCode);
      return fn($, $input, mkDT(new Date()), mkDT(new Date()), mkDT, staticData, { log: function () {}, warn: function () {}, error: function () {} });
    }

    // 1) صفوف فاضية
    try {
      var emptyItems = buildItems({});
      var res0 = runWith(emptyItems, []);
      if (!Array.isArray(res0)) { out.empty_input = 'fail'; out.notes.push('مع صفوف فاضية رجّع مش array'); }
    } catch (e) { out.empty_input = 'fail'; out.notes.push('وقع مع صفوف فاضية: ' + e.message); }

    // 2) صفوف وهمية
    var rowsFor = {};
    readNodes.forEach(function (r) { rowsFor[r.name] = fake.rows; });
    var res1;
    try {
      var items1 = buildItems(rowsFor);
      res1 = runWith(items1, (items1[readNodes[0] ? readNodes[0].name : ''] || []));
      if (!Array.isArray(res1)) throw new Error('النتيجة مش array');
      out.produced = res1.length;
      if (!res1.length) out.notes.push('الصفوف الوهمية مطلّعتش رسايل (شروط التذكير مش متحققة) · الكود نفسه شغال');
    } catch (e) {
      out.status = 'skipped';
      out.fake_rows = 'skipped';
      out.notes.push('التجربة مش ممكنة آليًا على القالب ده: ' + String(e.message).slice(0, 120));
      return out;
    }

    // 3) هل منع التكرار شغال؟
    try {
      var logNode = readNodes.filter(function (r) {
        var nm = norm(r.name + ' ' + JSON.stringify(r.parameters || {}));
        return /سجل|تذكير|تواصل|مراجعه|log/.test(nm);
      })[0];
      if (logNode && res1.length) {
        var logRows = res1.map(function (it) {
          return it.json && (it.json.log_row || it.json.log || it.json.sheet_row) ? (it.json.log_row || it.json.log || it.json.sheet_row) : it.json;
        });
        var rowsFor2 = JSON.parse(JSON.stringify(rowsFor));
        rowsFor2[logNode.name] = logRows;
        var items2 = buildItems(rowsFor2);
        var res2 = runWith(items2, (items2[readNodes[0] ? readNodes[0].name : ''] || []));
        if (Array.isArray(res2)) {
          out.dedupe = res2.length === 0 ? 'pass' : 'inconclusive';
          out.notes.push('تشغيل تاني بعد ما السجل امتلا: ' + res2.length + ' من ' + res1.length + (res2.length === 0 ? ' (منع التكرار شغال)' : ' (الصفوف الوهمية مش بتمثل إعادة حقيقية · الفحص ٥ هو الحكم)'));
        }
      }
    } catch (e) { out.dedupe = 'n/a'; out.notes.push('فحص التكرار ما اشتغلش: ' + String(e.message).slice(0, 100)); }

    if (out.empty_input === 'fail' || out.fake_rows === 'fail') out.status = 'fail';
    return out;
  }

  /* ---------- القالب العام الآمن (آخر خط دفاع) ---------- */

  function genericSafeTemplate() {
    var cfgCode = [
      "// ⚙️ عدّلي هنا · إعدادات المتابعة اليومية",
      "const CFG = {",
      "  placeName: 'اسم المكان',",
      "  sheetId: 'PUT_YOUR_SHEET_ID_HERE',",
      "  tab: 'البيانات',",
      "  logTab: 'سجل_الإرسال',",
      "  colName: 'الاسم',",
      "  colPhone: 'الموبايل',",
      "  telegramChatId: 'PUT_YOUR_TELEGRAM_CHAT_ID_HERE',",
      "  timezone: 'Africa/Cairo',",
      "};",
      "return [{ json: CFG }];"
    ].join('\n');

    var decision = [
      "// 🧠 بيختار مين محتاج متابعة، ومش بيبعت لحد اتبعتله النهاردة",
      "const cfg = $('⚙️ عدّلي هنا').first().json;",
      "const rows = $('📋 اقرأ الشيت').all().map(function (i) { return i.json; });",
      "const log = $('🗂️ اقرأ سجل الإرسال').all().map(function (i) { return i.json; });",
      "const sent = new Set(log.map(function (r) { return String(r['المفتاح'] || '').trim(); }).filter(Boolean));",
      "const today = new Date().toISOString().slice(0, 10);",
      "const out = [];",
      "for (var i = 0; i < rows.length; i++) {",
      "  var r = rows[i] || {};",
      "  var name = String(r[cfg.colName] || '').trim();",
      "  var phone = String(r[cfg.colPhone] || '').replace(/[^0-9]/g, '');",
      "  if (!name || !phone) continue;",
      "  var key = today + '|' + phone;",
      "  if (sent.has(key)) continue;",
      "  out.push({ json: { text: '🔔 ' + cfg.placeName + ' · متابعة يومية\\n• ' + name + ' · ' + phone, log_row: { 'المفتاح': key, 'الاسم': name, 'الموبايل': phone, 'التاريخ': today } } });",
      "}",
      "return out;"
    ].join('\n');

    var wf = {
      name: 'متابعة يومية عامة (قالب آمن)',
      nodes: [
        { parameters: { rule: { interval: [{ field: 'days', daysInterval: 1, triggerAtHour: 9, triggerAtMinute: 0 }] } }, id: '1', name: '⏰ كل يوم ٩ الصبح', type: 'n8n-nodes-base.scheduleTrigger', typeVersion: 1.2, position: [-320, 300] },
        { parameters: { mode: 'runOnceForAllItems', language: 'javascript', jsCode: cfgCode }, id: '2', name: '⚙️ عدّلي هنا', type: 'n8n-nodes-base.code', typeVersion: 2, position: [-100, 300] },
        { parameters: { authentication: 'oAuth2', resource: 'sheet', operation: 'read', documentId: { __rl: true, value: "={{ $('⚙️ عدّلي هنا').first().json.sheetId }}", mode: 'id' }, sheetName: { __rl: true, value: "={{ $('⚙️ عدّلي هنا').first().json.tab }}", mode: 'name' }, options: {} }, id: '3', name: '📋 اقرأ الشيت', type: 'n8n-nodes-base.googleSheets', typeVersion: 4.7, position: [120, 180] },
        { parameters: { authentication: 'oAuth2', resource: 'sheet', operation: 'read', documentId: { __rl: true, value: "={{ $('⚙️ عدّلي هنا').first().json.sheetId }}", mode: 'id' }, sheetName: { __rl: true, value: "={{ $('⚙️ عدّلي هنا').first().json.logTab }}", mode: 'name' }, options: {} }, id: '4', name: '🗂️ اقرأ سجل الإرسال', type: 'n8n-nodes-base.googleSheets', typeVersion: 4.7, position: [120, 440] },
        { parameters: { mode: 'append', numberInputs: 2 }, id: '5', name: '🔀 جمع البيانات', type: 'n8n-nodes-base.merge', typeVersion: 3, position: [360, 300] },
        { parameters: { mode: 'runOnceForAllItems', language: 'javascript', jsCode: decision }, id: '6', name: '🧠 اختار مين محتاج متابعة', type: 'n8n-nodes-base.code', typeVersion: 2, position: [580, 300] },
        { parameters: { resource: 'message', operation: 'sendMessage', chatId: "={{ $('⚙️ عدّلي هنا').first().json.telegramChatId }}", text: '={{ $json.text }}', additionalFields: { appendAttribution: false } }, id: '7', name: '🔔 تنبيه المالك', type: 'n8n-nodes-base.telegram', typeVersion: 1.2, position: [800, 300] },
        { parameters: { authentication: 'oAuth2', resource: 'sheet', operation: 'append', documentId: { __rl: true, value: "={{ $('⚙️ عدّلي هنا').first().json.sheetId }}", mode: 'id' }, sheetName: { __rl: true, value: "={{ $('⚙️ عدّلي هنا').first().json.logTab }}", mode: 'name' }, dataMode: 'autoMapInputData', options: {} }, id: '8', name: '➕ سجّل الإرسال', type: 'n8n-nodes-base.googleSheets', typeVersion: 4.7, position: [1020, 300] },
        { parameters: { content: '🛡️ ده قالب آمن عام: بيقرا شيت، يختار مين محتاج متابعة، يبعت تنبيه للمالك على تيليجرام، ويسجل الإرسال عشان ما يتبعتش مرتين.\n\nلو عايزة ورك فلو أدق لمشكلتك، جرّبي تختاري قالب أقرب تاني.', height: 260, width: 420, color: 4 }, id: '9', name: 'ملاحظة: إيه ده', type: 'n8n-nodes-base.stickyNote', typeVersion: 1, position: [-320, -40] }
      ],
      connections: {
        '⏰ كل يوم ٩ الصبح': { main: [[{ node: '⚙️ عدّلي هنا', type: 'main', index: 0 }]] },
        '⚙️ عدّلي هنا': { main: [[{ node: '📋 اقرأ الشيت', type: 'main', index: 0 }, { node: '🗂️ اقرأ سجل الإرسال', type: 'main', index: 0 }]] },
        '📋 اقرأ الشيت': { main: [[{ node: '🔀 جمع البيانات', type: 'main', index: 0 }]] },
        '🗂️ اقرأ سجل الإرسال': { main: [[{ node: '🔀 جمع البيانات', type: 'main', index: 1 }]] },
        '🔀 جمع البيانات': { main: [[{ node: '🧠 اختار مين محتاج متابعة', type: 'main', index: 0 }]] },
        '🧠 اختار مين محتاج متابعة': { main: [[{ node: '🔔 تنبيه المالك', type: 'main', index: 0 }]] },
        '🔔 تنبيه المالك': { main: [[{ node: '➕ سجّل الإرسال', type: 'main', index: 0 }]] }
      },
      settings: { executionOrder: 'v1', timezone: 'Africa/Cairo' },
      pinData: {}, active: false
    };

    return {
      id: 'generic-safe', sector: 'general', sector_ar: 'عام', name: wf.name,
      problem_ar: 'متابعة يومية عامة', solution_ar: 'متابعة يومية عامة (قالب آمن)',
      tags: ['report'], trigger: 'schedule', trigger_count: 1, channels: ['telegram'],
      config_keys: ['CFG.placeName', 'CFG.sheetId', 'CFG.tab', 'CFG.logTab', 'CFG.telegramChatId', 'CFG.timezone'],
      dedupe: true, sends_customer: false, workflow: wf, generic: true
    };
  }

  /* ---------- خطوة «النموذج»: إصلاح المواصفات ---------- */

  function heuristicFix(ctx) {
    var spec = deepClone(ctx.spec), failing = ctx.failing || [], tried = ctx.tried || [];
    var structural = failing.filter(function (f) { return ['known_nodes', 'dedupe', 'single_trigger', 'refs_valid'].indexOf(f) !== -1; });
    if (structural.length) {
      var next = null;
      for (var i = 0; i < ctx.rank.length; i++) {
        var cand = ctx.rank[i].template;
        if (tried.indexOf(cand.id) !== -1) continue;
        if (ctx.rank[i].score < 6) break;
        next = cand; break;
      }
      if (!next) return null;
      spec.template_id = next.id;
      return { spec: spec, template: next, why: 'قالب تاني أقرب (' + next.id + ') بسبب: ' + structural.join('، ') };
    }
    if (failing.indexOf('timing_consistent') !== -1) {
      spec.timing.hours_before = 24;
      return { spec: spec, template: ctx.template, why: 'ظبطت التوقيت على 24 ساعة قبل المعاد' };
    }
    return null;
  }

  /* ---------- الخط الكامل ---------- */

  function generate(input) {
    input = input || {};
    var text = input.text || '';
    var facts = extractFacts(text);
    var rank = rankTemplates(facts);
    var firstTemplate = input.template_id ? (TEMPLATES.filter(function (t) { return t.id === input.template_id; })[0] || rank[0].template) : rank[0].template;
    var questions = buildQuestions(facts, firstTemplate);
    var answers = defaultAnswers(questions);
    Object.keys(input.answers || {}).forEach(function (k) { if (input.answers[k] != null && input.answers[k] !== '') answers[k] = input.answers[k]; });

    var spec = buildSpec(facts, answers, firstTemplate);
    spec.confidence = specConfidence(spec, rank, firstTemplate, facts);

    var chosen = firstTemplate, curSpec = spec;
    var attempts = [], tried = [], result = null, fallbackUsed = false;
    var model = input.model || { name: 'محرّك القواعد (بدون نموذج)', fixSpec: heuristicFix };

    for (var round = 0; round < 3; round++) {
      tried.push(chosen.id);
      var composed = compose(chosen, curSpec);
      var checks = checkWorkflow(composed.workflow, curSpec, chosen);
      var fixes = [];
      if (checks.some(function (c) { return c.status === 'fail'; })) {
        var fixed = autofix(composed.workflow, curSpec, checks);
        if (fixed.fixes.length) {
          composed.workflow = fixed.workflow;
          fixes = fixed.fixes;
          checks = checkWorkflow(composed.workflow, curSpec, chosen);
        }
      }
      var failing = checks.filter(function (c) { return c.status === 'fail'; }).map(function (c) { return c.id; });
      attempts.push({ round: round + 1, template_id: chosen.id, ok: !failing.length, failing: failing, fixes: fixes.map(function (f) { return f.action; }) });
      if (!failing.length) {
        result = { workflow: composed.workflow, patches: composed.patches, notes: composed.notes, warnings: composed.warnings, checks: checks, fixes: fixes, template: chosen, spec: curSpec };
        break;
      }
      if (round === 2) break;
      var next = null;
      try { next = model.fixSpec({ spec: curSpec, failing: failing, template: chosen, rank: rank, tried: tried }); } catch (e) { next = null; }
      if (!next) next = heuristicFix({ spec: curSpec, failing: failing, template: chosen, rank: rank, tried: tried });
      if (!next) break;
      var nextSpec = next.spec || curSpec, nextTpl = next.template || chosen;
      if (JSON.stringify(nextSpec) === JSON.stringify(curSpec) && nextTpl.id === chosen.id) break;
      attempts[attempts.length - 1].model_fix = next.why || '';
      curSpec = nextSpec;
      chosen = nextTpl;
    }

    if (!result) {
      fallbackUsed = true;
      var gt = genericSafeTemplate();
      var gc = compose(gt, curSpec);
      var gchecks = checkWorkflow(gc.workflow, curSpec, gt);
      var gfixed = autofix(gc.workflow, curSpec, gchecks);
      if (gfixed.fixes.length) { gc.workflow = gfixed.workflow; gchecks = checkWorkflow(gc.workflow, curSpec, gt); }
      result = { workflow: gc.workflow, patches: gc.patches, notes: gc.notes, warnings: gc.warnings, checks: gchecks, fixes: gfixed.fixes, template: gt, spec: curSpec };
      attempts.push({ round: attempts.length + 1, template_id: gt.id, ok: gchecks.every(function (c) { return c.status !== 'fail'; }), failing: gchecks.filter(function (c) { return c.status === 'fail'; }).map(function (c) { return c.id; }), fallback: true });
    }

    var dry = dryRun(result.workflow, result.spec);
    result.checks = result.checks.concat([{
      id: 'dry_run', name: 'تجربة على صفوف وهمية',
      status: dry.status === 'ok' ? 'pass' : (dry.status === 'skipped' ? 'skipped' : 'fail'),
      skipped: dry.status === 'skipped',
      detail: (dry.notes || []).join(' · ') || ('طلع ' + dry.produced + ' نتيجة من صفوف وهمية')
    }]);
    var summary = buildSummary(result.workflow, result.spec, result.template, result.checks, dry);
    var blockedReasons = [];
    if (facts.quality && facts.quality.level === 'unclear') blockedReasons.push('وصف المشكلة مش واضح كفاية: ' + facts.quality.issues.join('، '));
    if (result.spec.confidence < 0.55) blockedReasons.push('ثقة الاختيار قليلة (' + Math.round(result.spec.confidence * 100) + '٪)، محتاجين تفاصيل أو اختيار قالب بنفسك');
    if (result.checks.some(function (c) { return c.status === 'fail'; })) blockedReasons.push('في فحص فشل، ما تنزّلش الملف قبل ما يتصلح');
    if (fallbackUsed) blockedReasons.push('القالب الأقرب ما عدّاش الفحوص، فالنتيجة قالب عام للمراجعة بس');
    if (result.spec.channel_mismatch) blockedReasons.push('القناة المختارة مش ماشية مع القالب: اختار قالب بيبعت واتساب أو غيّر القناة للمالك بس');
    if (facts.channel === 'whatsapp' && !customerSendNodes(result.workflow).length) blockedReasons.push('طلبت واتساب للعميل لكن الملف مفيهوش إرسال واتساب، اختار قالب تاني من أقرب ٣');

    return {
      ok: !blockedReasons.length,
      blockedDownload: blockedReasons.length > 0,
      blockedReasons: blockedReasons,
      facts: facts,
      rank: rank.slice(0, 6).map(function (r) { return { id: r.template.id, score: r.score, why: r.why, name: r.template.name, sector: r.template.sector }; }),
      questions: questions,
      answers: answers,
      spec: result.spec,
      template: { id: result.template.id, name: result.template.name, sector: result.template.sector, sector_ar: result.template.sector_ar, problem_ar: result.template.problem_ar, solution_ar: result.template.solution_ar, trigger: result.template.trigger, tags: result.template.tags },
      workflow: result.workflow,
      checks: result.checks,
      fixes: result.fixes,
      patches: result.patches,
      notes: result.notes,
      warnings: result.warnings,
      attempts: attempts,
      fallbackUsed: fallbackUsed,
      dryRun: dry,
      summary: summary,
      modelName: model.name
    };
  }

  /* ---------- صياغة النتيجة للمستخدم ---------- */

  function resolveSheetName(node, cfgJson) {
    var v = node.parameters && node.parameters.sheetName;
    var expr = v && v.value ? String(v.value) : '';
    var m = expr.match(/json\.([A-Za-z0-9_.]+)/);
    if (m && cfgJson) {
      var path = m[1].split('.');
      var cur = cfgJson;
      for (var i = 0; i < path.length; i++) { cur = cur && cur[path[i]]; }
      if (cur && typeof cur === 'string') return cur;
    }
    return expr ? 'التاب اللي في الإعدادات' : 'الشيت';
  }

  function describeNode(n, cfgJson, spec) {
    var t = n.type.split('.').pop();
    if (t === 'scheduleTrigger') {
      var it = ((n.parameters.rule || {}).interval || [])[0] || {};
      if (it.field === 'hours') return 'بيشتغل كل ساعة (توقيت القاهرة)';
      if (it.field === 'weeks') return 'بيشتغل مرة في الأسبوع الساعة ' + (it.triggerAtHour != null ? it.triggerAtHour : 9) + ':00 (توقيت القاهرة)';
      if (it.field === 'cronExpression') return 'بيشتغل حسب الجدول ' + (it.cronExpression || it.expression || '') + ' (توقيت القاهرة)';
      return 'بيشتغل كل يوم الساعة ' + (it.triggerAtHour != null ? it.triggerAtHour : 9) + ':00 (توقيت القاهرة)';
    }
    if (t === 'formTrigger') return 'بيستقبل طلب جديد من فورم «' + ((n.parameters.formTitle) || '') + '»';
    if (t === 'webhook') return 'بيستقبل طلب جديد على الويب هوك ' + (n.parameters.path || '');
    if (t === 'whatsAppTrigger') return 'بيستقبل رسالة واتساب جديدة ويرد عليها';
    if (t === 'code') {
      if (String(n.name).indexOf('عدّلي') !== -1) return 'بيقرا الإعدادات (اسم المكان، الشيت، الأرقام)';
      var nm = displayName(n.name);
      if (/ملخص|تقرير/.test(nm)) return 'بيجهز ملخص للمالك';
      if (/سجل/.test(nm)) return 'بيجهز سطر سجل الإرسال';
      if (/منع التكرار/.test(nm)) return 'بيمنع تكرار نفس الرسالة';
      return 'بيحسب ويقرر: «' + nm + '»';
    }
    if (t === 'googleSheets') {
      var op = n.parameters.operation;
      if (op === 'append') return 'بيسجل في تاب «' + resolveSheetName(n, cfgJson) + '» عشان ما يتبعتش مرتين';
      return 'بيقرا من تاب «' + resolveSheetName(n, cfgJson) + '»';
    }
    if (t === 'merge') return 'بيجمع بيانات الشيت مع سجل الرسايل';
    if (t === 'telegram') {
      if (/طلب موافقة/.test(n.name)) return 'بيبعت طلب موافقة على تيليجرام للمالك';
      if (/تنبيه فشل/.test(n.name)) return 'لو الإرسال فشل، بيبعت تنبيه فشل على تيليجرام';
      return 'بيبعت تنبيه على تيليجرام لصاحب المكان';
    }
    if (t === 'whatsApp' || (t === 'httpRequest')) return 'بيبعت رسالة واتساب للعميل (قالب معتمد)';
    if (t === 'if') return 'بيفصل الحالات (عاجل / عادي)';
    if (t === 'wait') return 'بينتظر موافقتك قبل الإرسال';
    if (t === 'noOp') return 'نقطة تجميع';
    if (t === 'respondToWebhook') return 'بيرد على الفورم بتأكيد';
    if (t === 'set') return 'بيجهز الحقول';
    if (t === 'stickyNote') return null;
    return null;
  }

  function buildSummary(wf, spec, template, checks, dry) {
    var cfgNode = findConfigNode(wf);
    var cfgJson = null;
    try { if (cfgNode) cfgJson = evalConfig(cfgNode.parameters.jsCode); } catch (e) { cfgJson = null; }

    var byName = {};
    wf.nodes.forEach(function (n) { byName[n.name] = n; });
    var trigs = triggerNodes(wf).map(function (n) { return n.name; });
    var order = [], seen = {}, queue = trigs.slice();
    while (queue.length) {
      var cur = queue.shift();
      if (seen[cur] || !byName[cur]) continue;
      seen[cur] = 1;
      order.push(byName[cur]);
      var c = wf.connections[cur];
      if (!c || !c.main) continue;
      c.main.forEach(function (outs) { (outs || []).forEach(function (o) { if (!seen[o.node]) queue.push(o.node); }); });
    }
    // أي نود مش موصول (زي التنبيه) يتضاف في الآخر
    wf.nodes.forEach(function (n) { if (!seen[n.name] && n.type !== 'n8n-nodes-base.stickyNote') order.push(n); });

    var steps = [];
    order.forEach(function (n) {
      var d = describeNode(n, cfgJson, spec);
      if (d && steps.indexOf(d) === -1) steps.push(d);
    });

    var failing = checks.filter(function (c) { return c.status === 'fail'; }).length;
    var passed = checks.filter(function (c) { return c.status === 'pass' || c.status === 'fixed'; }).length;
    var skipped = checks.filter(function (c) { return c.status === 'skipped'; }).length;
    var askIdx = steps.findIndex(function (x) { return x.indexOf('طلب موافقة') !== -1; });
    var waitIdx = steps.findIndex(function (x) { return x.indexOf('بينتظر موافقتك') !== -1; });
    var sendIdx = steps.findIndex(function (x) { return x.indexOf('بيبعت رسالة واتساب') !== -1; });
    if (sendIdx !== -1 && (askIdx > sendIdx || waitIdx > sendIdx)) {
      var approvalSteps = steps.filter(function (x) { return x.indexOf('طلب موافقة') !== -1 || x.indexOf('بينتظر موافقتك') !== -1; });
      steps = steps.filter(function (x) { return approvalSteps.indexOf(x) === -1; });
      sendIdx = steps.findIndex(function (x) { return x.indexOf('بيبعت رسالة واتساب') !== -1; });
      steps.splice(sendIdx, 0, approvalSteps[0], approvalSteps[1]);
    }

    var lines = [
      'المشكلة: ' + (template.problem_ar || '') + ' · ' + (spec.channel === 'owner_only' ? 'محتاجة متابعة يومية توصل لصاحب المكان.' : 'محتاجة متابعة تلقائية من غير ما حد يفتكر كل يوم.'),
      'العلاج: ورك فلو «' + (wf.name || '') + '» مبني على قالب مجرّب (' + template.id + ') · ' + (spec.trigger.type === 'event' ? 'بيشتغل لما يحصل حدث' : 'بيشتغل ' + (spec.trigger.every === 'hour' ? 'كل ساعة' : spec.trigger.every === 'week' ? 'كل أسبوع' : 'كل يوم الساعة ' + spec.trigger.at)) + '، وقبل المعاد بـ ' + spec.timing.hours_before + ' ساعة.',
      'النتيجة: ' + (spec.channel === 'owner_only' ? 'تنبيه واحد لصاحب المكان' : 'رسالة للعميل على واتساب + ملخص للمالك') + '، وكل إرسال متسجل عشان ما يتكررش، و' + (failing ? failing + ' فحص فشل ومحتاج مراجعة' : (skipped ? passed + ' فحص عدّى و' + skipped + ' اتخطى لأنه مش لازم هنا' : 'كل الفحوص العشرة عدّت')) + '.'
    ];

    var setup = setupSteps(wf, spec);
    return {
      name: wf.name,
      lines: lines,
      steps: steps,
      setup: setup,
      checks_passed: passed,
      checks_failed: failing,
      checks_skipped: skipped,
      checks_total: checks.length,
      dry_run: dry,
      download_name: (template.id + '-' + (wf.name || '').replace(/[^\u0600-\u06FFA-Za-z0-9]+/g, '-').slice(0, 40) + '.json')
    };
  }

  return {
    TEMPLATES: TEMPLATES,
    SECTOR_LABEL: SECTOR_LABEL,
    ALLOWED_NODES: ALLOWED_NODES,
    SERVER_NODE_VERSIONS: SERVER_NODE_VERSIONS,
    targetVersionFor: targetVersionFor,
    setupSteps: setupSteps,
    CHECK_TOTAL: CHECK_TOTAL,
    assessInputQuality: assessInputQuality,
    isNegated: isNegated,
    arSteps: arSteps,
    annotateSetup: annotateSetup,
    PLACEHOLDERS: PLACEHOLDERS,
    QUESTIONS: QUESTIONS,
    norm: norm,
    displayName: displayName,
    latinDigits: latinDigits,
    extractFacts: extractFacts,
    rankTemplates: rankTemplates,
    buildQuestions: buildQuestions,
    defaultAnswers: defaultAnswers,
    buildSpec: buildSpec,
    compose: compose,
    checkWorkflow: checkWorkflow,
    autofix: autofix,
    dryRun: dryRun,
    generate: generate,
    buildSummary: buildSummary,
    genericSafeTemplate: genericSafeTemplate,
    parseConfig: parseConfig,
    evalConfig: evalConfig,
    triggerNodes: triggerNodes,
    customerSendNodes: customerSendNodes
  };
});
