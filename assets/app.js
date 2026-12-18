/* واجهة «قول المشكلة… تطلع ورك فلو» */
(function () {
  'use strict';
  var app = document.getElementById('app');
  var state = { text: '', facts: null, rank: [], questions: [], answers: {}, result: null, step: 1, selectedTemplateId: null };
  var DRAFT_KEY = 'wfgen_draft_v2';
  function saveDraft() { try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ text: state.text, answers: state.answers, selectedTemplateId: state.selectedTemplateId, step: state.step })); } catch (e) {} }
  function loadDraft() { try { var d = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null'); if (d && d.text) { state.text = d.text; state.answers = d.answers || {}; state.selectedTemplateId = d.selectedTemplateId || null; return true; } } catch (e) {} return false; }
  function clearDraft() { try { localStorage.removeItem(DRAFT_KEY); } catch (e) {} }

  var INTENT_LABEL = {
    reminder: 'تذكير', appointments: 'مواعيد', no_show: 'منع الغياب', collection: 'تحصيل',
    report: 'تقرير', owner_report: 'تقرير للمالك', stock: 'مخزون', expiry: 'صلاحية',
    reviews: 'تقييمات', complaint: 'شكاوى', winback: 'استرجاع عملاء', leads: 'متابعة عملاء',
    delivery: 'توصيل', late_orders: 'طلبات متأخرة', intake: 'استقبال طلبات', booking: 'حجز',
    reservations: 'حجوزات', campaign: 'حملة', renewal: 'تجديد عقود', documents: 'مستندات',
    attendance: 'حضور وغياب', certificates: 'شهادات', installments: 'أقساط', payments: 'دفعات',
    cod: 'دفع عند الاستلام', delivery_failed: 'محاولات تسليم فاشلة', waste: 'هالك',
    parts: 'قطع غيار', refill: 'روشتة متكررة', medication: 'دوا', missing: 'مستندات ناقصة',
    followup: 'متابعة', recall: 'تذكير بعد فترة', marketing: 'تسويق', dead_stock: 'مخزون راكد',
    unpaid: 'غير مدفوع', reschedule: 'إعادة جدولة', triage: 'فرز شكاوى', escalate: 'تصعيد',
    calls: 'قايمة مكالمات', capacity: 'سعة', kitchen: 'تذكرة مطبخ', units: 'وحدات',
    viewing: 'معاينات', reservation_expiry: 'انتهاء حجز', after_hours: 'خارج الدوام',
    inquiries: 'استفسارات', replies: 'ردود', orders: 'طلبات', payments_reminder: 'تذكير دفع',
    attendance_tracking: 'حضور', leads_followup: 'متابعة عملاء', 'data': 'بيانات'
  };
  var CHANNEL_LABEL = { whatsapp: 'واتساب', telegram: 'تيليجرام', email: 'إيميل', form: 'فورم' };
  var SOURCE_LABEL = { google_sheets: 'شيت جوجل', system: 'نظام (هيتصدّر لشيت)', paper: 'ورق (هيتنقل لشيت)', whatsapp_only: 'واتساب بس (هنعمل شيت)' };
  var STOP_LABEL = { paid: 'لما يدفع', confirmed: 'لما يأكد', cancelled: 'لما يلغي', already: 'اتبعتله قبل كده', attended: 'لما يحضر' };

  var EXAMPLES = [
    { label: 'عيادة: المرضى بينسوا المواعيد', text: 'عندي عيادة أسنان في سموحة، والمرضى بينسوا المواعيد ومش بيجو خالص. عايزة تذكير يتبعتلهم قبل الموعد بيوم على الواتساب.' },
    { label: 'صيدلية: أصناف قربت تنتهي', text: 'صيدلية عندي أصناف كتير قربت تنتهي صلاحيتها، ونواقص في الرفوف ومش عارفة أتابعها قبل ما تخلص' },
    { label: 'متجر: طلبات مش مدفوعة', text: 'محل ملابس، في طلبات كتير مش مدفوعة وعايزة أتابع الدفع على مراحل، وأوافق على الرسالة قبل ما تتبعت' }
  ];

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function el(html) { var d = document.createElement('div'); d.innerHTML = html; return d; }

  function setStep(n){state.step=n;document.body.dataset.step=String(n);window.scrollTo({top:0,behavior:'smooth'});}
  function resetAll(){state.text='';state.facts=null;state.rank=[];state.questions=[];state.answers={};state.result=null;state.selectedTemplateId=null;clearDraft();setStep(1);renderStep1();}
  function renderStep1() {
    document.body.dataset.step='1';
    app.innerHTML = '';
    var card = el(
      '<section class="card">' +
        '<div class="step-head"><span class="step-num">١</span><h2>احكي المشكلة بكلامك</h2></div>' +
        '<p class="muted" style="margin:0 0 12px">مش لازم تفاصيل تقنية. اكتب اللي بيحصل فعلًا، والأداة هتستخرج اللي معروف وتسألك بس عن الناقص.</p>' +
        '<label for="problem"><b>المشكلة</b></label><textarea id="problem" aria-describedby="problem-help problem-error" placeholder="مثال: عندي صيدلية، المرضى بيفضلوا ينسوا ميعاد الدوا، وبنسى أتابعهم...">' + esc(state.text) + '</textarea>' +
        '<div class="examples">' + EXAMPLES.map(function (e, i) { return '<button class="ex" data-ex="' + i + '">' + esc(e.label) + '</button>'; }).join('') + '</div>' +
        '<p id="problem-help" class="muted">اكتب نوع المكان والمشكلة ومين هيستلم الرسالة. التشغيل محتاج شيت جوجل.</p><p id="problem-error" class="error" role="alert" aria-live="polite"></p>' +
        '<div class="row" style="margin-top:16px"><button type="button" class="btn" id="go">افهم المشكلة</button>' +
        '<button type="button" class="btn ghost small" id="reset">ابدأ من جديد</button>' +
        '<span class="muted" style="font-size:13px">المسودة بتتحفظ على الجهاز ده بس</span></div>' +
      '</section>'
    );
    app.appendChild(card);
    var ta = card.querySelector('#problem');
    ta.addEventListener('input', function () { state.text = ta.value; saveDraft(); });
    card.querySelectorAll('[data-ex]').forEach(function (b) {
      b.addEventListener('click', function () { state.text = EXAMPLES[+b.dataset.ex].text; ta.value = state.text; saveDraft(); ta.focus(); });
    });
    card.querySelector('#reset').addEventListener('click', function () {
      resetAll();
    });
    card.querySelector('#go').addEventListener('click', function () {
      var err = card.querySelector('#problem-error');
      if (state.text.trim().length < 18) { err.textContent = 'اكتب جملة أوضح: نوع المكان + المشكلة + عايز إيه يحصل.'; ta.focus(); return; }
      var facts = WF.extractFacts(state.text);
      if (facts.quality && facts.quality.level === 'unclear') { err.textContent = 'الكلام مش واضح كفاية. ' + facts.quality.issues.join('، ') + '. جرّب مثال جاهز أو اكتب المشكلة بكلام بسيط.'; ta.focus(); return; }
      err.textContent = ''; analyze();
    });
  }

  function selectedTemplate() {
    var found = state.rank.filter(function (r) { return r.template.id === state.selectedTemplateId; })[0];
    return found ? found.template : (state.rank[0] && state.rank[0].template);
  }
  function refreshQuestions(keepAnswers) {
    var old = keepAnswers ? state.answers : {};
    state.questions = WF.buildQuestions(state.facts, selectedTemplate());
    state.answers = WF.defaultAnswers(state.questions);
    if (state.questions.known) Object.keys(state.questions.known).forEach(function (k) { state.answers[k] = state.questions.known[k]; });
    Object.keys(old).forEach(function (k) { if (old[k]) state.answers[k] = old[k]; });
  }
  function analyze() {
    state.facts = WF.extractFacts(state.text);
    state.rank = WF.rankTemplates(state.facts);
    if (!state.selectedTemplateId || !state.rank.slice(0, 3).some(function (r) { return r.template.id === state.selectedTemplateId; })) {
      state.selectedTemplateId = state.rank[0] && state.rank[0].template.id;
    }
    refreshQuestions(true);
    saveDraft(); setStep(2);
    renderStep2();
  }

  function knownChips() {
    var f = state.facts, chips = [];
    f.sectors.forEach(function (s) { chips.push('<span class="chip">قطاع: ' + esc(WF.SECTOR_LABEL[s]) + '</span>'); });
    f.intents.slice(0, 5).forEach(function (i) { chips.push('<span class="chip">هدف: ' + esc(INTENT_LABEL[i] || i) + '</span>'); });
    if (f.hours_before != null) chips.push('<span class="chip">قبل المعاد بـ ' + f.hours_before + ' ساعة</span>');
    if (f.channel) chips.push('<span class="chip">قناة: ' + esc(CHANNEL_LABEL[f.channel] || f.channel) + '</span>');
    if (f.data_source) chips.push('<span class="chip">بيانات: ' + esc(SOURCE_LABEL[f.data_source] || f.data_source) + '</span>');
    if (f.business_name) chips.push('<span class="chip">المكان: ' + esc(f.business_name) + '</span>');
    if (f.approval) chips.push('<span class="chip">موافقة بشرية</span>');
    if (!chips.length) chips.push('<span class="chip grey">لسه محتاجين نعرف الأساسيات</span>');
    return chips.join('');
  }

  function renderStep2() {
    document.body.dataset.step='2';
    app.innerHTML = '';
    var top = state.rank.slice(0, 3);
    var card1 = el(
      '<section class="card">' +
        '<div class="step-head"><span class="step-num">٢</span><h2>اللي فهمته من كلامك</h2></div>' +
        '<div class="chips">' + knownChips() + '</div>' +
        (state.facts.quality && state.facts.quality.level !== 'clear' ? '<div class="warnbox" role="status">محتاجين تفاصيل أكتر: ' + esc(state.facts.quality.issues.join('، ')) + '</div>' : '') +
        '<p class="muted" style="margin:14px 0 6px">اختار أنسب قالب من أقرب ٣:</p>' +
        '<div class="template-grid" role="radiogroup" aria-label="اختيار القالب">' + top.map(function (r, i) {
          var sel = r.template.id === state.selectedTemplateId;
          return '<button type="button" role="radio" aria-checked="' + sel + '" class="template-card' + (sel ? ' sel' : '') + '" data-template="' + esc(r.template.id) + '">' +
            '<b>' + (i === 0 ? 'الأقرب: ' : '') + esc(r.template.solution_ar) + '</b><span>' + esc(WF.SECTOR_LABEL[r.template.sector] || '') + ' · درجة المطابقة ' + r.score + '</span><small>' + esc((r.why || []).join(' · ')) + '</small></button>';
        }).join('') + '</div>' +
      '</section>'
    );
    app.appendChild(card1);
    card1.querySelectorAll('[data-template]').forEach(function (b) {
      b.addEventListener('click', function () { state.selectedTemplateId = b.dataset.template; refreshQuestions(true); saveDraft(); renderStep2(); });
    });

    var qHtml = state.questions.length
      ? state.questions.map(function (q) {
          return '<div class="q" data-q="' + esc(q.id) + '"><h3>' + esc(q.text) + '</h3><div class="opts">' +
            q.options.map(function (o) {
              var sel = state.answers[q.id] === o.value ? ' sel' : '';
              return '<button type="button" aria-pressed="' + (sel ? 'true' : 'false') + '" class="opt' + sel + '" data-qid="' + esc(q.id) + '" data-val="' + esc(o.value) + '">' +
                esc(o.label) + (o.def ? '<span class="def">مقترح</span>' : '') + '</button>';
            }).join('') + '</div></div>';
        }).join('')
      : '<p class="okbox">كل حاجة مهمة كانت واضحة من كلامك · مفيش أسئلة.</p>';

    var card2 = el(
      '<section class="card">' +
        '<div class="step-head"><span class="step-num">٣</span><h2>' +
          (state.questions.length ? 'اختاري وكمّلي (' + state.questions.length + ' سؤال)' : 'مفيش أسئلة') + '</h2></div>' +
        '<p class="muted" style="margin:0 0 6px">اختاري من الجاهز، والمقترح متعلم. القناة ومصدر البيانات باينين عشان تصححيهم.</p>' +
        qHtml +
        '<div class="row" style="margin-top:18px"><button type="button" class="btn" id="build">ركّب الورك فلو</button>' +
        '<button type="button" class="btn ghost small" id="back">عدّل المشكلة</button></div>' +
      '</section>'
    );
    app.appendChild(card2);

    card2.querySelectorAll('.opt').forEach(function (b) {
      b.addEventListener('click', function () {
        state.answers[b.dataset.qid] = b.dataset.val;
        var box = b.closest('.q');
        box.querySelectorAll('.opt').forEach(function (x) { x.classList.remove('sel'); x.setAttribute('aria-pressed', 'false'); });
        b.classList.add('sel'); b.setAttribute('aria-pressed', 'true'); saveDraft();
      });
    });
    card2.querySelector('#back').addEventListener('click', function () { setStep(1); renderStep1(); });
    card2.querySelector('#build').addEventListener('click', build);
  }

  function build() {
    state.result = WF.generate({ text: state.text, answers: state.answers, template_id: state.selectedTemplateId }); saveDraft();
    setStep(3);
    renderResult();
  }

  function statusCell(c) {
    if (c.status === 'pass') return '<span class="ok">✓ عدّى</span>';
    if (c.status === 'skipped') return '<span class="pill">اتخطى · مش لازم هنا</span>';
    return '<span class="bad">✗ فشل</span>';
  }

  function renderResult() {
    document.body.dataset.step='3';
    var r = state.result, s = r.summary, spec = r.spec;
    app.innerHTML = '';
    var head = el(
      '<section class="card" id="result-head">' +
        '<div class="row" style="justify-content:space-between;align-items:flex-start">' +
          '<div><h2 class="result-name">' + esc(s.name) + '</h2>' +
           '<div class="chips"><span class="chip">قالب: <bdi dir="ltr">' + esc(r.template.id) + '</bdi></span>' +
          '<span class="chip grey">' + esc(WF.SECTOR_LABEL[r.template.sector] || '') + '</span>' +
          '<span class="chip grey">ثقة ' + Math.round(spec.confidence * 100) + '٪</span>' +
          (r.fallbackUsed ? '<span class="chip grey">قالب آمن عام</span>' : '') + '</div></div>' +
          '<div class="row"><button type="button" class="btn" id="dl"' + (r.blockedDownload ? ' disabled aria-disabled="true"' : '') + '>نزّل ملف n8n</button>' +
          '<button type="button" class="btn ghost small" id="copy"' + (r.blockedDownload ? ' disabled aria-disabled="true"' : '') + '>انسخ JSON</button></div>' +
        '</div>' +
        (r.blockedDownload ? '<div class="warnbox" role="alert"><b>التنزيل متوقف لحد ما نوضّح:</b><br>' + esc((r.blockedReasons || []).join(' · ')) + '</div>' : '') +
        '<ul class="lines">' + s.lines.map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ul>' +
      '</section>'
    );
    app.appendChild(head);

    var stepsCard = el(
      '<section class="card" id="steps"><h2>إيه اللي هيحصل بالظبط</h2><ol class="steps-list">' +
        s.steps.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') +
      '</ol></section>'
    );
    app.appendChild(stepsCard);

    var setupList = s.setup || [];
    if (setupList.length) {
      var setupCard = el(
        '<section class="card" id="setup"><h2>طريقة التركيب والاستخدام (' + WF.arSteps(setupList.length) + ')</h2>' +
          '<ol class="steps-list">' + setupList.map(function (x) {
            return '<li><b>' + esc(x.title) + '</b><br><span class="muted">' + esc(x.where) + '</span><br>' + esc(x.what) + '</li>';
          }).join('') + '</ol>' +
          '<div class="okbox">نفس الطريقة مكتوبة جوه الورك فلو في ستيكي نوت «⚙️ التركيب والاستخدام»، والنودز اللي محتاجة ربط متوقفة (Disabled) لحد ما تربطيها — مش هتفتح بمثلث أحمر.</div>' +
        '</section>'
      );
      app.appendChild(setupCard);
    }

    var checksCard = el(
       '<section class="card" id="checks"><h2>الفحوص قبل التسليم (' + s.checks_total + ') · عدّى ' + s.checks_passed + ' · اتخطى ' + (s.checks_skipped || 0) + ' · فشل ' + s.checks_failed + '</h2>' +
        '<table><thead><tr><th>الفحص</th><th style="width:110px">النتيجة</th><th>التفاصيل</th></tr></thead><tbody>' +
        r.checks.map(function (c) {
          return '<tr><td>' + esc(c.name) + '</td><td>' + statusCell(c) + '</td><td class="muted">' + esc(c.detail) + '</td></tr>';
        }).join('') +
        '</tbody></table>' +
        (r.fixes.length ? '<div class="okbox">إصلاح تلقائي: ' + esc(r.fixes.map(function (f) { return f.action; }).join(' / ')) + '</div>' : '') +
        ((r.notes || []).length ? '<div class="okbox">' + esc(r.notes.join(' · ')) + '</div>' : '') +
        ((r.warnings || []).length ? '<div class="warnbox">' + esc(r.warnings.join(' · ')) + '</div>' : '') +
      '</section>'
    );
    app.appendChild(checksCard);

    var specCard = el(
      '<section class="card" id="spec"><h2>المواصفات اللي اتكتبت (بدل ما النموذج يكتب JSON)</h2>' +
        '<div class="kv">' +
           '<div>القالب</div><div><bdi dir="ltr">' + esc(r.template.id) + '</bdi> · ' + esc(r.template.solution_ar) + '</div>' +
          '<div>التشغيل</div><div>' + esc(spec.trigger.type === 'event' ? 'عند حدث' : (spec.trigger.every === 'hour' ? 'كل ساعة' : spec.trigger.every === 'week' ? 'أسبوعي' : 'يومي ' + spec.trigger.at)) + '</div>' +
           '<div>مصدر البيانات</div><div>' + esc(SOURCE_LABEL[spec.data_source] || spec.data_source) + ' · التشغيل على شيت جوجل. ' + esc(spec.data_source_note || '') + '</div>' +
          '<div>القناة</div><div>' + esc(spec.channel === 'owner_only' ? 'المالك بس (تيليجرام)' : 'واتساب للعميل + ملخص للمالك') + '</div>' +
          '<div>قبل المعاد</div><div>' + spec.timing.hours_before + ' ساعة</div>' +
          '<div>شروط التوقف</div><div>' + esc(spec.stop_conditions.map(function (x) { return STOP_LABEL[x] || x; }).join('، ')) + '</div>' +
          '<div>موافقة بشرية</div><div>' + (spec.needs_human_approval ? 'آه' : 'لأ') + '</div>' +
          '<div>المنطقة الزمنية</div><div>' + esc(spec.settings.timezone) + '</div>' +
        '</div>' +
        '<details><summary>كل المواصفات JSON</summary><pre>' + esc(JSON.stringify(spec, null, 2)) + '</pre></details>' +
        '<details><summary>اللي الكود غيّره في القالب (' + r.patches.length + ' تعديل)</summary>' +
          '<table><thead><tr><th>مكان</th><th>المفتاح</th><th>قبل</th><th>بعد</th></tr></thead><tbody>' +
          r.patches.map(function (p) {
            return '<tr><td>' + esc(p.where) + '</td><td class="mono">' + esc(p.key) + '</td><td class="mono">' + esc(p.from) + '</td><td class="mono">' + esc(p.to) + '</td></tr>';
          }).join('') + '</tbody></table></details>' +
        '<details><summary>ملف n8n الناتج</summary><pre>' + esc(JSON.stringify(r.workflow, null, 2).slice(0, 6000)) + '</pre></details>' +
      '</section>'
    );
    app.appendChild(specCard);

    var again = el('<div class="row" style="margin:6px 0 30px"><button type="button" class="btn ghost" id="edit-answers">عدّل الإجابات</button><button type="button" class="btn ghost" id="again">مشكلة تانية</button></div>');
    app.appendChild(again);
    again.querySelector('#edit-answers').addEventListener('click', function () { setStep(2); renderStep2(); });
    again.querySelector('#again').addEventListener('click', resetAll);

    head.querySelector('#dl').addEventListener('click', function () {
      var blob = new Blob([JSON.stringify(r.workflow, null, 2)], { type: 'application/json' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = s.download_name || 'workflow.json';
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
    });
    head.querySelector('#copy').addEventListener('click', function () {
      var txt = JSON.stringify(r.workflow, null, 2);
      if (navigator.clipboard) navigator.clipboard.writeText(txt);
      head.querySelector('#copy').textContent = 'اتنسخ ✓';
    });
  }

  function demo() {
    var p = new URLSearchParams(location.search);
    var d = p.get('demo');
    if (!d) return false;
    var map = {
      clinic: EXAMPLES[0].text,
      pharmacy: EXAMPLES[1].text,
      retail: EXAMPLES[2].text,
      realestate: 'مكتب عقارات، عندي عملاء محتملين كتير مش بعرف أتابعهم، ومحتاجة قايمة مكالمات كل يوم بالمهتم الجاد',
      shipping: 'شركة شحن، الأوردرات المتأخرة بتتحول لشكاوى قبل ما حد يلحقها، عايزة تنبيه وتصعيد عاجل'
    };
    state.text = map[d] || EXAMPLES[0].text;
    var step = p.get('step') || 'input';
    if (step === 'input') { renderStep1(); return true; }
    analyze();
    if (step === 'questions') return true;
    build();
    var target = p.get('scroll');
    if (target) {
      var node = document.getElementById(target);
      if (node) node.scrollIntoView({ block: 'start' });
    }
    return true;
  }

  function renderAiSettings() {
    var box = document.getElementById('ai-setup');
    if (!box) return;
    var input = box.querySelector('#ai-key');
    var status = box.querySelector('#ai-status');
    var btn = box.querySelector('#ai-save');
    function paint() {
      var k = '';
      try { k = localStorage.getItem('wfgen_gemini_key') || ''; } catch (e) { k = ''; }
      status.textContent = k
        ? '✓ في مفتاح محفوظ على الجهاز ده. ما تشاركيش الجهاز أو المفتاح مع حد.'
        : 'مفيش مفتاح · المحرّك شغال بالقواعد وده كافي لاختيار القالب';
    }
    var del = box.querySelector('#ai-delete');
    if (del) del.addEventListener('click', function () { try { localStorage.removeItem('wfgen_gemini_key'); } catch (e) {} input.value = ''; paint(); });
    btn.addEventListener('click', function () {
      var v = (input.value || '').trim();
      try { if (v) localStorage.setItem('wfgen_gemini_key', v); else localStorage.removeItem('wfgen_gemini_key'); } catch (e) {}
      input.value = '';
      paint();
    });
    paint();
  }

  renderAiSettings();
  loadDraft();
  if (!demo()) renderStep1();
  window.__state = state;
})();
