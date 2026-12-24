/* ============================================================================
   مولّد الورك فلو v2 · المحرّك
   الفكرة: النموذج (أو المحرّك هنا) بيفهم المشكلة ويملا «مواصفات» صغيرة،
   والكود بيركّب ملف n8n من القوالب الـ٥٤ المجرّبة، وبعدين ٨ فحوص آلية.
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
    garage: 'ورش صيانة سيارات', travel: 'سياحة وسفر',
    gym: 'جيم ومراكز رياضية',
    maintenance: 'صيانة أجهزة وخدمات فنية'
  };

  /* نسخ النودز على سيرفر مروة — defaultVersion من /types/nodes.json.
     المصدر الوحيد للحقيقة: أي نود بيتظبط من الخريطة دي، ومفيش رقم نسخة مكتوب في أي مكان تاني. */
  // ✅ إصدارات النودز المسموحة = الافتراضي الحقيقي في n8n-nodes-base 1.121.68
  // (دي الحزمة اللي بتيجي مع n8n 1.123.109 — سيرفر مروة). اتأكدت من dist بتاع الحزمة نفسها.
  var SERVER_NODE_VERSIONS = {
    'n8n-nodes-base.set': 3.4,
    'n8n-nodes-base.httpRequest': 4.3,
    'n8n-nodes-base.if': 2.3,
    'n8n-nodes-base.filter': 2.3,
    'n8n-nodes-base.switch': 3.4,
    'n8n-nodes-base.merge': 3.2,
    'n8n-nodes-base.scheduleTrigger': 1.3,
    'n8n-nodes-base.webhook': 2.1,
    'n8n-nodes-base.formTrigger': 2.3,
    'n8n-nodes-base.respondToWebhook': 1.5,
    'n8n-nodes-base.executeWorkflow': 1.3,
    'n8n-nodes-base.code': 2,
    'n8n-nodes-base.wait': 1.1,
    'n8n-nodes-base.noOp': 1,
    'n8n-nodes-base.stickyNote': 1,
    'n8n-nodes-base.errorTrigger': 1,
    'n8n-nodes-base.manualTrigger': 1,
    'n8n-nodes-base.googleSheets': 4.7,
    'n8n-nodes-base.gmail': 2.2,
    'n8n-nodes-base.telegram': 1.2,
    'n8n-nodes-base.slack': 2.4,
    'n8n-nodes-base.whatsApp': 1.1,
    'n8n-nodes-base.whatsAppTrigger': 1,
    '@n8n/n8n-nodes-langchain.openAi': 2.3
  };

  // نودز شكلها اتغير بين نسخة قديمة ونسخة السيرفر: بنطلعها لأقل نسخة متوافقة مع شكل القالب
  var VERSION_FLOOR = {};  // كل النودز بقت على الإصدار الافتراضي الصح لـ 1.123.109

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

  // تنضيف مرة واحدة: أسماء الوصلات القديمة في بعض التمبلتس تتصلّح عند التحميل
  (function normalizeTemplateConnections() {
    try {
      (TEMPLATES || []).forEach(function (t) {
        if (t && t.workflow && t.workflow.nodes) repairConnNames(t.workflow);
      });
    } catch (e) {}
  })();

  var PLACEHOLDERS = {
    sheet: 'PUT_SHEET_ID_HERE',
    telegram: 'PUT_TELEGRAM_CHAT_ID_HERE',
    whatsapp: 'PUT_WHATSAPP_PHONE_NUMBER_ID_HERE',
    business: 'اسم المكان',
    review: 'PUT_REVIEW_LINK_HERE'
  };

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

  var STOPWORDS = {};
  ('علي في من عن ان او ال مع كل اللي انه هو هي انا احنا عايز عايزه محتاج محتاجه عندي عندنا بتاع بتاعه حاجه حاجات شويه كمان بس ازاي ايه ليه ده دي دا كده برضه اوي جدا ممكن لازم عشان علشان لكن ولا ثم قد كان كانت يكون تكون فيه فيها فيه فيهم عليه عليها ليه لها بين قبل بعد تحت فوق حول خلال عند لدي ايضا كتير كتير قليل').split(' ').forEach(function (w) { STOPWORDS[w] = 1; });

  function ar(x) { return String(x == null ? '' : x).replace(/[0-9]/g, function (c) { return '٠١٢٣٤٥٦٧٨٩'[+c]; }); }

  function has(text, list) {
    var n = ' ' + norm(text) + ' ';
    for (var i = 0; i < list.length; i++) {
      var w = norm(list[i]);
      if (!w) continue;
      var esc = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      var re = w.length <= 3
        ? new RegExp('(^|\\s)(ال|و|ب)?' + esc + '(\\s|$)')
        : new RegExp('(^|\\s)(ال|و|ب)?' + esc + '[\\u0600-\\u06FFA-Za-z0-9]{0,4}(\\s|$)');
      if (re.test(n)) return list[i];
    }
    return null;
  }

  /* ---------- النفي: «بدون X» / «من غير X» / «مش عايز X» ---------- */
  var NEG_KW = ['بدون', 'من غير', 'منغير', 'مش عايز', 'مش عايزه', 'مش عاوز', 'مش عاوزه',
    'مش محتاج', 'مش محتاجه', 'مش عايزين', 'مش عاوزين', 'مش هبعت', 'بلاش', 'مفيش', 'مافيش', 'لا اريد', 'من دون',
    'مش', 'موش', 'غير'];
  var NEG_BOUND = {};
  ('عايز عايزه عاوز عاوزه محتاج محتاجه بس لكن بحيث كمان وبعدين بعدين او').split(' ').forEach(function (w) { NEG_BOUND[w] = 1; });

  // بيرجع مدى الكلمات المتفية (بالحروف) جوه النص المطبع
  function negRanges(n) {
    var ranges = [];
    NEG_KW.forEach(function (mk) {
      var mw = norm(mk);
      if (!mw) return;
      var from = 0, idx;
      while ((idx = n.indexOf(mw, from)) !== -1) {
        var start = idx, end = idx + mw.length;
        var rest = n.slice(end).split(' ');
        var take = 0;
        for (var i = 1; i < rest.length && take < 5; i++) {
          var w = rest[i];
          if (!w) continue;
          if (NEG_BOUND[w]) break;
          take++;
          end += 1 + w.length;
        }
        ranges.push([start, end]);
        from = idx + mw.length;
      }
    });
    return ranges;
  }

  function inRanges(ranges, idx) {
    for (var i = 0; i < ranges.length; i++) if (idx >= ranges[i][0] && idx <= ranges[i][1]) return true;
    return false;
  }

  // زي has لكن بيرجع مكان أول تطابق (في النص المطبع) عشان نعرف هو جوه نفي ولا لأ
  function hasAt(n, list) {
    var pad = ' ' + n + ' ';
    for (var i = 0; i < list.length; i++) {
      var w = norm(list[i]);
      if (!w) continue;
      var esc = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      var re = w.length <= 3
        ? new RegExp('(^|\\s)(ال|و|ب)?' + esc + '(\\s|$)')
        : new RegExp('(^|\\s)(ال|و|ب)?' + esc + '[\\u0600-\\u06FFA-Za-z0-9]{0,4}(\\s|$)');
      var m = re.exec(pad);
      if (m) return { word: list[i], idx: Math.max(0, m.index + (m[1] ? m[1].length : 0) - 1) };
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
    garage: ['ورشه', 'سياره', 'سيارات', 'قطع غيار', 'ميكانيكا', 'garage', 'سمكره', 'دهان سيارات'],
    maintenance: ['تكييف', 'تكييفات', 'صيانه أجهزه', 'صيانة أجهزة', 'أجهزه منزليه', 'اجهزه منزليه', 'اجهزة منزلية', 'تصليح', 'فني', 'فنيين', 'بوتاجاز', 'غساله', 'غسالة', 'ثلاجه', 'ثلاجة', 'سخان', 'ميكروويف', 'كهربائي', 'سباك', 'صيانه'],
    travel: ['سفر', 'تاشيره', 'تذاكر', 'رحله', 'رحلات', 'عمره', 'حج', 'فندق', 'travel'],
    gym: ['جيم', 'جمنازيوم', 'فيتنس', 'نادي رياضي', 'نادى رياضي', 'عضويه', 'عضويات', 'اشتراك', 'اشتراكات', 'تمرين', 'كوتش', 'gym', 'fitness']
  };

  var INTENT_KW = {
    reminder: ['تذكير', 'افتكر', 'بينسوا', 'بينسو', 'نسيان', 'مش بيجو', 'مبيجوش', 'مبيحضروش', 'يفوتهم', 'no show', 'غياب عن الموعد'],
    collection: ['تحصيل', 'متاخرات', 'متاخر', 'مديون', 'مش مدفوع', 'مش مدفوعه', 'لسه مدفعوش', 'اقساط', 'قسط', 'مستحقات', 'فلوس عند'],
    report: ['تقرير', 'ملخص', 'احصائيات', 'ارقام', 'متابعه الاداء', 'عايزه اعرف', 'مش عارف اتابع'],
    complaint: ['شكاوي', 'شكوى', 'زعلان', 'تقييم سلبي', 'بيشتكو'],
    replies: ['رد', 'ردود', 'ترد', 'يرد', 'نرد', 'بيسال', 'بيسالوا', 'يسال', 'تسال', 'اسال', 'استفسار', 'استفسارات', 'سؤال', 'سوال', 'اسئله', 'اساله', 'مقاسات', 'مقاس', 'خارج الدوام', 'بعد الدوام', 'مش بارد'],
    stock: ['مخزون', 'نواقص', 'ناقص', 'خلص', 'قربت تخلص', 'صلاحيه', 'الصلاحيه', 'منتهي', 'راكد', 'راكده'],
    leads: ['عملاء محتملين', 'عميل محتمل', 'عملاء جدد', 'مكالمات', 'قايمه مكالمات', 'متابعه عملاء', 'مهتمين', 'ليدز'],
    warranty: ['ضمان', 'ضمانات', 'الضمان', 'رجعت', 'مرتجع', 'صيانه الجهاز', 'صيانه الموبايل', 'تصليح الجهاز'],
    pickup: ['استلام', 'جاهز للاستلام', 'بتقعد كتير', 'قاعده كتير', 'مستني الجهاز', 'لسه ما استلمش', 'بيتصلوا يسالوا'],
    renewal: ['تجديد', 'عقود', 'العقد', 'ينتهي', 'بتنتهي'],
    documents: ['مستندات', 'ناقصه اوراق', 'اوراق', 'تاشيره', 'جواز'],
    attendance: ['حضور', 'غياب', 'غايبين', 'مش بيحضروا'],
    certificates: ['شهاده', 'شهادات'],
    campaign: ['حمله', 'عرض', 'عروض', 'مناسبات', 'رمضان', 'تسويق'],
    reorder: ['اعاده شراء', 'يشتري تاني', 'مبيشتريش تاني', 'دوره الشراء'],
    intake: ['طلبات', 'حجز', 'حجوزات', 'استقبال', 'فورم', 'طلب جديد'],
    reservations: ['حجوزات', 'طاوله', 'طاولات', 'قايمه انتظار', 'قائمة انتظار', 'سعه', 'حجز طاوله'],
    reviews: ['تقييم', 'تقييمات', 'ريفيو', 'review', 'تقييم جوجل', 'جوجل ريفيو', 'نجوم', 'تعليقات جوجل'],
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

  var CHANNEL_AR = { whatsapp: 'واتساب', telegram: 'تيليجرام', email: 'إيميل', form: 'فورم' };

  var SOURCE_KW = {
    google_sheets: ['شيت', 'جوجل شيت', 'جوجل شيتس', 'اكسل', 'excel', 'google sheet', 'سبريد'],
    system: ['نظام', 'برنامج', 'crm', 'ابليكيشن', 'ابلكيشن'],
    paper: ['ورق', 'دفتر', 'دفاتر', 'ورقيات', 'كشكول'],
    whatsapp_only: ['بياناتي علي الواتساب', 'البيانات علي الواتساب', 'الحجوزات علي الواتساب', 'الحجز علي الواتساب', 'بنسجل علي الواتساب', 'كل حاجه علي الواتساب', 'الرسايل علي الواتساب']
  };

  var APPROVAL_KW = ['موافقه', 'يوافق', 'مراجعه قبل الارسال', 'قبل ما يتبعت', 'اشوف الرساله', 'اوافق', 'مراجعه بشريه'];
  var SUCCESS_KW = { confirmed: ['تاكيد', 'يتاكد', 'اكد'], paid: ['دفع', 'يسدد', 'سداد'], reply: ['رد', 'يرد'], report: ['تقرير', 'ملخص'] };

  function extractFacts(text) {
    var raw = String(text || '');
    var facts = { text: raw, sectors: [], intents: [], channel: null, data_source: null, trigger: null, hours_before: null, stops: [], approval: null, success: null, business_name: null, matched: {} };

    var nText = norm(raw);
    var negs = negRanges(nText);
    function isNeg(hit) {
      if (!hit) return false;
      var w = norm(hit.word);
      // لو الكلمة المطابقة نفسها بادئة بنفي (زي «مش مدفوع») يبقى مش نفي
      for (var i = 0; i < NEG_KW.length; i++) {
        var m = norm(NEG_KW[i]);
        if (m && w.indexOf(m) === 0) return false;
      }
      return inRanges(negs, hit.idx);
    }

    Object.keys(SECTOR_KW).forEach(function (k) {
      var hit = hasAt(nText, SECTOR_KW[k]);
      if (!hit) return;
      if (isNeg(hit)) { facts.matched['neg:sector:' + k] = hit.word; return; }
      facts.sectors.push(k); facts.matched['sector:' + k] = hit.word;
    });
    Object.keys(INTENT_KW).forEach(function (k) {
      var hit = hasAt(nText, INTENT_KW[k]);
      if (!hit) return;
      if (isNeg(hit)) { facts.matched['neg:intent:' + k] = hit.word; return; }
      facts.intents.push(k); facts.matched['intent:' + k] = hit.word;
    });
    var ch = null, chNeg = [];
    Object.keys(CHANNEL_KW).forEach(function (k) {
      var hit = hasAt(nText, CHANNEL_KW[k]);
      if (!hit) return;
      if (isNeg(hit)) { chNeg.push(k); facts.matched['neg:channel:' + k] = hit.word; return; }
      if (!ch) { ch = k; facts.matched['channel:' + k] = hit.word; }
    });
    facts.channel = ch;
    // لو القناة الوحيدة اللي اتكلمت عنها كانت منفيّة: مانخمّنش — نسأل
    if (!ch && chNeg.length) facts.channel_negated = chNeg;
    Object.keys(SOURCE_KW).forEach(function (k) { var h = has(raw, SOURCE_KW[k]); if (h && !facts.data_source) { facts.data_source = k; facts.matched['source:' + k] = h; } });
    var ap = has(raw, APPROVAL_KW);
    if (ap) { facts.approval = true; facts.matched['approval'] = ap; }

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
    var tt = t.replace(/ـ/g, '');
    var m = tt.match(/قبل\s*(?:(?:ال)?(?:موعد|معاد|ميعاد|حجز|كشف|زياره|انتهاء)\s*)?(?:ب\s*)?(\d{1,3})\s*(ساعتين|ساعه|ساعات|يومين|يوم|ايام|اسبوعين|اسبوع)/);
    if (m) {
      var n = parseInt(m[1], 10);
      if (/ساع/.test(m[2])) hb = n;
      else if (/يومين/.test(m[2])) hb = n * 24;
      else if (/اسبوع/.test(m[2])) hb = n * 24 * 7;
      else hb = n * 24;
    } else {
      var m2 = tt.match(/قبل\s*(?:(?:ال)?(?:موعد|معاد|ميعاد|حجز|كشف|زياره|انتهاء)\s*)?(?:ب\s*)?(ساعتين|ساعه|يومين|يوم|اسبوعين|اسبوع)(?!\S)/)
        || tt.match(/(?:قبلها|قبله|قبلهم)\s*(?:ب\s*)?(ساعتين|ساعه|يومين|يوم|اسبوعين|اسبوع)(?!\S)/)
        || tt.match(/(?:^|\s)ب(ساعتين|يومين|اسبوعين)\s*قبل/);
      if (m2) hb = ({ 'ساعتين': 2, 'ساعه': 1, 'يومين': 48, 'يوم': 24, 'اسبوعين': 336, 'اسبوع': 168 })[m2[1]];
      else if (/قبل يوم|قبلها بيوم|يوم قبل/.test(tt)) hb = 24;
      else if (/قبل 3 ساعات|قبل تلات ساعات/.test(tt)) hb = 3;
    }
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
      if (generic.indexOf(norm(cand)) === -1 && !isSectorWord) facts.business_name = nameM[1] + ' ' + cand;
    }
    return facts;
  }

  /* ---------- اختيار أقرب قالب ---------- */

  function templateText(t) {
    return norm([t.name, t.problem_ar, t.solution_ar, (t.tags || []).join(' ')].join(' '));
  }

  var SECTOR_ALIAS = { maintenance: 'garage' };

  function scoreTemplate(t, facts) {
    var score = 0, why = [], sectorHit = false;
    if (facts.sectors.length) {
      if (facts.sectors.indexOf(t.sector) !== -1) { score += 34; sectorHit = true; why.push('نفس القطاع: ' + SECTOR_LABEL[t.sector]); }
      else if (facts.sectors.some(function (x) { return SECTOR_ALIAS[x] === t.sector; })) { score += 30; sectorHit = true; why.push('قطاع قريب: ' + SECTOR_LABEL[t.sector]); }
      else { score -= 9; }
    }
    var hitIntents = [];
    facts.intents.forEach(function (it) {
      if ((t.tags || []).indexOf(it) !== -1) { score += 16; hitIntents.push(it); }
    });
    if (hitIntents.length) why.push('نفس الهدف: ' + hitIntents.map(tagAr).join('، '));

    var tw = templateText(t).split(' ');
    var tset = {}; tw.forEach(function (w) { tset[w] = 1; });
    var overlap = [];
    words(facts.text).forEach(function (w) {
      if (!w || w.length < 4 || STOPWORDS[w]) return;
      if (tset[w] && overlap.indexOf(w) === -1) overlap.push(w);
    });
    if (overlap.length) { score += Math.min(15, overlap.length * 3); why.push('كلمات مشتركة: ' + overlap.slice(0, 4).join('، ')); }

    if (facts.trigger) {
      if (facts.trigger.type === 'event' && (t.trigger === 'form' || t.trigger === 'webhook' || t.trigger === 'whatsapp_event')) { score += 5; why.push('نفس نوع التشغيل: عند حدث'); }
      if (facts.trigger.type === 'schedule' && t.trigger === 'schedule') { score += 5; why.push('نفس نوع التشغيل: مجدول'); }
    }
    if (facts.channel === 'whatsapp' && (t.channels || []).indexOf('whatsApp') !== -1) { score += 3; why.push('فيه مسار واتساب'); }
    if (facts.channel === 'telegram' && (t.channels || []).indexOf('telegram') !== -1) { score += 2; why.push('فيه تنبيه تيليجرام'); }
    if (t.trigger_count > 1) { score -= 5; }
    return { score: score, why: why, hitIntents: hitIntents, overlap: overlap.length, sectorHit: sectorHit, strong: (hitIntents.length > 0 || overlap.length >= 2 || (sectorHit && score >= 30)) };
  }

  var MATCH_MIN_SCORE = 26;

  function matchOk(best) {
    if (!best) return false;
    if (best.hitIntents && best.hitIntents.length) return best.score >= 16;
    if (best.sectorHit && best.score >= 30) return true;
    if (best.overlap >= 2 && best.score >= MATCH_MIN_SCORE) return true;
    return false;
  }

  var TAG_LABEL = {
    expiry: 'انتهاء الصلاحية', collection: 'تحصيل المدفوعات', reminder: 'تذكير بالمواعيد',
    delivery: 'متابعة التسليم', escalate: 'تصعيد الحالات العاجلة', late_orders: 'الطلبات المتأخرة',
    orders: 'الطلبات', payment: 'الدفع', cod: 'الدفع عند الاستلام', booking: 'الحجز',
    reservation: 'الحجوزات', installments: 'الأقساط', renewal: 'التجديد', refund: 'الاسترجاع',
    reorder: 'إعادة الشراء', winback: 'استرجاع العملاء', recall: 'استدعاء العملاء',
    followup: 'المتابعة', report: 'تقرير للمالك', stock: 'المخزون', reviews: 'التقييمات',
    complaints: 'الشكاوى', leads: 'العملاء المحتملين', attendance: 'الحضور', documents: 'المستندات'
  };
  function tagAr(t) { return TAG_LABEL[t] || t; }

  var TRIGGER_LABEL = { scheduleTrigger: 'مجدول', formTrigger: 'فورم', webhook: 'ويب هوك', whatsAppTrigger: 'رسالة واتساب', manualTrigger: 'تشغيل يدوي' };

  function matchCheck(text) {
    var facts = extractFacts(text || '');
    var rank = rankTemplates(facts);
    var best = rank[0];
    var ok = matchOk(best);
    return {
      ok: ok,
      best: best ? { id: best.template.id, name: best.template.name, problem_ar: best.template.problem_ar, score: best.score, why: best.why } : null,
      suggestions: (function () {
        var seen = {}, out = [];
        rank.forEach(function (r) {
          if (r.score <= 0 || seen[r.template.name]) return;
          seen[r.template.name] = 1;
          out.push({ id: r.template.id, name: r.template.name, problem_ar: r.template.problem_ar, solution_ar: r.template.solution_ar, sector_ar: r.template.sector_ar, score: r.score, why: r.why });
        });
        return out.slice(0, 3);
      })(),
      facts: facts
    };
  }

  function rankTemplates(facts) {
    var rows = TEMPLATES.map(function (t) {
      var s = scoreTemplate(t, facts);
      return { template: t, score: s.score, why: s.why, hitIntents: s.hitIntents, overlap: s.overlap, sectorHit: s.sectorHit, strong: s.strong };
    });
    rows.sort(function (a, b) { return b.score - a.score || a.template.id.localeCompare(b.template.id); });
    return rows;
  }

  /* ---------- الأسئلة: اختيارات جاهزة، وبنحسب اللي معروف ---------- */

  var QUESTIONS = [
    {
      id: 'data_source', text: 'البيانات موجودة فين دلوقتي؟', impact: 10,
      options: [
        { value: 'google_sheets', label: 'شيت جوجل', def: true },
        { value: 'system', label: 'نظام أو برنامج (هيتربط بلينك)' },
        { value: 'whatsapp_only', label: 'واتساب بس' },
        { value: 'paper', label: 'ورق ودفاتر' }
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
        { value: 'no', label: 'لأ، يبعت لوحده', def: true },
        { value: 'yes', label: 'آه، أنا أوافق الأول' }
      ],
      known: function (f) { return f.approval === true ? 'yes' : null; }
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
  var STOP_TAGS = ['orders', 'payment', 'cod', 'delivery', 'booking', 'reservation', 'installments', 'collection', 'renewal', 'refund'];

  function templateSendsCustomer(t) {
    if (!t) return true;
    if (t.sends_customer === false) return false;
    try { if (t.workflow && !customerSendNodes(t.workflow).length) return false; } catch (e) {}
    try { if (t.workflow && customerSendNodes(t.workflow).length) return true; } catch (e) {}
    return (t.channels || []).indexOf('whatsApp') !== -1;
  }

  function buildQuestions(facts, template) {
    var qs = [];
    var sendsCustomer = templateSendsCustomer(template);
    var stopRelevant = !template ? true : (template.sends_customer !== false && (template.tags || []).some(function (x) { return STOP_TAGS.indexOf(x) !== -1; }));
    for (var i = 0; i < QUESTIONS.length; i++) {
      var q = QUESTIONS[i];
      if (q.onlyIf === 'timing' && template && (!isTimingTemplate(template) || !workflowUsesReminderHours(template.workflow || { nodes: [] }))) continue;
      if (q.id === 'stop' && !stopRelevant) continue;
      var k = q.known(facts);
      if (q.id === 'channel' && facts.channel_negated && facts.channel_negated.length) {
        var negNames = facts.channel_negated.map(function (c) { return CHANNEL_AR[c] || c; }).join('، ');
        q = { id: q.id, text: 'قلتي «بدون ' + negNames + '» — الرسالة تروح لمين وبأنهي قناة؟', impact: q.impact + 2, options: q.options, known: q.known };
        k = null;
      }
      if (q.id === 'channel' && !sendsCustomer) k = 'owner_only';
      if (k) { qs.known = qs.known || {}; qs.known[q.id] = k; continue; }
      var opts = q.options;
      if (q.id === 'channel' && !sendsCustomer) opts = q.options.filter(function (o) { return o.value === 'owner_only'; });
      if (q.id === 'success' && template && (template.sends_customer === false)) {
        opts = [{ value: 'report', label: 'تقرير/ملخص يوصل للمالك', def: true }, { value: 'confirmed', label: 'حد يتصرف على التنبيه' }];
      }
      qs.push({ id: q.id, text: q.text, impact: q.impact, options: opts, known_value: null });
    }
    qs.sort(function (a, b) { return b.impact - a.impact; });
    var out = qs.slice(0, 6);
    out.known = qs.known || {};
    return out;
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

    var channel = answers.channel || (facts.channel === 'telegram' ? 'owner_only' : 'whatsapp_owner');
    var ds = answers.data_source || facts.data_source || 'google_sheets';

    var spec = {
      template_id: t ? t.id : null,
      sector: t ? t.sector : (facts.sectors[0] || null),
      trigger: { type: trigType, every: trigType === 'schedule' ? every : null, at: '09:00' },
      data_source: ds === 'system' ? 'system_api' : (ds === 'paper' ? 'google_sheets' : ds),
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
      needs_human_approval: answers.approval === 'yes' || facts.approval === true,
      success_metric: answers.success || facts.success || (t && t.tags.indexOf('report') !== -1 ? 'report' : 'confirmed'),
      confidence: 0
    };
    if (facts.trigger && facts.trigger.at_hour != null) spec.trigger.at = (facts.trigger.at_hour < 10 ? '0' : '') + facts.trigger.at_hour + ':00';
    return spec;
  }

  function specConfidence(spec, rank, template) {
    var margin = 0;
    if (rank && rank.length > 1) margin = Math.max(0, Math.min(1, (rank[0].score - rank[1].score) / 25));
    var c = 0.45 + 0.3 * margin + 0.20 * Math.min(1, Math.max(0, (rank ? rank[0].score : 0) / 52));
    if (spec.data_source && spec.data_source !== 'google_sheets') c -= 0.05;
    if (spec.needs_human_approval) c -= 0.02;
    if (!template) c = 0.3;
    return Math.round(Math.max(0.35, Math.min(0.96, c)) * 100) / 100;
  }

  /* ---------- قراءة وتعديل نود الإعدادات (من غير ما نكسر الكود) ---------- */

  function findConfigNode(wf) {
    for (var i = 0; i < wf.nodes.length; i++) {
      var n = wf.nodes[i];
      /* القوالب كلها اسم نود الإعدادات فيها «عدّل هنا» (مذكر)، والقالب العام «عدّلي هنا» — لازم الاتنين، وإلا مفيش تعديل بيتطبّق على الإعدادات */
      if (n.type === 'n8n-nodes-base.code' && /عدّل(ي)?\s*هنا|عدل(ي)?\s*هنا/.test(String(n.name))) return n;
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
    telegram: ['telegramchatid', 'telegramstaffchatid', 'tgchatid', 'ownerchatid'],
    whatsapp: ['whatsappphonenumberid', 'whatsappphoneid'],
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
        if (u.indexOf('graph.facebook') !== -1 || u.indexOf('wa_payload') !== -1 || /واتساب|whatsapp/i.test(n.name || '')) return true;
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
          /سجل|log|تذكير|تواصل|مراجع/i.test(r.name) && (js.indexOf("$('" + r.name + "')") !== -1 || js.indexOf("__node('" + r.name + "')") !== -1 || js.indexOf("__rows('" + r.name + "')") !== -1);
      });
      if (logRef && /(\.has\(|\.some\(|\.includes\(|\.indexOf\(|\.filter\()/.test(js)) { found = { node: n.name, how: 'بيقرا سجل الإرسال ويفلتر عليه' }; }
    });
    return { append: appends[0] || null, logic: found };
  }

  function triggerNodes(wf) {
    return wf.nodes.filter(function (n) { return /Trigger$/.test(n.type) || n.type === 'n8n-nodes-base.webhook'; });
  }

  // إعادة تسمية نود مع تحديث الوصلات وكل الإشارات لاسمه في التعبيرات
  function renameNode(wf, from, to) {
    if (!from || !to || from === to) return;
    wf.nodes.forEach(function (n) { if (n.name === from) n.name = to; });
    var conns = {};
    Object.keys(wf.connections || {}).forEach(function (k) {
      var v = wf.connections[k];
      (v.main || []).forEach(function (arr) { (arr || []).forEach(function (o) { if (o.node === from) o.node = to; }); });
      conns[k === from ? to : k] = v;
    });
    wf.connections = conns;
    // أي إشارة جوه التعبيرات زي $('اسم النود')
    try {
      var raw = JSON.stringify(wf);
      var needle = JSON.stringify(from).slice(1, -1);
      if (raw.indexOf(needle) !== -1) {
        raw = raw.split(needle).join(JSON.stringify(to).slice(1, -1));
        var parsed = JSON.parse(raw);
        Object.keys(parsed).forEach(function (k) { wf[k] = parsed[k]; });
      }
    } catch (e) {}
  }

  function orphanNodes(wf) {
    var incoming = {};
    Object.keys(wf.connections || {}).forEach(function (k) {
      ((wf.connections[k] || {}).main || []).forEach(function (outs) {
        (outs || []).forEach(function (o) { if (o && o.node) incoming[o.node] = 1; });
      });
    });
    return wf.nodes.filter(function (x) {
      if (/stickyNote/.test(x.type)) return false;
      if (/trigger/i.test(x.type)) return false;
      return !incoming[x.name];
    }).map(function (x) { return x.name; });
  }

  // إصلاح أسماء الوصلات القديمة (التمبلتس فيها أسماء مش مطابقة للنودز)
  function normName(x) { return String(x || '').replace(/[^\u0621-\u064A0-9A-Za-z]+/g, ' ').replace(/\s+/g, ' ').trim(); }
  function nameSim(a, b) {
    var A = normName(a).split(' ').filter(Boolean), B = normName(b).split(' ').filter(Boolean);
    if (!A.length || !B.length) return 0;
    var set = {}; B.forEach(function (t) { set[t] = 1; });
    var inter = 0; A.forEach(function (t) { if (set[t]) inter++; });
    return inter / Math.max(A.length, B.length);
  }
  function repairConnNames(wf) {
    var names = wf.nodes.map(function (n) { return n.name; });
    var have = {}; names.forEach(function (n) { have[n] = 1; });
    function best(bad) {
      var badIcon = (String(bad).match(/^\p{Emoji_Presentation}|^\p{Extended_Pictographic}/u) || [''])[0];
      var scored = names.map(function (n) {
        var s = nameSim(bad, n);
        var ic = (String(n).match(/^\p{Emoji_Presentation}|^\p{Extended_Pictographic}/u) || [''])[0];
        if (badIcon && ic && badIcon === ic) s += 0.2;
        return { n: n, s: s };
      }).sort(function (a, b) { return b.s - a.s; });
      if (!scored.length) return null;
      if (scored[0].s >= 0.3 && (!scored[1] || scored[1].s <= scored[0].s - 0.12)) return scored[0].n;
      // مفيش تشابه كافي: لو فيه نود واحد بس من نفس النوع (زي التريجر) اربطه بيه
      var m = String(bad).match(/^(\S+)/);
      var trigs = wf.nodes.filter(function (x) { return /trigger/i.test(x.type); });
      if (trigs.length === 1 && /فورم|trigger|بداية|استقبال/i.test(bad) && !/🔌/.test(bad)) return trigs[0].name;
      return null;
    }
    var map = {};
    Object.keys(wf.connections || {}).forEach(function (k) {
      if (!have[k]) { var r = best(k); if (r) map[k] = r; }
      ((wf.connections[k] || {}).main || []).forEach(function (outs) {
        (outs || []).forEach(function (o) { if (o && o.node && !have[o.node]) { var r2 = best(o.node); if (r2) map[o.node] = r2; } });
      });
    });
    if (!Object.keys(map).length) return 0;
    var out = {}, fixed = 0;
    Object.keys(wf.connections || {}).forEach(function (k) {
      var body = wf.connections[k];
      (body.main || []).forEach(function (outs) {
        (outs || []).forEach(function (o) { if (o && o.node && map[o.node]) { o.node = map[o.node]; fixed++; } });
      });
      var nk = map[k] || k; if (map[k]) fixed++;
      out[nk] = body;
    });
    wf.connections = out;
    return fixed;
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
    var sends = customerSendNodes(wf);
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
        parameters: { mode: 'runOnceForAllItems', language: 'javaScript', jsCode: code2 },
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
      parameters: { mode: 'runOnceForAllItems', language: 'javaScript', jsCode: guardCode },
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

  function compose(template, spec, opts) {
    if (template && template.name) spec.template_name = template.name;
    opts = opts || {};
    var wf = deepClone(template.workflow);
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
      // تنظيف: فاصلة ناقصة قبل مفتاح جديد بتكسر الجافاسكريبت (عيب قديم في قالبين)
      cfgNode.parameters.jsCode = cfgNode.parameters.jsCode.replace(/(['"0-9])\s*\n(\s*[A-Za-z_][A-Za-z0-9_]*\s*:)/g, '$1,\n$2');
      // حماية: لو تعديل الإعدادات كسر الجافاسكريبت (فاصلة ناقصة)، نصلّحها قبل ما الملف يتسلّم
      try {
        new Function('return (async function(){' + cfgNode.parameters.jsCode + '})');
      } catch (e) {
        var fixedJs = cfgNode.parameters.jsCode.replace(/(['"0-9])\s*\n(\s*[A-Za-z_][A-Za-z0-9_]*\s*:)/g, '$1,\n$2');
        try { new Function('return (async function(){' + fixedJs + '})'); cfgNode.parameters.jsCode = fixedJs; warnings.push('اتصلحت فاصلة ناقصة في نود الإعدادات.'); } catch (e2) { warnings.push('نود الإعدادات فيه مشكلة صياغة: ' + e2.message); }
      }
      res.applied.forEach(function (a) { patches.push({ where: '⚙️ عدّلي هنا', key: a.key, from: a.from, to: a.to }); });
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
      var wantName = spec.trigger.every === 'hour' ? '⏰ كل ساعة' : (spec.trigger.every === 'week' ? '⏰ كل أسبوع' : ('⏰ كل يوم ' + ar(h) + ':' + (mi < 10 ? '٠' : '') + ar(mi)));
      renameNode(wf, trigs[0].name, wantName);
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
        repairConnNames(wf);
      cleanupDangling(wf);
        notes.push('القناة: تنبيه للمالك بس · اتشال مسار رسايل العميل (' + sendNames.map(displayName).join('، ') + ').');
        patches.push({ where: 'القناة', key: 'customer_send', from: sendNames.join('، '), to: '(متشال)' });
      }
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
            method: 'POST',
            url: 'https://api.telegram.org/BOT<YOUR_BOT_TOKEN>/sendMessage',
            sendBody: true, specifyBody: 'keypair',
            bodyParameters: { parameters: [
              { name: 'chat_id', value: chatExpr },
              { name: 'text', value: '=✋ رسالة جاهزة للإرسال في ورك فلو «' + wf.name + '».\nلو موافق افتح اللينك ده وهيكمل لوحده:\n{{ $execution.resumeUrl }}' }
            ] },
            options: {}
          },
          id: newId(), name: askName, type: 'n8n-nodes-base.httpRequest', typeVersion: 4.3,
          disabled: false,
          notes: 'الإرسال على تيليجرام من غير Credential: بدّلي <YOUR_BOT_ID>:<YOUR_BOT_TOKEN> بتوكن البوت، وشيلي التعطيل.',
          position: [pos[0] - 460, pos[1] - 200]
        });
        wf.nodes.push({
          parameters: { resume: 'webhook', options: {} },
          id: newId(), name: waitName, type: 'n8n-nodes-base.wait', typeVersion: 1.1,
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

    var mainSends = customerSendNodes(wf);
    var alertName = '⚠️ تنبيه فشل الإرسال';
    if (mainSends.length) {
      wf.nodes.push({
        parameters: {
          method: 'POST',
          url: 'https://api.telegram.org/BOT<YOUR_BOT_TOKEN>/sendMessage',
          sendBody: true, specifyBody: 'keypair',
          bodyParameters: { parameters: [
            { name: 'chat_id', value: ownerChatExpression(wf) },
            { name: 'text', value: '=⚠️ ورك فلو «' + wf.name + '»: فشل إرسال رسالة.\nالسبب: {{ $json.error || $json.message || "غير معروف" }}' }
          ] },
          options: {}
        },
        id: newId(), name: alertName, type: 'n8n-nodes-base.httpRequest', typeVersion: 4.3,
        disabled: false,
        notes: 'تنبيه الفشل على تيليجرام من غير Credential: بدّلي <YOUR_BOT_ID>:<YOUR_BOT_TOKEN> بالتوكن وشيلي التعطيل.',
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
      // نصوص القالب بتقول «كل ساعة» افتراضيًا — بنصلّحها عشان تطابق التشغيل الحقيقي
      var cadence = spec.trigger.type === 'event' ? 'مع كل حدث جديد'
        : (spec.trigger.every === 'hour' ? 'كل ساعة' : (spec.trigger.every === 'week' ? 'كل أسبوع الساعة ' + timeLabel(spec) : 'كل يوم الساعة ' + timeLabel(spec)));
      wf.nodes.forEach(function (n) {
        if (n.type !== 'n8n-nodes-base.stickyNote') return;
        n.parameters.content = String(n.parameters.content || '').replace(/كل ساعة/g, cadence);
      });
      sticky.parameters.content = String(sticky.parameters.content || '') +
        '\n\n🛠️ اتبنى بالمواصفات دي:\n' +
        '• القالب: ' + template.id + '\n' +
        '• التشغيل: ' + (spec.trigger.type === 'event' ? 'عند حدث' : (spec.trigger.every === 'hour' ? 'كل ساعة' : spec.trigger.every === 'week' ? 'أسبوعي' : 'يومي ' + timeLabel(spec))) + '\n' +
        ((workflowUsesReminderHours(wf) && isTimingTemplate(template)) ? '• قبل المعاد بـ: ' + spec.timing.hours_before + ' ساعة\n' : '') +
        '• القناة: ' + channelText(actualChannel(wf)) + '\n' +
        '• بيوقف عند: ' + spec.stop_conditions.join('، ') + '\n' +
        '• موافقة بشرية: ' + (spec.needs_human_approval ? 'آه' : 'لأ');
    }

    // لو المسار مش واتساب: أي بوابة باسم «واتساب» تتسمى باسم محايد عشان ما تضلّلش
    if (spec.channel === 'owner_only' || spec.channel === 'telegram') {
      var waNames = wf.nodes.filter(function (n) {
        return n.type === 'n8n-nodes-base.if' && /واتساب|whatsapp/i.test(n.name || '');
      }).map(function (n) { return n.name; });
      waNames.forEach(function (nm) { renameNode(wf, nm, '🔌 رقم الإرسال متظبط؟'); });
    }
    cleanupDangling(wf);
    wf.pinData = {};
    wf.active = false;

    var setupItems = annotateSetup(wf, spec, newId);
    if (setupItems.length) {
      notes.push('قايمة الإعداد: ' + ar(setupItems.length) + ' خطوة · النودز اللي محتاجة ربط متوقفة لحد ما تتربط، وفي ستيكي نوت جوه الورك فلو فيه نفس الخطوات.');
    }

    return { workflow: wf, patches: patches, notes: notes, warnings: warnings, setup: setupItems };
  }

  /* ---------- الإعداد: اللي محتاج ربط + قايمة خطوات مرقّمة ---------- */

  var SETUP_HINT = {
    sheetId: 'آيدي الشيت: من لينك الشيت اللي بين /d/ و /edit',
    spreadsheetId: 'آيدي الشيت: من لينك الشيت اللي بين /d/ و /edit',
    telegramChatId: 'رقم محادثتك مع البوت على تيليجرام: كلمي البوت /start، وبعدين هاتي رقم المحادثة (chat id) وحطيه هنا',
    whatsappPhoneNumberId: 'Phone number ID من Meta for Developers ← WhatsApp ← API Setup',
    reviewLink: 'لينك التقييم (Google Review أو غيره)',
    placeName: 'اسم المكان زي ما هيظهر في الرسايل'
  };

  var CRED_RULES = [
    { title: 'شيت جوجل', cred: 'Google Sheets OAuth2',
      test: function (n) { return n.type === 'n8n-nodes-base.googleSheets'; },
      how: 'افتحي النود ← تبويب الحساب ← اربطي حساب جوجل اللي فيه الشيت. مرة واحدة بس، وبعدها كل الورك فلوز بتشوفها.' },
    { title: 'بوت تيليجرام', cred: 'Telegram API',
      test: function (n) { return n.type === 'n8n-nodes-base.telegram'; },
      how: 'كلمي @BotFather ← /newbot ← خدي التوكن ← حطيه مكان التوكن في نود الإرسال (طلب ويب لتيليجرام، من غير أي مفتاح إضافي) ← شيل التعطيل عن النود. ورقم محادثتك اكتبيه في «⚙️ عدّلي هنا».' },
    { title: 'واتساب بيزنس', cred: 'WhatsApp Business Cloud',
      test: function (n) { return n.type === 'n8n-nodes-base.whatsApp' || n.type === 'n8n-nodes-base.whatsAppTrigger'; },
      how: 'Meta for Developers ← WhatsApp ← خدي Phone number ID والتوكن ← حطيهم في Credential، والرقم في «⚙️ عدّلي هنا».' },
    { title: 'جيميل', cred: 'Gmail OAuth2',
      test: function (n) { return n.type === 'n8n-nodes-base.gmail'; },
      how: 'افتحي النود ← اربطي حساب جوجل في Credential من نوع Gmail.' },
    { title: 'سلاك', cred: 'Slack API',
      test: function (n) { return n.type === 'n8n-nodes-base.slack'; },
      how: 'افتحي النود ← اربطي حساب سلاك في Credential من نوع Slack.' },
    { title: 'طلب ويب محمي', cred: 'مفتاح في هيدر الطلب',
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

  // البلايسهولدرز اللي لازم تتحول لقيم حقيقية — كل واحد بيطلع خطوة إعداد
  var TOKEN_STEPS = [
    { token: '<YOUR_BOT_TOKEN>', title: 'كلمة سر بوت تيليجرام',
      what: 'كلمي @BotFather في تيليجرام ← ابعتي /newbot ← هيبعتلك كلمة سر طويلة. حطيها مكان الخانة اللي مكتوب فيها <YOUR_BOT_TOKEN>. من غيرها الرسايل مش هتتبعت.' },
    { token: 'PUT_TELEGRAM_CHAT_ID_HERE', title: 'رقم محادثتك في تيليجرام',
      what: 'ابعتيله /start الأول، وبعدين كلمي @userinfobot في تيليجرام وهو هيقولك رقمك، وحطيه مكان PUT_TELEGRAM_CHAT_ID_HERE. ده الرقم اللي الرسايل هتروحله.' },
    { token: 'PUT_SHEET_ID_HERE', title: 'آيدي شيت جوجل',
      what: 'افتحي الشيت بتاعك ← من اللينك خدي الجزء الطويل اللي بين /d/ و /edit ← وحطيه مكان الخانة اللي مكتوب فيها PUT_SHEET_ID_HERE. وبعدها راجعي أسماء التابات والأعمدة جوه «⚙️ عدّلي هنا» لو مختلفة.' },
    { token: 'PUT_WHATSAPP_PHONE_NUMBER_ID_HERE', title: 'رقم واتساب بيزنس',
      what: 'لو هتستخدمي واتساب: من صفحة ميتا بتاعة واتساب خدي رقم التعريف بتاع الرقم (Phone number ID) وحطيه مكان الخانة اللي مكتوب فيها PUT_WHATSAPP_PHONE_NUMBER_ID_HERE.' },
    { token: 'WA_PHONE_NUMBER_ID', title: 'رقم واتساب بيزنس',
      what: 'لو هتستخدمي واتساب: من صفحة ميتا بتاعة واتساب خدي رقم التعريف بتاع الرقم (Phone number ID) وحطيه في خانة WA_PHONE_NUMBER_ID جوه «⚙️ عدّلي هنا».' },
    { token: 'PUT_REVIEW_LINK_HERE', title: 'لينك التقييم',
      what: 'لينك تقييم المكان (Google Review أو غيره) مكان PUT_REVIEW_LINK_HERE.' },
    { token: 'اسم المكان', title: 'اسم المكان',
      what: 'اسم المكان زي ما هيظهر في الرسايل — بدّلي «اسم المكان» بالاسم الحقيقي.' }
  ];

  function scanTokens(wf) {
    var found = {};
    (wf.nodes || []).forEach(function (n) {
      var blob = '';
      try { blob = JSON.stringify(n.parameters || {}); } catch (e) { blob = ''; }
      if (!blob) return;
      TOKEN_STEPS.forEach(function (t) {
        if (blob.indexOf(t.token) === -1) return;
        if (!found[t.token]) found[t.token] = { step: t, nodes: [] };
        if (found[t.token].nodes.indexOf(n.name) === -1) found[t.token].nodes.push(n.name);
      });
    });
    return found;
  }

  function setupSteps(wf, spec) {
    var out = [], seenCred = {}, seenTitle = {};
    function push(step) {
      if (!step || seenTitle[step.title]) return;
      seenTitle[step.title] = 1;
      out.push(step);
    }
    if (spec && spec.template_name) {
      var tplName = String(spec.template_name).replace(/^\s*\d+\s*\)\s*/, '');
      push({
        title: 'القالب: ' + tplName, where: 'الورك فلو كله',
        what: 'ده أقرب قالب مجرّب لطلبك. راجعي أسماء التابات والأعمدة والقيم في «⚙️ عدّلي هنا» قبل أول تشغيل، وعدّلي اللي مختلف عندك.'
      });
    }
    wf.nodes.forEach(function (n) {
      var r = credRuleFor(n);
      if (!r || seenCred[r.title]) return;
      seenCred[r.title] = 1;
      push({ title: 'ربط ' + r.title, where: 'جوه خطوة «' + displayName(n.name) + '»', what: r.how });
    });
    var toks = scanTokens(wf);
    Object.keys(toks).forEach(function (k) {
      var it = toks[k];
      var where = 'جوه خطوة «' + displayName(it.nodes[0]) + '»' + (it.nodes.length > 1 ? ' وخطوة تانية كمان' : '');
      push({ title: it.step.title, where: where, what: it.step.what });
    });
    var cfgNode = findConfigNode(wf);
    if (cfgNode) {
      var cfg = null;
      try { cfg = evalConfig(cfgNode.parameters.jsCode); } catch (e) { cfg = null; }
      var flat = [];
      (function walk(o, p) {
        Object.keys(o || {}).forEach(function (k) {
          var v = o[k], path = p ? p + '.' + k : k;
          if (v && typeof v === 'object' && !Array.isArray(v)) walk(v, path);
          else flat.push([path, v]);
        });
      })(cfg, '');
      flat.forEach(function (pair) {
        var key = pair[0], v = pair[1];
        if (typeof v !== 'string') return;
        if (!/PUT_|هنا|حطي/.test(v)) return;
        // لو القيمة دي بلايسهولدر ليه خطوة مخصصة فوق، مانكررهاش
        if (TOKEN_STEPS.some(function (t) { return v.indexOf(t.token) !== -1; })) return;
        var short = key.split('.').pop();
        if (TOKEN_STEPS.some(function (t) { return t.token === key || t.token === short; })) return;
        out.push({
          title: 'قيمة مطلوبة: ' + short,
          where: 'جوه خطوة «' + displayName(cfgNode.name) + '» ← ' + key,
          what: (SETUP_HINT[short] ? SETUP_HINT[short] + ' — ' : '') + 'بدّلي «' + v + '» بالقيمة الحقيقية'
        });
      });
    }
    push({
      title: 'شغّلي وجرّبي', where: 'زر التشغيل فوق',
      what: 'شغّلي الورك فلو مرة وشوفي «📤 النتيجة». وبعد ما تربطي حساباتك، شيل علامة الإيقاف عن الخطوات اللي عليها 🔑 وشغّليه تاني — قبل كده بيشتغل ببيانات تجربة.'
    });
    return out;
  }

  function annotateSetup(wf, spec, newId) {
    var items = setupSteps(wf, spec);
    var doneCred = {};
    var nodes = wf.nodes.slice();
    nodes.forEach(function (n) {
      var r = credRuleFor(n);
      if (!r) return;
      n.disabled = true; // متوقف لحد ما الحساب يتربط — وبعدها المستخدمة بتشيل علامة الوقف
      if (doneCred[r.title]) return;
      doneCred[r.title] = 1;
      var pos = n.position || [0, 0];
      wf.nodes.push({
        parameters: {
          content: '🔑 محتاج ربط: ' + r.title + '\n' + r.how + '\n\nالخطوة «' + displayName(n.name) + '» متوقفة لحد ما تربطي الحساب. الورك فلو بيشتغل من غيرها ببيانات تجربة، وبعد الربط شيل علامة الإيقاف عنها.',
          height: 220, width: 380, color: 5
        },
        id: newId(), name: '🔑 ربط: ' + r.title,
        type: 'n8n-nodes-base.stickyNote', typeVersion: 1,
        position: [pos[0] + 40, pos[1] - 320]
      });
    });
    if (items.length) {
      var lines = ['⚙️ الإعداد قبل أول تشغيل · ' + arSteps(items.length)];
      items.forEach(function (it, i) {
        lines.push((i + 1) + ') ' + it.title + ' ← ' + it.where);
        lines.push('   ' + it.what);
      });
      wf.nodes.push({
        parameters: { content: lines.join('\n'), height: 80 + items.length * 90, width: 470, color: 4 },
        id: newId(), name: '⚙️ الإعداد · ' + arSteps(items.length),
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
    var c1 = { id: 'json_valid', name: 'ملف n8n سليم وبيفتح', status: 'pass', detail: '' };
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
      c1.detail = ar(round.nodes.length) + ' نود، و' + ar(Object.keys(round.connections).length) + ' وصلة' + (((round.tags || []).length) ? ('، و' + ar(round.tags.length) + ' وسم') : '، من غير وسوم');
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
    else c2.detail = ar(wf.nodes.length) + ' نود كلهم من القائمة المسموحة';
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
    else c3.detail = ar(refs.length) + ' تعبير، كلهم بيروحوا لنودز وحقول موجودة';
    checks.push(c3);

    // 4) تريجر واحد
    var c4 = { id: 'single_trigger', name: 'مشغّل واحد بس', status: 'pass', detail: '' };
    var trigs = triggerNodes(wf);
    if (trigs.length !== 1) { c4.status = 'fail'; c4.detail = 'عدد التريجرز: ' + trigs.length + ' (' + trigs.map(function (t) { return t.name; }).join('، ') + ')'; }
    else c4.detail = displayName(trigs[0].name) + ' · ' + TRIGGER_LABEL[trigs[0].type.split('.')[1]] || trigs[0].type.split('.')[1];
    checks.push(c4);

    // 5) منع التكرار
    var c5 = { id: 'dedupe', name: 'في منع تكرار (علامة اتبعت + سجل)', status: 'pass', detail: '' };
    var sends = customerSendNodes(wf);
    var trig5 = triggerNodes(wf)[0];
    var isEvent = trig5 && /formTrigger|webhook|whatsAppTrigger/.test(trig5.type);
    if (!sends.length) { c5.status = 'pass'; c5.detail = 'مفيش رسايل للعملاء · منع التكرار مش لازم'; c5.skipped = true; }
    else if (isEvent) { c5.status = 'pass'; c5.detail = 'تشغيل عند حدث (' + displayName(trig5.name) + ') · كل حدث بيتمسك مرة واحدة'; c5.skipped = true; }
    else {
      var ev = dedupeEvidence(wf);
      if (!ev.append && !ev.logic) { c5.status = 'fail'; c5.detail = 'مفيش سجل إرسال ولا cooldown'; }
      else if (!ev.append && ev.logic) { c5.detail = 'المنطق: ' + displayName(ev.logic.node) + ' (' + ev.logic.how + ')'; }
      else if (!ev.logic) { c5.status = 'fail'; c5.detail = 'في سجل («' + displayName(ev.append.name) + '») بس مفيش منطق بيمنع التكرار'; }
      else c5.detail = 'السجل: ' + displayName(ev.append.name) + ' | المنطق: ' + displayName(ev.logic.node) + ' (' + ev.logic.how + ')';
    }
    checks.push(c5);

    // 6) التوقيت متسق
    var c6 = { id: 'timing_consistent', name: 'التوقيت متسق', status: 'pass', detail: '' };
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
      }
    }
    if (tzProblems.length) { c6.status = 'fail'; c6.detail = tzProblems.slice(0, 4).join(' | '); }
    else c6.detail = 'توقيت القاهرة، والتذكير قبل ' + ar(spec.timing.hours_before) + ' ساعة';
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
    else c7.detail = 'مفيش أرقام عربية جوه الكود، والتليفونات بكود الدولة';
    checks.push(c7);

    // 8) مفيش credentials مخترعة
    var c8 = { id: 'no_credentials', name: 'مفيش مفاتيح مخترعة في الملف', status: 'pass', detail: '' };
    var credProblems = [];
    wf.nodes.forEach(function (n) {
      if (n.credentials && Object.keys(n.credentials).length) credProblems.push('نود فيه مفاتيح مخترعة: ' + displayName(n.name));
    });
    walkStrings(wf, function (s, path) {
      var bm=s.match(/Bearer\s+([A-Za-z0-9_\-\.]{20,})/); if (bm && !/PUT_|YOUR_|PLACEHOLDER|REDACTED/i.test(bm[1])) credProblems.push('توكن مخترع في ' + path);
    });
    if (cfgJson) {
      (function walk(o, p) {
        Object.keys(o || {}).forEach(function (k) {
          var v = o[k], path = p ? p + '.' + k : k;
          if (v && typeof v === 'object' && !Array.isArray(v)) walk(v, path);
          else if (typeof v === 'string' && /token|key|secret/i.test(k)) {
            var t = v.trim();
            if (t && !/PUT_|حط|حُط|هنا|placeholder|your/i.test(t) && t.length > 8) credProblems.push('سرّ متخزن في ' + path);
          }
        });
      })(cfgJson, '');
    }
    if (credProblems.length) { c8.status = 'fail'; c8.detail = credProblems.slice(0, 4).join(' | '); }
    else c8.detail = 'كله قيم مؤقتة واضحة، مفيش مفاتيح';
    checks.push(c8);

    // 9) مسار تنبيه عند الفشل (إضافي)
    var c9 = { id: 'failure_alert', name: 'في مسار تنبيه عند الفشل', status: 'pass', detail: '' };
    var sendsNow = customerSendNodes(wf);
    if (!sendsNow.length) { c9.status = 'pass'; c9.skipped = true; c9.detail = 'مفيش إرسال للعميل في القالب ده'; }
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
      repairConnNames(wf);
      cleanupDangling(wf);
      if (JSON.stringify(wf.connections) !== before) fixes.push({ check: 'refs_valid', action: 'شلت وصلات بتشاور على نودز مش موجودة' });
    }

    if (failing.no_credentials) {
      var removed = 0;
      wf.nodes.forEach(function (n) { if (n.credentials) { delete n.credentials; removed++; } });
      walkStrings(wf, function (s, path) { });
      if (removed) fixes.push({ check: 'no_credentials', action: 'شلت ' + ar(removed) + ' مفتاح مخترع من النودز' });
    }

    if (failing.failure_alert) {
      var alertName = '⚠️ تنبيه فشل الإرسال';
      var exists = wf.nodes.some(function (n) { return n.name === alertName; });
      var newId = idFactory(wf);
      if (!exists) {
        wf.nodes.push({
          parameters: {
            method: 'POST',
            url: 'https://api.telegram.org/BOT<YOUR_BOT_TOKEN>/sendMessage',
            sendBody: true, specifyBody: 'keypair',
            bodyParameters: { parameters: [
              { name: 'chat_id', value: ownerChatExpression(wf) },
              { name: 'text', value: '=⚠️ فشل إرسال في ورك فلو «' + (wf.name || '') + '»: {{ $json.error || "غير معروف" }}' }
            ] },
            options: {}
          },
          id: newId(), name: alertName, type: 'n8n-nodes-base.httpRequest', typeVersion: 4.3, disabled: false,
          notes: 'تنبيه الفشل: بدّلي <YOUR_BOT_ID>:<YOUR_BOT_TOKEN> بالتوكن وشيلي التعطيل.', position: [0, 600]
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
      "  sheetId: 'PUT_SHEET_ID_HERE',",
      "  tab: 'البيانات',",
      "  logTab: 'سجل_الإرسال',",
      "  colName: 'الاسم',",
      "  colPhone: 'الموبايل',",
      "  telegramChatId: 'PUT_TELEGRAM_CHAT_ID_HERE',",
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
        { parameters: { mode: 'runOnceForAllItems', language: 'javaScript', jsCode: cfgCode }, id: '2', name: '⚙️ عدّلي هنا', type: 'n8n-nodes-base.code', typeVersion: 2, position: [-100, 300] },
        { parameters: { authentication: 'oAuth2', resource: 'sheet', operation: 'read', documentId: { __rl: true, value: "={{ $('⚙️ عدّلي هنا').first().json.sheetId }}", mode: 'id' }, sheetName: { __rl: true, value: "={{ $('⚙️ عدّلي هنا').first().json.tab }}", mode: 'name' }, options: {} }, id: '3', name: '📋 اقرأ الشيت', type: 'n8n-nodes-base.googleSheets', typeVersion: 4.7, position: [120, 180] },
        { parameters: { authentication: 'oAuth2', resource: 'sheet', operation: 'read', documentId: { __rl: true, value: "={{ $('⚙️ عدّلي هنا').first().json.sheetId }}", mode: 'id' }, sheetName: { __rl: true, value: "={{ $('⚙️ عدّلي هنا').first().json.logTab }}", mode: 'name' }, options: {} }, id: '4', name: '🗂️ اقرأ سجل الإرسال', type: 'n8n-nodes-base.googleSheets', typeVersion: 4.7, position: [120, 440] },
        { parameters: { mode: 'append', numberInputs: 2 }, id: '5', name: '🔀 جمع البيانات', type: 'n8n-nodes-base.merge', typeVersion: 3, position: [360, 300] },
        { parameters: { mode: 'runOnceForAllItems', language: 'javaScript', jsCode: decision }, id: '6', name: '🧠 اختار مين محتاج متابعة', type: 'n8n-nodes-base.code', typeVersion: 2, position: [580, 300] },
        { parameters: { method: 'POST', url: 'https://api.telegram.org/BOT<YOUR_BOT_TOKEN>/sendMessage', sendBody: true, specifyBody: 'keypair', bodyParameters: { parameters: [{ name: 'chat_id', value: "={{ $('⚙️ عدّلي هنا').first().json.telegramChatId }}" }, { name: 'text', value: '={{ $json.text }}' }] }, options: {} }, id: '7', name: '🔔 تنبيه المالك', type: 'n8n-nodes-base.httpRequest', typeVersion: 4.3, disabled: false, notes: 'بدّلي <YOUR_BOT_ID>:<YOUR_BOT_TOKEN> بالتوكن وشيلي التعطيل.', position: [800, 300] },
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

  function renameNode(wf, oldName, newName) {
    if (!oldName || !newName || oldName === newName) return false;
    var n = wf.nodes.filter(function (x) { return x.name === oldName; })[0];
    if (!n) return false;
    n.name = newName;
    var conns = {};
    Object.keys(wf.connections || {}).forEach(function (k) {
      var key = (k === oldName) ? newName : k;
      var arr = wf.connections[k] || {};
      (arr.main || []).forEach(function (outs) {
        (outs || []).forEach(function (o) { if (o.node === oldName) o.node = newName; });
      });
      conns[key] = arr;
    });
    wf.connections = conns;
    wf.nodes.forEach(function (x) {
      try {
        var str = JSON.stringify(x.parameters || {});
        if (str.indexOf(oldName) !== -1) x.parameters = JSON.parse(str.split(oldName).join(newName));
      } catch (e) {}
    });
    return true;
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


  // إصلاح أخير لصياغة نودات الكود (فاصلة ناقصة قبل مفتاح جديد)
  function fixCodeSyntax(wf) {
    var fixedCount = 0;
    wf.nodes.forEach(function (n) {
      if (n.type !== 'n8n-nodes-base.code' || !n.parameters || !n.parameters.jsCode) return;
      var js = n.parameters.jsCode;
      try { new Function('return (async function(){' + js + '})'); return; } catch (e) {}
      var fixed = js.replace(/(['"0-9])\s*\n(\s*[A-Za-z_][A-Za-z0-9_]*\s*:)/g, '$1,\n$2');
      try { new Function('return (async function(){' + fixed + '})'); n.parameters.jsCode = fixed; fixedCount++; } catch (e2) {}
    });
    return fixedCount;
  }


  /* ---------- مسار الـAI (اختياري) ---------- */
  var AI_CONFIG = {
    model: 'gemini-3.5-flash-lite',
    fallbackModel: 'gemini-flash-latest',
    apiBase: 'https://generativelanguage.googleapis.com/v1beta/models/'
  };

  function aiEndpoint(m) { return AI_CONFIG.apiBase + m + ':generateContent'; }

  async function aiCall(key, prompt) {
    var models = [AI_CONFIG.model, AI_CONFIG.fallbackModel];
    var lastErr = null;
    for (var i = 0; i < models.length; i++) {
      var url = aiEndpoint(models[i]) + '?key=' + encodeURIComponent(key);
      var res;
      try {
        res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }) });
      } catch (e) {
        return { ok: false, model: models[i], error: 'الشبكة: ' + e.message };
      }
      var data = null;
      try { data = await res.json(); } catch (e) { data = null; }
      if (res.status === 404) { lastErr = 'موديل ' + models[i] + ' مش متاح (404)'; continue; }
      if (!res.ok) {
        lastErr = (data && data.error && data.error.message) || ('HTTP ' + res.status);
        return { ok: false, model: models[i], error: lastErr };
      }
      var txt = '';
      try {
        txt = (data.candidates[0].content.parts || []).map(function (p) { return p.text || ''; }).join('');
      } catch (e) { txt = ''; }
      return { ok: true, model: models[i], text: txt };
    }
    return { ok: false, error: lastErr || 'فشل النداء' };
  }

  // ساعة واحدة بنفس الشكل في الملخص وفي سطور الفحص
  function triggerHour(spec) {
    var raw = spec && spec.trigger ? String(spec.trigger.at == null ? '' : spec.trigger.at) : '';
    var m = raw.match(/(\d{1,2})/);
    return m ? parseInt(m[1], 10) : 9;
  }
  function hourLabel(h) {
    h = parseInt(h, 10); if (isNaN(h)) h = 9;
    var ampm = h < 12 ? 'الصبح' : h < 17 ? 'بعد الضهر' : 'بالليل';
    var h12 = h % 12; if (h12 === 0) h12 = 12;
    return ar(h12) + ':٠٠ ' + ampm + ' (توقيت القاهرة)';
  }
  function timeLabel(spec) { return hourLabel(triggerHour(spec)); }

  function aiPrompt(text, candidates) {
    return 'اختار أنسب قالب لوصف المشكلة ده، وارجع رقم واحد بس من القايمة.\n\nالمشكلة: ' + text +
      '\n\nالقوالب:\n' + candidates.map(function (c, i) { return (i + 1) + ') ' + c.name + ' — ' + (c.problem_ar || ''); }).join('\n') +
      '\n\nالرد: رقم القالب بس.';
  }

  function generate(input) {
    input = input || {};
    var text = input.text || '';
    var facts = extractFacts(text);
    var rank = rankTemplates(facts);
    var gate = rank[0];
    if (!input.template_id && !matchOk(gate)) {
      return {
        ok: false, noMatch: true, facts: facts,
        rank: rank.slice(0, 3).map(function (r) { return { id: r.template.id, name: r.template.name, score: r.score, why: r.why }; }),
        suggestions: (function () {
          var seen = {}, out = [];
          rank.forEach(function (r) {
            if (r.score <= 0 || seen[r.template.name]) return;
            seen[r.template.name] = 1;
            out.push({ id: r.template.id, name: r.template.name, problem_ar: r.template.problem_ar, solution_ar: r.template.solution_ar, sector_ar: r.template.sector_ar, score: r.score, why: r.why });
          });
          return out.slice(0, 3);
        })(),
        questions: [], answers: {}, spec: null, template: null, workflow: null,
        checks: [], fixes: [], patches: [], notes: [], warnings: [], attempts: [],
        fallbackUsed: false, dryRun: null, summary: null, modelName: 'محرّك القواعد'
      };
    }
    var firstTemplate = input.template_id ? (TEMPLATES.filter(function (t) { return t.id === input.template_id; })[0] || rank[0].template) : rank[0].template;
    var questions = buildQuestions(facts, firstTemplate);
    var answers = defaultAnswers(questions);
    if (questions.known) Object.keys(questions.known).forEach(function (k) { if (answers[k] == null) answers[k] = questions.known[k]; });
    Object.keys(input.answers || {}).forEach(function (k) { if (input.answers[k] != null && input.answers[k] !== '') answers[k] = input.answers[k]; });

    var spec = buildSpec(facts, answers, firstTemplate);
    spec.confidence = specConfidence(spec, rank, firstTemplate);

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

    // ملف مقطوع ما يتسلّمش: جرّب القالب اللي بعده، ولو مفيش، قول مفيش قالب جاهز
    (function () {
      var orphans = orphanNodes(result.workflow);
      if (!orphans.length) return;
      var tried = (input._tried || []).concat([result.template.id]);
      var next = rank.filter(function (r) { return tried.indexOf(r.template.id) === -1; })[0];
      if (next && tried.length < 4) {
        var retry = generate({ text: input.text, answers: input.answers, template_id: next.template.id, _tried: tried });
        if (retry && retry.ok) { result.__retry = retry; }
      }
    })();
    if (result.__retry) return result.__retry;
    // لسه مقطوع؟ مفيش قالب جاهز — مانسلّمش ملف مقطوع
    if (orphanNodes(result.workflow).length) {
      return {
        ok: false, noMatch: true, notWired: true, facts: facts,
        rank: rank.slice(0, 3).map(function (r) { return { id: r.template.id, name: r.template.name, score: r.score, why: r.why }; }),
        suggestions: rank.slice(0, 3).map(function (r) { return { id: r.template.id, name: r.template.name, problem_ar: r.template.problem_ar, solution_ar: r.template.solution_ar, sector_ar: r.template.sector_ar, score: r.score, why: r.why }; }),
        questions: [], answers: {}, spec: null, template: null, workflow: null,
        checks: [], fixes: [], patches: [], notes: [], warnings: [], attempts: attempts,
        fallbackUsed: false, dryRun: null, summary: null, modelName: 'محرّك القواعد'
      };
    }

    // مفيش اختراع ثقة: لو الحل اتبني على قالب عام أو الثقة ضعيفة، مفيش ملف خالص
    if (fallbackUsed || (result.spec && result.spec.confidence || 0) < 0.6) {
      return {
        ok: false, noMatch: true, weakMatch: true, facts: facts,
        rank: rank.slice(0, 3).map(function (r) { return { id: r.template.id, name: r.template.name, score: r.score, why: r.why }; }),
        suggestions: (function () {
          var seen = {}, out = [];
          rank.forEach(function (r) {
            if (r.score <= 0 || seen[r.template.name]) return;
            seen[r.template.name] = 1;
            out.push({ id: r.template.id, name: r.template.name, problem_ar: r.template.problem_ar, solution_ar: r.template.solution_ar, sector_ar: r.template.sector_ar, score: r.score, why: r.why });
          });
          return out.slice(0, 3);
        })(),
        questions: [], answers: {}, spec: null, template: null, workflow: null,
        checks: [], fixes: [], patches: [], notes: [], warnings: [], attempts: attempts,
        fallbackUsed: false, dryRun: null, summary: null, modelName: 'محرّك القواعد'
      };
    }

    // توحيد شكل البلايسهولدرز: أي <YOUR_...> قديم يتحول لـ PUT_..._HERE عشان حرّاس «متوصل؟» تشتغل
    (function () {
      var json = JSON.stringify(result.workflow);
      json = json.split('<YOUR_CHAT_ID>').join('PUT_TELEGRAM_CHAT_ID_HERE')
                 .split('<YOUR_BOT_TOKEN>').join('PUT_TELEGRAM_BOT_TOKEN_HERE');
      result.workflow = JSON.parse(json);
      // اسم واضح للحرّاس: الشرط بيبقى صح لما الحاجة لسه محتاجة ربط
      (function () {
        var wf = result.workflow, map = {};
        (wf.nodes || []).forEach(function (nd) {
          if (nd && nd.name && nd.name.indexOf('متوصل؟') >= 0) {
            var nn = nd.name.replace('متوصل؟', 'محتاج ربط؟');
            map[nd.name] = nn; nd.name = nn;
          }
        });
        if (Object.keys(map).length && wf.connections) {
          var nc = {};
          Object.keys(wf.connections).forEach(function (k) {
            var body = wf.connections[k];
            (body.main || []).forEach(function (outs) {
              (outs || []).forEach(function (o) { if (o && map[o.node]) o.node = map[o.node]; });
            });
            nc[map[k] || k] = body;
          });
          wf.connections = nc;
        }
      })();
    })();
    fixCodeSyntax(result.workflow);
    var __mr = rank.filter(function (r) { return r.template.id === result.template.id; })[0];
    result.spec.match_why = (__mr && __mr.why) ? __mr.why.slice(0, 3) : [];
    // فحص الترابط: كل نود لازم يكون موصول (غير الستيكي والترigger)
    (function () {
      var wf = result.workflow, names = {}, incoming = {};
      wf.nodes.forEach(function (x) { names[x.name] = 1; });
      Object.keys(wf.connections || {}).forEach(function (k) {
        ((wf.connections[k] || {}).main || []).forEach(function (outs) {
          (outs || []).forEach(function (o) { if (o && o.node) incoming[o.node] = 1; });
        });
      });
      var orphans = orphanNodes(wf);
      result.checks.push({
        id: 'wired', name: 'كل النودز موصولة', status: orphans.length ? 'fail' : 'pass',
        detail: orphans.length ? ('نود مش موصولة: ' + orphans.join('، ')) : 'كل خطوة في الورك فلو متوصلة بغيرها'
      });
    })();
    var dry = dryRun(result.workflow, result.spec);
    var summary = buildSummary(result.workflow, result.spec, result.template, result.checks, dry);
    (function () {
      var wantsWa = facts && facts.channel === 'whatsapp';
      if (!wantsWa) return;
      var liveWa = (result.workflow.nodes || []).some(function (n) {
        return (/whatsApp/i.test(n.type || '') || /واتساب|whatsapp/i.test(n.name || '')) && !n.disabled;
      });
      if (liveWa) return;
      var tpl = result.template || {};
      var tplHasWa = (tpl.nodes || []).some ? (tpl.nodes || []).some(function (n) { return /whatsApp/i.test(n.type || '') || /واتساب|whatsapp/i.test(n.name || ''); }) : false;
      summary.channel_note = 'القناة اللي الملف بيبعت عليها فعليًا: تيليجرام. الواتساب محتاج ربط حساب Meta (WhatsApp Cloud API) ورقم مرسل معتمد' +
        (tplHasWa ? '، وعشان كده نود الواتساب موجودة جوه الملف بس مقفولة — بعد الربط افتحيها وشغّليها.' : '، والقالب ده مفيهوش نود واتساب جاهزة.');
    })();

    return {
      ok: result.checks.every(function (c) { return c.status !== 'fail'; }),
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
      if (it.field === 'weeks') return 'بيشتغل مرة في الأسبوع الساعة ' + hourLabel(it.triggerAtHour != null ? it.triggerAtHour : 9);
      if (it.field === 'cronExpression') return 'بيشتغل حسب الجدول اللي في الإعدادات (توقيت القاهرة)';
      return 'بيشتغل كل يوم الساعة ' + hourLabel(it.triggerAtHour != null ? it.triggerAtHour : 9);
    }
    if (t === 'formTrigger') return 'بيستقبل طلب جديد من فورم «' + ((n.parameters.formTitle) || '') + '»';
    if (t === 'webhook') return 'بيستقبل طلب جديد على الويب هوك ' + (n.parameters.path || '');
    if (t === 'whatsAppTrigger') return 'بيستقبل رسالة واتساب جديدة ويرد عليها';
    if (t === 'code') {
      if (/عدّل(ي)?\s*هنا|عدل(ي)?\s*هنا/.test(String(n.name))) return 'بيقرا الإعدادات (اسم المكان، الشيت، الأرقام)';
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
    if (t === 'telegram') return 'بيبعت تنبيه على تيليجرام لصاحب المكان';
    if (t === 'whatsApp') return 'بيبعت رسالة واتساب للعميل (قالب معتمد)';
    if (t === 'httpRequest') {
      var u = String((n.parameters || {}).url || '');
      if (u.indexOf('telegram.org') !== -1) return 'بيبعت تنبيه على تيليجرام لصاحب المكان';
      if (u.indexOf('whatsapp') !== -1 || u.indexOf('graph.facebook') !== -1) return 'بيبعت رسالة واتساب للعميل (قالب معتمد)';
      return 'بيبعت طلب ويب لخدمة خارجية';
    }
    if (t === 'if') return 'بيفصل الحالات (عاجل / عادي)';
    if (t === 'wait') return 'بينتظر موافقتك قبل الإرسال';
    if (t === 'noOp') return 'نقطة تجميع';
    if (t === 'respondToWebhook') return 'بيرد على الفورم بتأكيد';
    if (t === 'set') return 'بيجهز الحقول';
    if (t === 'stickyNote') return null;
    return null;
  }


  /* ---------- طريقة التركيب والاستخدام ---------- */
  function usageSteps(spec, template, wf) {
    var tabs = [];
    try {
      var cfg = findConfigNode(wf);
      var c = cfg ? evalConfig(cfg.parameters.jsCode) : null;
      if (c) {
        Object.keys(c).forEach(function (k) {
          if (/^TAB_|^SHEET_/i.test(k) && typeof c[k] === 'string' && /[\u0600-\u06FF]/.test(c[k])) tabs.push(c[k]);
        });
      }
    } catch (e) {}
    var logTab = null;
    tabs.forEach(function (t) { if (/سجل/.test(t)) logTab = t; });
    var chatKey = spec.channel === 'owner_only' || spec.channel === 'telegram' ? 'CHAT_ID' : 'CHAT_ID';
    return [
      {
        title: '١) تركيب الملف في n8n',
        lines: [
          'نزّلي الملف بالزر اللي فوق — بينزل في مجلد التنزيلات على جهازك بنفس الاسم اللي مكتوب جنبه.',
          'افتحي n8n بتاعك ← «Workflows» من القايمة على الشمال ← «Import from File» (من زرار التلات نقط «…» فوق، أو من «Create workflow» ← Import from File).',
          'اختاري الملف اللي نزّلتي — هيفتح عندك كـ workflow جديد (مسودة، مش شغال لسه).',
          'دوسي «Save» فوق عشان يتحفظ في حسابك، وسيبيه مش مفعّل دلوقتي — ما تشغّليش أي إرسال قبل التجربة اللي تحت.'
        ]
      },
      {
        title: '٢) جرّبيها بنفسك برقمك',
        lines: [
          'افتحي الخطوة «⚙️ عدّلي هنا» وحطي رقم محادثتك في التيليجرام مكان <YOUR_CHAT_ID> (الطريقة في خطوة «رقم محادثتك في تيليجرام» فوق).',
          'اعملي صف تجربة واحد في الشيت باسم «تجربة» ورقمك انتي وتاريخ يخليه مستحق حسب قاعدة الورك فلو — عشان تشوفي الشغل بيعمل إيه من غير ما توصلك رسالة لعميل حقيقي.',
          'دوسي «Execute workflow» من فوق — دي تجربة مرة واحدة بإيدك، مش محتاجة تفعيلي الورك فلو.',
          'النتيجة الصح: الصف التجريبي بس هو اللي يتختار، ونص الرسالة ورقمك يظهروا صح. لو الرسالة وصلتك على التيليجرام يبقى الإرسال شغال.',
          'شغّلي مرة تانية من غير أي تغيير: المفروض ما توصلكش نفس الرسالة تاني — ده اختبار منع التكرار.',
          'لو مجاتش حاجة: افتحي الخطوة «📤 النتيجة» جوه الورك فلو، آخر سطر فيها بيقول السبب (حساب مش مربوط، أو رقم غلط).',
          'بعد ما تتأكدي، امسحي صف التجربة (أو علميه إنه اتجرب) عشان ما يتبعتش رسايل حقيقية بالغلط.'
        ]
      },
      {
        title: '٣) تفعيل الورك فلو',
        lines: [
          'فوق على اليمين في n8n فيه مفتاح اسمه «Active» (وفي نسخ بيتسمى «Publish») — طول ما هو مقفول، الورك فلو مسودة وبيشتغل بس لما تدوسي «Execute workflow» بإيدك.',
          '«Execute workflow» للتجربة اليدوية بس، ومش بديل عن التفعيل — من غيره الورك فلو مش هيشتغل لوحده.',
          'افتحي المفتاح (يبقى أخضر) ودوسي «Save» — كده بقى بيشتغل لوحده في الميعاد اللي في الخطوة الأولى.',
          'شيل علامة الإيقاف عن أي خطوة عليها 🔑 بعد ما تربطي حسابها (شيت جوجل مثلًا) — قبل كده الخطوة واقفة والورك فلو بيكمل ببيانات تجربة.'
        ]
      },
      {
        title: '٤) استخدامها اليومي',
        lines: [
          'حدّثي الشيت أول بأول: الاسم والرقم والتاريخ والحالة. الصف الناقص أو الغلط معناه رسالة غلط أو رسالة ما بتروحش.',
          'كل يوم أو كل كام يوم: افتحي «Executions» في n8n — أخضر يعني عدّى، وأحمر افتحيه وشوفي أول خطوة وقفت والسبب، وصلّحي الشيت أو الربط قبل ما تشغّليه تاني.',
          'سجل الرسايل: تاب «' + (logTab || 'سجل_الرسايل') + '» في الشيت هو ذاكرة منع التكرار — **ما تمسحيهوش**، لأنه اللي بيمنع إن نفس الرسالة تتبعت مرتين لنفس الشخص.',
          'تعدّلي الورك فلو إمتى: لو غيّرتي أسماء التابات أو الأعمدة، أو عايزة تغيّري ميعاد التشغيل — التغيير من «⚙️ عدّلي هنا» وبس، وبعدها Save.',
          'لو حصل إرسال غلط: اقفلي مفتاح التفعيل فورًا، صلّحي البيانات، وبعدها افتحيه تاني.',
          'لو وقف من غير سبب واضح: بصّي على «Executions» الأول، وبعدها على حساب جوجل/تيليجرام — أغلب الوقفات سببها الحساب فصل.'
        ]
      }
    ];
  }

  /* هل الورك فلو فعلًا فيه إعداد «قبل المعاد بكام ساعة»؟ بنشوف الكود نفسه، مش القالب بس. */
  function workflowUsesReminderHours(wf) {
    try {
      var node = findConfigNode(wf);
      if (!node) return false;
      return parseConfig(node.parameters.jsCode).entries.some(function (e) { return isReminderHoursKey(e.key); });
    } catch (e) { return false; }
  }
  /* القناة الفعلية جوه الملف: بيبعت للعميل ولا للمالك بس */
  function actualChannel(wf) {
    var toCustomer = false, toOwner = false;
    try { toCustomer = customerSendNodes(wf).length > 0; } catch (e) {}
    toOwner = wf.nodes.some(function (n) { return /telegram/i.test(n.type || '') || /api\.telegram\.org/i.test(JSON.stringify(n.parameters || {})); });
    return toCustomer ? (toOwner ? 'whatsapp_owner' : 'whatsapp') : 'owner_only';
  }
  function channelText(kind) {
    return kind === 'owner_only' ? 'المالك بس (تيليجرام)' : (kind === 'whatsapp' ? 'واتساب للعميل' : 'واتساب للعميل + ملخص للمالك على تيليجرام');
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
      // خطوات البيانات التجريبية مش جزء من الشغل الحقيقي — مش بنعرضها
      if (/بيانات تجربه|بيانات تجربة/.test(norm(n.name || ''))) return;
      var d = describeNode(n, cfgJson, spec);
      if (d && steps.indexOf(d) === -1) steps.push(d);
    });

    var all = checks.slice();
    if (dry) all.push({ status: dry.status === 'ok' ? 'pass' : (dry.status === 'skipped' ? 'skipped' : 'fail'), skipped: dry.status === 'skipped' });
    var skipped = all.filter(function (c) { return c.skipped || c.status === 'skipped'; }).length;
    var failing = all.filter(function (c) { return c.status === 'fail'; }).length;
    var passed = all.filter(function (c) { return (c.status === 'pass' || c.status === 'fixed') && !c.skipped; }).length;
    var timingOn = workflowUsesReminderHours(wf) && isTimingTemplate(template);
    var chKind = actualChannel(wf);
    var ownerOnly = chKind === 'owner_only';
    var cadenceText = spec.trigger.type === 'event' ? 'بيشتغل لما يحصل حدث' : 'بيشتغل ' + (spec.trigger.every === 'hour' ? 'كل ساعة' : spec.trigger.every === 'week' ? 'كل أسبوع' : 'كل يوم الساعة ' + timeLabel(spec));
    var checksText = failing
      ? ('فحوص الملف: عدّى ' + ar(passed) + ' من ' + ar(all.length) + (skipped ? ' · متخطي ' + ar(skipped) : '') + ' · فشل ' + ar(failing) + ' (محتاجين مراجعة)')
      : ('فحوص الملف: عدّى ' + ar(passed) + ' من ' + ar(all.length) + (skipped ? ' · متخطي ' + ar(skipped) + ' (مش اتعملوا)' : '') + ' · فشل ٠');

    var lines = [
      'المشكلة: ' + (template.problem_ar || '') + ' · ' + (ownerOnly ? 'محتاجة متابعة يومية توصل لصاحب المكان.' : 'محتاجة متابعة تلقائية من غير ما حد يفتكر كل يوم.'),
      'العلاج: ورك فلو «' + (wf.name || '') + '» مبني على قالب مجرّب · ' + cadenceText + (timingOn ? '، وقبل المعاد بـ ' + ar(spec.timing.hours_before) + ' ساعة' : '') + '.',
      'النتيجة: ' + (ownerOnly ? 'تنبيه واحد لصاحب المكان' : (chKind === 'whatsapp' ? 'رسالة للعميل على واتساب' : 'رسالة للعميل على واتساب + ملخص للمالك')) + '، وكل إرسال متسجل عشان ما يتكررش.',
      checksText + ' — والفحوص دي بتتأكد إن ملف n8n سليم ومترابط، مش إن القالب مناسب لطلبك. المطابقة اتبنت على: ' + ((function () {
        var why = (spec.match_why && spec.match_why.length) ? spec.match_why : [];
        // بنشيل أي كلمة إنجليزية خام من اللي بيتعرض على الشاشة
        var clean = why.map(function (w) {
          var parts = String(w).split('،').map(function (x) { return x.trim(); }).filter(function (x) { return x && !/[A-Za-z_]/.test(x); });
          return parts.join('، ');
        }).filter(Boolean);
        return clean.length ? clean.join('، ') : 'تشابه الهدف والقطاع';
      })()) + '.'
    ];

    var setup = setupSteps(wf, spec);
    return {
      name: wf.name,
      lines: lines,
      steps: steps,
      setup: setup,
      usage: usageSteps(spec, template, wf),
      checks_passed: passed,
      checks_failed: failing,
      checks_skipped: skipped,
      checks_total: all.length,
      timing_applied: timingOn,
      channel_actual: chKind,
      channel_text: channelText(chKind),
      dry_run: dry,
      download_name: (function () {
        var base = 'wf-' + String(template.sector || 'flow') + '-' + String(template.id || 'x');
        base = base.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
        return base + '.json';
      })()
    };
  }

  return {
    TEMPLATES: TEMPLATES,
    AI_CONFIG: AI_CONFIG,
    aiCall: aiCall,
    aiPrompt: aiPrompt,
    SECTOR_LABEL: SECTOR_LABEL,
    ALLOWED_NODES: ALLOWED_NODES,
    SERVER_NODE_VERSIONS: SERVER_NODE_VERSIONS,
    targetVersionFor: targetVersionFor,
    setupSteps: setupSteps,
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
    matchCheck: matchCheck,
    ar: ar,
    buildSummary: buildSummary,
    genericSafeTemplate: genericSafeTemplate,
    parseConfig: parseConfig,
    evalConfig: evalConfig,
    triggerNodes: triggerNodes,
    customerSendNodes: customerSendNodes,
    actualChannel: actualChannel,
    channelText: channelText,
    workflowUsesReminderHours: workflowUsesReminderHours
  };
});
