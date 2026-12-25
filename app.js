/* واجهة «قول المشكلة… تطلع ورك فلو» */
(function () {
  'use strict';
  var app = document.getElementById('app');
  var state = { text: '', facts: null, rank: [], questions: [], answers: {}, result: null, step: 1 };

  /* حفظ كلامك واختياراتك على جهازك بس (مش بيتبعت لأي حد) عشان ما تبدأيش من الأول لو قفلتي الصفحة */
  var LS_KEY = 'wf_state_v1';
  function persist() {
    try { localStorage.setItem(LS_KEY, JSON.stringify({ text: state.text, answers: state.answers || {}, t: Date.now() })); } catch (e) {}
  }
  function restore() {
    try {
      var v = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
      if (v && typeof v.text === 'string' && v.text.trim()) { state.text = v.text; state.savedText = v.text; state.savedAnswers = v.answers || null; state.restored = true; }
    } catch (e) {}
  }
  function forgetSaved() { try { localStorage.removeItem(LS_KEY); } catch (e) {} state.restored = false; state.savedAnswers = null; state.savedText = ''; }
  try { localStorage.removeItem('wfgen_gemini_key'); } catch (e) {} /* التطبيق ما بيطلبش مفتاح — بنمسح أي مفتاح قديم متخزن */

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
  var SOURCE_LABEL = { google_sheets: 'شيت جوجل', system: 'نظام', paper: 'ورق', whatsapp_only: 'واتساب بس' };
  var STOP_LABEL = { paid: 'لما يدفع', confirmed: 'لما يأكد', cancelled: 'لما يلغي', already: 'اتبعتله قبل كده', attended: 'لما يحضر' };

  var EXAMPLES = [
    { label: 'عيادة: المرضى بينسوا المواعيد', text: 'عندي عيادة أسنان في سموحة، والمرضى بينسوا المواعيد ومش بيجو خالص. عايز تذكير يتبعتلهم قبل الموعد بيوم على الواتساب.' },
    { label: 'صيدلية: أصناف قربت تنتهي', text: 'صيدلية عندي أصناف كتير قربت تنتهي صلاحيتها، ونواقص في الرفوف ومش عارفة أتابعها قبل ما تخلص' },
    { label: 'متجر: طلبات مش مدفوعة', text: 'محل ملابس، في طلبات كتير مش مدفوعة وعايزة أتابع الدفع على مراحل، وأوافق على الرسالة قبل ما تتبعت' }
  ];


  function normAr(x){return String(x||'').toLowerCase().replace(/[إأآ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي').replace(/\s+/g,' ');}
  function channelContradiction(text){
    var t=normAr(text);
    var neg=/(مش عايز|مش عاوزه|مش عايزه|بدون|بلاش|لا)\s+(واتساب|واتس)/.test(t)||/(واتساب|واتس)\s+(لا|مش)/.test(t);
    var pos=/(عايز|عاوزه|عايزه|ابعت|تبعت|يتبعت|رساله|تذكير)[^.!؟]{0,40}(واتساب|واتس)/.test(t)||/(واتساب|واتس)\s+(بس|فقط|للعملاء|للمرضى|للمرضي)/.test(t);
    return neg&&pos;
  }

  /* القنوات المتاحة فعلًا في القوالب: واتساب (رسالة للعميل) وتيليجرام (تنبيه للمالك). أي قناة تانية بنقولها صراحة قبل ما نولّد ملف. */
  var RE_WA=/(واتساب|واتس|whatsapp|وتساب)/g, RE_TG=/(تيليجرام|تلجرام|تليجرام|telegram)/g;
  var UNSUPPORTED=[
    {ar:'الإيميل',re:/(ايميل|اميل|بريد|e-?mail|gmail|جيميل)/g},
    {ar:'رسايل SMS',re:/(\bsms\b|رساله نصيه|رسايل نصيه|رسائل نصيه)/g},
    {ar:'سناب شات',re:/(سناب|snapchat)/g},
    {ar:'إنستجرام',re:/(انستجرام|انستا|instagram)/g},
    {ar:'فيسبوك / ماسنجر',re:/(فيسبوك|فيس بوك|ماسنجر|messenger|facebook)/g},
    {ar:'تيك توك',re:/(تيك توك|تيكتوك|tiktok)/g},
    {ar:'تويتر / X',re:/(تويتر|twitter)/g},
    {ar:'سلاك',re:/(سلاك|slack)/g},
    {ar:'فايبر',re:/(فايبر|viber)/g},
    {ar:'ديسكورد',re:/(ديسكورد|discord)/g},
    {ar:'مكالمة تليفون تلقائية',re:/(مكالمه تلقائيه|اتصال تلقائي|اتصال صوتي|مكالمات صوتيه)/g}
  ];
  /* هل كل ذكر للقناة منفي («مش عايز واتساب» / «من غير واتساب»)؟ بنبص على آخر كلمتين قبل اسم القناة وكلمة بعدها */
  function mentions(t,re){
    var pos=false,neg=false,m; re.lastIndex=0;
    while((m=re.exec(t))){
      var before=t.slice(Math.max(0,m.index-30),m.index);
      var cut=Math.max(before.lastIndexOf('.'),before.lastIndexOf('،'),before.lastIndexOf(','),before.lastIndexOf('\n'),before.lastIndexOf('؟'),before.lastIndexOf('!'));
      if(cut>-1)before=before.slice(cut+1);
      var after=t.slice(m.index+m[0].length,m.index+m[0].length+10);
      var isNeg=/(^|\s)(مش|بدون|بلاش|ماعدا|مفيش|لا تبعت|من غير)\s+(\S+\s+){0,2}$/.test(before)||/^\s*(لا|مش|ممنوع|مرفوض)(\s|$)/.test(after)||/(^|\s)من غير\s+(\S+\s+){0,1}$/.test(before);
      if(isNeg)neg=true;else pos=true;
    }
    return {pos:pos,neg:neg};
  }
  function channelGate(text){
    var t=normAr(text), wa=mentions(t,RE_WA), tg=mentions(t,RE_TG), bad=[];
    UNSUPPORTED.forEach(function(u){ if(mentions(t,u.re).pos)bad.push(u.ar); });
    var contra=channelContradiction(text)||(wa.pos&&wa.neg)||(tg.pos&&tg.neg);
    if(contra)return {kind:'contradiction',name:(tg.pos&&tg.neg&&!(wa.pos&&wa.neg))?'تيليجرام':'واتساب'};
    var supportedWanted=(wa.pos&&!wa.neg)||(tg.pos&&!tg.neg);
    if(bad.length&&!supportedWanted)return {kind:'unsupported',bad:bad,noWa:wa.neg};
    if(bad.length)return {kind:'partly',bad:bad};
    if(wa.neg&&!tg.pos)return {kind:'no_whatsapp'};
    return null;
  }
  function templateHasCustomer(t){
    if(!t)return false;
    if(t.sends_customer===false)return false;
    var nodes=(t.workflow&&t.workflow.nodes)||t.nodes||[];
    if(nodes.length)return nodes.some(function(n){return /whatsApp/i.test(n.type||'')||/واتساب|whatsapp/i.test(n.name||'')||/graph\.facebook\.com/i.test(JSON.stringify(n.parameters||{}));});
    return (t.channels||[]).indexOf('whatsApp')!==-1;
  }
  function renderValidation(title,msg,actions){
    setStep(2); app.innerHTML='';
    var card=el('<section class="card" id="validation"><div class="step-head"><span class="step-num">!</span><h2>'+esc(title)+'</h2></div><p>'+esc(msg)+'</p><div class="row" style="margin-top:16px"></div></section>');
    var row=card.querySelector('.row');
    (actions||[]).forEach(function(a){var b=document.createElement('button');b.className='btn'+(a.ghost?' ghost small':'');b.textContent=a.label;b.addEventListener('click',a.fn);row.appendChild(b);});
    app.appendChild(card);
  }
  function validateBeforeBuild(){
    var t=state.rank&&state.rank[0]&&state.rank[0].template;
    if(!state.facts||!state.answers)return null;
    var wantsWa=state.answers.channel==='whatsapp'||state.answers.channel==='whatsapp_owner'||state.facts.channel==='whatsapp';
    if(channelContradiction(state.text))return {title:'في تناقض في القناة',msg:'كتبتي إنك عايزة واتساب ومش عايزة واتساب في نفس الطلب. عدّلي الوصف واختاري قناة واحدة عشان ما نولّدش ملف غلط.',actions:[{label:'أعد كتابة المشكلة',fn:function(){state.step=1;renderStep1();}}]};
    if(wantsWa&&!templateHasCustomer(t))return {title:'القالب ده ما بيبعتش واتساب للعملاء',msg:'طلبك واتساب للعملاء، لكن أقرب قالب متاح بيبعت تنبيه تيليجرام للمالك بس ومفيهوش مسار واتساب للعميل. مش هنقول إنه مناسب ومش هنولّد ملف مضلل. تقدري تقبلي تيليجرام للمالك بس صراحة، أو تعدّلي الوصف.',actions:[
      {label:'أقبل تيليجرام للمالك بس',fn:function(){state.answers.channel='owner_only';state.facts.channel='telegram';state.acceptedOwnerOnly=true;build(true);}},
      {label:'أعد كتابة المشكلة',ghost:true,fn:function(){state.step=1;renderStep1();}}]};
    if(state.answers.approval==='yes'&&!templateHasCustomer(t))return {title:'الموافقة قبل الإرسال مش متاحة هنا',msg:'اخترتي موافقة بشرية قبل إرسال رسالة للعميل، لكن القالب ده مفيهوش إرسال للعميل أصلًا. اقفلي الموافقة أو عدّلي الوصف.',actions:[
      {label:'اقفلي الموافقة وكمّلي',fn:function(){state.answers.approval='no';build(true);}},
      {label:'عدّلي الاختيارات',ghost:true,fn:function(){state.editing=true;renderStep2();}}]};
    if(state.answers.success==='reply'&&!templateHasCustomer(t))return {title:'رد العميل مش متاح هنا',msg:'اخترتي نجاحه رد العميل، لكن القالب ده ما بيبعتش للعميل ولا بيستقبل رده. اختاري تقرير للمالك أو عدّلي الوصف.',actions:[
      {label:'خلي النجاح تقرير للمالك',fn:function(){state.answers.success='report';build(true);}},
      {label:'عدّلي الاختيارات',ghost:true,fn:function(){state.editing=true;renderStep2();}}]};
    return null;
  }
  function postProcessResult(r){
    if(!r||r.noMatch)return r;
    var spec=r.spec||{}, summary=r.summary||{}, wf=r.workflow||{nodes:[]};
    var requestedSource=state.answers.data_source||state.facts.data_source||spec.data_source;
    spec.data_source_requested=requestedSource;
    var tags=(r.template&&r.template.tags)||[];
    var stopRelevant=tags.some(function(x){return ['orders','payment','cod','delivery','booking','reservation','installments','collection','renewal','refund','appointments','reminder'].indexOf(x)!==-1;})||/دفع|حجز|موعد|طلب/.test(state.text);
    if(!stopRelevant){spec.stop_conditions=['already'];}
    else if(!/دفع|مدفوع|يسدد|سداد/.test(state.text)&&tags.indexOf('payment')===-1&&tags.indexOf('collection')===-1&&tags.indexOf('installments')===-1&&tags.indexOf('cod')===-1){spec.stop_conditions=(spec.stop_conditions||[]).filter(function(x){return x!=='paid';});}
    var nodes=wf.nodes||[]; var raw=JSON.stringify(wf);
    var hasWa=nodes.some(function(n){return /whatsApp/i.test(n.type||'')||/graph\.facebook\.com/i.test(JSON.stringify(n.parameters||{}));});
    var hasTg=nodes.some(function(n){return /telegram/i.test(n.type||'')||/api\.telegram\.org/i.test(JSON.stringify(n.parameters||{}));});
    var hasSheet=nodes.some(function(n){return /googleSheets/i.test(n.type||'');});
    var setup=(summary.setup||[]).filter(function(x){
      var z=(x.title+' '+x.where+' '+x.what);
      if(!hasWa&&/واتساب|WA_PHONE|whatsapp/i.test(z))return false;
      if(!hasTg&&/تيليجرام|telegram/i.test(z))return false;
      if(!hasSheet&&/شيت جوجل|google sheets/i.test(z))return false;
      return true;
    });
    var seen={}; setup=setup.filter(function(x){var k=x.title+'|'+x.where;if(seen[k])return false;seen[k]=1;return true;});
    function addStep(title,where,what){if(!setup.some(function(x){return x.title===title;}))setup.unshift({title:title,where:where,what:what});}
    if(requestedSource==='paper')addStep('انقلي بيانات الورق لشيت جوجل','شيت جوجل بتاعك','الملف بيقرأ من شيت جوجل، فانقلي بيانات الدفاتر للشيت الأول بنفس الأعمدة المطلوبة. من غير الخطوة دي الورك فلو مش هيلاقي بيانات.');
    if(requestedSource==='whatsapp_only')addStep('جهّزي شيت جوجل للبيانات','شيت جوجل بتاعك','اخترتي واتساب بس، لكن الملف محتاج شيت جوجل كمصدر بيانات منظم. حطي البيانات في الشيت الأول قبل التشغيل.');
    if(requestedSource==='system')addStep('اربطي النظام أو انقلي بياناته لشيت','النظام / شيت جوجل','الملف جاهز يقرأ من شيت جوجل. لو بياناتك في نظام، صدّريها أو اربطيها بالشيت الأول.');
    if(hasWa)addStep('ربط واتساب الأعمال','نودة إرسال واتساب','اربطي رقم واتساب الأعمال الرسمي وقالب رسالة معتمد من Meta، وجرّبي برقمك الأول.');
    if(hasTg)addStep('ربط بوت تيليجرام','نودة تيليجرام','اعملي بوت من BotFather، ابعتي له /start، وحطي التوكن ورقم المحادثة في أماكن PUT_TELEGRAM. ما تبعتيش التوكن في الشات.');
    if(hasSheet)addStep('ربط شيت جوجل','نودز شيت جوجل','اربطي حساب جوجل بتاع صاحب الشغل واختاري الشيت والتابات المطلوبة في كل نودة شيت.');
    setup.sort(function(a,b){var ap=/انقلي بيانات الورق|جهّزي شيت|اربطي النظام/.test(a.title)?0:1;var bp=/انقلي بيانات الورق|جهّزي شيت|اربطي النظام/.test(b.title)?0:1;return ap-bp;});
    summary.setup=setup;
    if(!stopRelevant){summary.lines=(summary.lines||[]).filter(function(l){return !/لما يدفع|لما يأكد/.test(l);});}
    var sticky=nodes.filter(function(n){return /stickyNote/i.test(n.type||'')&&/الإعداد/.test(n.name||'');})[0];
    if(sticky){
      var lines=['⚙️ الإعداد قبل أول تشغيل · '+ar(WF.arSteps(setup.length))];
      setup.forEach(function(x,i){lines.push((i+1)+') '+x.title+' ← '+x.where);lines.push('   '+x.what);});
      sticky.parameters=sticky.parameters||{};sticky.parameters.content=lines.join('\n');sticky.name='⚙️ الإعداد · '+ar(WF.arSteps(setup.length));
    }
    /* نفس الرقم في كل مكان: الملاحظات اللي طالعة من المحرك كانت بتعدّ قبل ما نحذف/نضيف خطوات */
    r.notes=(r.notes||[]).map(function(n){return /^قايمة الإعداد:/.test(n)?('قايمة الإعداد: '+ar(WF.arSteps(setup.length))+' · النودز اللي محتاجة ربط متوقفة لحد ما تتربط، وفي ستيكي نوت جوه الورك فلو فيه نفس الخطوات.'):n;});
    if(state.channelNote){summary.channel_note=state.channelNote;}
    summary.file_name=summary.download_name;
    r.summary=summary;r.spec=spec;return r;
  }

  function ar(x) { return String(x == null ? '' : x).replace(/[0-9]/g, function (c) { return '٠١٢٣٤٥٦٧٨٩'[+c]; }); }

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function el(html) { var d = document.createElement('div'); d.innerHTML = html; return d; }

  function setStep(n) {
    try { document.body.dataset.step = String(n); } catch (e) {}
    var nav = document.querySelector('.progress');
    if (!nav) return;
    [].forEach.call(nav.children, function (d) { d.classList.toggle('on', d.getAttribute('data-s') === String(n)); });
  }

  function renderStep1() {
    setStep(1);
    app.innerHTML = '';
    var card = el(
      '<section class="card">' +
        '<div class="step-head"><span class="step-num">١</span><h2>احكي المشكلة بكلامك</h2></div>' +
        '<p class="muted" style="margin:0 0 10px">اكتب اللي بيحصل في شغلك بكلامك العادي، وأنا أجهزلك الملف.</p>' +
        (state.restored ? '<p class="okbox" id="restored" style="margin:0 0 10px">رجّعتلك آخر وصف كتبتيه (متخزن على جهازك بس). <button type="button" class="btn ghost small" id="forget">امسحيه</button></p>' : '') +
        '<textarea id="problem" placeholder="مثال: عندي صيدلية، المرضى بيفضلوا ينسوا ميعاد الدوا، وبنسى أتابعهم...">' + esc(state.text) + '</textarea>' +
        '<div class="examples">' + EXAMPLES.map(function (e, i) { return '<button class="ex" data-ex="' + i + '">' + esc(e.label) + '</button>'; }).join('') + '</div>' +
        '<div id="problem-error" class="warnbox" role="alert" hidden></div><div class="row" style="margin-top:16px"><button class="btn" id="go">كمّل</button></div>' +
      '</section>'
    );
    app.appendChild(card);
    var ta = card.querySelector('#problem');
    ta.addEventListener('input', function () { state.text = ta.value; persist(); });
    var fg = card.querySelector('#forget');
    if (fg) fg.addEventListener('click', function () { forgetSaved(); state.text = ''; state.answers = {}; ta.value = ''; var r = card.querySelector('#restored'); if (r) r.remove(); });
    card.querySelectorAll('[data-ex]').forEach(function (b) {
      b.addEventListener('click', function () { state.text = EXAMPLES[+b.dataset.ex].text; ta.value = state.text; persist(); });
    });
    card.querySelector('#go').addEventListener('click', function () {
      if (!state.text.trim()) { var er=card.querySelector('#problem-error'); er.hidden=false; er.textContent='اكتبي المشكلة الأول بكلامك، أو اختاري مثال جاهز.'; ta.focus(); return; }
      state.demo = false;
      analyze();
    });
  }

  function backToStart() { state.step = 1; renderStep1(); }

  /* opts.override: 'whatsapp' | 'owner' — اختيارك بعد ما عرفتي إن القناة اللي طلبتيها مش متاحة */
  function analyze(opts) {
    opts = opts || {};
    state.channelNote = opts.note || '';
    var gate = opts.override ? null : channelGate(state.text);
    if (gate && gate.kind === 'contradiction') {
      renderValidation('في تناقض في القناة', 'كتبتي إنك عايزة ' + gate.name + ' ومش عايزة ' + gate.name + ' في نفس الطلب. عدّلي الوصف واختاري قناة واحدة عشان ما نولّدش ملف غلط.', [{ label: 'أعدّل الوصف', fn: backToStart }]);
      return;
    }
    if (gate && gate.kind === 'unsupported') {
      var names = gate.bad.join(' و');
      var acts = [];
      if (!gate.noWa) acts.push({ label: 'كمّلي بواتساب للعميل', fn: function () { analyze({ override: 'whatsapp', note: 'طلبتي ' + names + '، لكنها مش متاحة في القوالب. الملف ده بيبعت على واتساب بناءً على اختيارك. الإيميل والرسايل التانية لسه مش متاحة.' }); } });
      acts.push({ label: 'كمّلي بتيليجرام للمالك بس', fn: function () { analyze({ override: 'owner', note: 'طلبتي ' + names + '، لكنها مش متاحة في القوالب. الملف ده بيبعت تنبيه لتيليجرام المالك بس بناءً على اختيارك.' }); } });
      acts.push({ label: 'أعدّل الوصف', ghost: true, fn: backToStart });
      renderValidation('مفيش إرسال عن طريق: ' + names, 'القنوات اللي القوالب بتدعمها دلوقتي: واتساب (رسالة للعميل) وتيليجرام (تنبيه للمالك). ' + 'اللي طلبتيه (' + names + ') مش منهم، ومش هولّد ملف وأقولك إنه مناسب وهو مش كده. اختاري واحدة من المتاح أو عدّلي الوصف.', acts);
      return;
    }
    state.facts = WF.extractFacts(state.text);
    state.rank = WF.rankTemplates(state.facts);
    var m = WF.matchCheck(state.text);
    state.match = m;
    if (!m.ok) { state.noMatch = m; state.step = 15; renderNoMatch(); return; }
    state.noMatch = null;
    if (gate && gate.kind === 'partly') state.channelNote = 'طلبتي ' + gate.bad.join(' و') + '، لكنها مش متاحة في القوالب. الملف بيستخدم القنوات المتاحة بس (واتساب / تيليجرام).';
    if (['whatsapp', 'telegram'].indexOf(state.facts.channel) === -1) {
      var t0 = normAr(state.text);
      state.facts.channel = mentions(t0, RE_WA).pos ? 'whatsapp' : (mentions(t0, RE_TG).pos ? 'telegram' : null);
    }
    if (opts.override) state.facts.channel = opts.override === 'owner' ? 'telegram' : 'whatsapp';
    var top = state.rank[0] && state.rank[0].template;
    /* أي اختيار مش هيتطبق نقوله دلوقتي، قبل ما نولّد الملف */
    state.earlyNotes = [];
    if (state.facts.hours_before != null && top && !WF.workflowUsesReminderHours(top.workflow || { nodes: [] })) {
      state.earlyNotes.push('كتبتي إن التذكير قبل الموعد بـ ' + ar(state.facts.hours_before) + ' ساعة، لكن القالب ده مش بيدعم تحديد الساعات قبل الموعد، فالرقم ده مش هيتطبق وهيشتغل بتوقيته الأصلي.');
    }
    state.questions = WF.buildQuestions(state.facts, top);
    state.answers = Object.assign({}, state.questions.known || {}, WF.defaultAnswers(state.questions));
    if (opts.override) state.answers.channel = opts.override === 'owner' ? 'owner_only' : 'whatsapp_owner';
    /* لو كنتي اخترتي قبل كده على نفس الوصف، بنرجّع اختياراتك */
    if (state.savedAnswers && state.savedText === state.text) {
      state.questions.forEach(function (q) {
        var v = state.savedAnswers[q.id];
        if (v != null && q.options.some(function (o) { return o.value === v; }) && !(q.id === 'channel' && opts.override)) state.answers[q.id] = v;
      });
    }
    /* «من غير واتساب» والقالب الأقرب بيبعت للعميل: لازم موافقتك الصريحة قبل ما نكمّل بتيليجرام للمالك بس */
    if (gate && gate.kind === 'no_whatsapp' && templateHasCustomer(top)) {
      renderValidation('قلتي «من غير واتساب»', 'أقرب قالب لطلبك بيبعت رسالة للعميل على واتساب، وده اللي استبعدتيه. مفيش قالب بيبعت للعميل بقناة تانية. تقدري تقبلي تنبيه تيليجرام للمالك بس (من غير رسالة للعميل)، أو تعدّلي الوصف.', [
        { label: 'أقبل تيليجرام للمالك بس', fn: function () {
          state.facts.channel = 'telegram'; state.acceptedOwnerOnly = true;
          state.questions = WF.buildQuestions(state.facts, top);
          state.answers = Object.assign({}, state.questions.known || {}, WF.defaultAnswers(state.questions));
          state.answers.channel = 'owner_only';
          state.channelNote = 'قلتي «من غير واتساب»، فالملف بيبعت تنبيه تيليجرام لصاحب المكان بس، ومفيش رسالة للعميل.';
          state.step = 2; persist(); renderStep2();
        } },
        { label: 'أعدّل الوصف', ghost: true, fn: backToStart }]);
      return;
    }
    state.step = 2;
    persist();
    renderStep2();
  }

  function renderNoMatch() {
    setStep(2);
    var m = state.noMatch || { suggestions: [] };
    app.innerHTML = '';
    var sug = (m.suggestions || []).map(function (x) {
      return '<li><b>' + esc(x.name) + '</b>' + (x.problem_ar ? ' — ' + esc(x.problem_ar) : '') +
        '<br><span class="muted">' + esc((x.why || []).join('، ') || 'قرابة عامة بس') + '</span></li>';
    }).join('');
    var card = el(
      '<section class="card" id="nomatch">' +
        '<div class="step-head"><span class="step-num">!</span><h2>مفيش قالب مناسب للطلب ده</h2></div>' +
        '<p style="margin:0 0 10px">الطلب اللي كتبتيه مش قريب من أي قالب من القوالب المجرّبة، ومش هخمّن وأركّب لك حاجة مشابهة.</p>' +
        '<p class="muted" style="margin:0 0 6px">أقرب اقتراحات (للمراجعة بس — من غير تركيب ومن غير ملف تحميل):</p>' +
        (sug ? '<ul class="lines">' + sug + '</ul>' : '<p class="muted">مفيش اقتراح قريب حتى.</p>') +
        '<div class="okbox" style="margin-top:12px"><b>إزاي تكتبي الوصف عشان يتفهم؟</b><ol class="steps-list" style="margin:8px 0 0">' +
          '<li>اذكري نوع الشغل: ' + esc(sectorsList()) + '.</li>' +
          '<li>اكتبي المشكلة في جملة واحدة، مثال: «المرضى بينسوا المواعيد» أو «أصناف قربت تنتهي».</li>' +
          '<li>قولي مين هيستلم الرسالة (العميل ولا صاحب المكان) وعلى أنهي قناة: واتساب أو تيليجرام.</li></ol></div>' +
        '<p class="muted" style="margin:12px 0 6px">أو جرّبي مثال جاهز:</p><div class="examples">' + EXAMPLES.map(function (e, i) { return '<button class="ex" data-ex2="' + i + '">' + esc(e.label) + '</button>'; }).join('') + '</div>' +
        '<div class="row" style="margin-top:16px"><button class="btn" id="again2">أعد كتابة المشكلة</button></div>' +
      '</section>'
    );
    app.appendChild(card);
    card.querySelector('#again2').addEventListener('click', function () { state.step = 1; renderStep1(); });
    card.querySelectorAll('[data-ex2]').forEach(function (b) {
      b.addEventListener('click', function () { state.text = EXAMPLES[+b.dataset.ex2].text; persist(); state.step = 1; renderStep1(); });
    });
  }
  function sectorsList() {
    var seen = {}, out = [];
    (WF.TEMPLATES || []).forEach(function (t) { var l = WF.SECTOR_LABEL[t.sector]; if (l && !seen[l]) { seen[l] = 1; out.push(l); } });
    return out.length ? out.join('، ') : 'عيادة، صيدلية، كوافير…';
  }

  function knownChips() {
    var f = state.facts, chips = [];
    f.sectors.forEach(function (s) { chips.push('<span class="chip">نوع الشغل: ' + esc(WF.SECTOR_LABEL[s]) + '</span>'); });
    f.intents.slice(0, 5).forEach(function (i) {
      chips.push('<span class="chip">' + esc(INTENT_LABEL[i] || i) + '</span>');
    });
    if (f.hours_before != null && state.rank[0] && WF.workflowUsesReminderHours((state.rank[0].template || {}).workflow || { nodes: [] })) chips.push('<span class="chip">قبل المعاد بـ ' + ar(f.hours_before) + ' ساعة</span>');
    if (f.channel === 'whatsapp' || f.channel === 'telegram') chips.push('<span class="chip">الرسايل تروح في: ' + esc(CHANNEL_LABEL[f.channel]) + '</span>');
    if (f.data_source) chips.push('<span class="chip">البيانات في: ' + esc(SOURCE_LABEL[f.data_source] || f.data_source) + '</span>');
    if (f.business_name) chips.push('<span class="chip">المكان: ' + esc(f.business_name) + '</span>');
    if (f.approval) chips.push('<span class="chip">موافقة بشرية</span>');
    if (!chips.length) chips.push('<span class="chip grey">لسه محتاجين نعرف الأساسيات</span>');
    return chips.join('');
  }

  function renderStep2() {
    setStep(2);
    app.innerHTML = '';
    var qHtml = state.questions.length
      ? state.questions.map(function (q) {
          return '<div class="q" data-q="' + esc(q.id) + '"><h3>' + esc(q.text) + '</h3><div class="opts">' +
            q.options.map(function (o) {
              var sel = state.answers[q.id] === o.value ? ' sel' : '';
              return '<button class="opt' + sel + '" data-qid="' + esc(q.id) + '" data-val="' + esc(o.value) + '">' +
                esc(o.label) + (o.def ? ' <span class="def">الأنسب</span>' : '') + '</button>';
            }).join('') + '</div></div>';
        }).join('')
      : '';
    var card = el(
      '<section class="card">' +
        '<div class="step-head"><span class="step-num">٢</span><h2>فهمت كده</h2></div>' +
        '<div class="chips">' + knownChips() + '</div>' +
        ((state.earlyNotes || []).concat(state.channelNote ? [state.channelNote] : []).map(function (n) { return '<div class="warnbox" style="margin-top:10px">' + esc(n) + '</div>'; }).join('')) +
        (qHtml
          ? '<details class="more"'+(state.editing?' open':'')+'><summary>في ' + ar(state.questions.length) + ' حاجات محتاجة توضيح — افتحها لو عايز تعدّل</summary>' +
              '<p class="muted" style="margin:8px 0 6px">كل سؤال فيه اختيار «الأنسب». لو سيبتيها زي ما هي، هستخدم الأنسب.</p>' + qHtml + '</details>'
          : '<p class="okbox" style="margin-top:12px">كل حاجة مهمة كانت واضحة من كلامك.</p>') +
        '<div class="row" style="margin-top:16px"><button class="btn" id="build">كمّل — جهّز الملف</button>' +
        '<button class="btn ghost small" id="back">رجوع</button></div>' +
      '</section>'
    );
    app.appendChild(card);
    card.querySelectorAll('.opt').forEach(function (b) {
      b.addEventListener('click', function () {
        state.answers[b.dataset.qid] = b.dataset.val;
        state.savedAnswers = state.answers; state.savedText = state.text; persist();
        var box = b.closest('.q');
        box.querySelectorAll('.opt').forEach(function (x) { x.classList.remove('sel'); });
        b.classList.add('sel');
      });
    });
    card.querySelector('#back').addEventListener('click', function () { state.step = 1; renderStep1(); });
    card.querySelector('#build').addEventListener('click', build);
  }

  function build(skipValidation) {
    if(!skipValidation){var v=validateBeforeBuild();if(v){renderValidation(v.title,v.msg,v.actions);return;}}
    state.savedAnswers = state.answers; state.savedText = state.text; persist();
    state.result = postProcessResult(WF.generate({ text: state.text, answers: state.answers }));
    if (state.result.noMatch) { state.noMatch = state.result; state.step = 15; renderNoMatch(); return; }
    state.step = 3;
    renderResult();
  }

  function statusCell(c) {
    if (c.skipped || c.status === 'skipped') return '<span class="pill">متخطي</span>';
    if (c.status === 'pass') return '<span class="ok">✓ عدّى</span>';
    return '<span class="bad">✗ فشل</span>';
  }

  function renderResult() {
    setStep(3);
    var r = state.result, s = r.summary, spec = r.spec;
    app.innerHTML = '';
    var head = el(
      '<section class="card" id="result-head">' +
        '<p class="nextline">خلصت. اللي عملته في سطر: ' + esc(r.template.solution_ar || s.name) +
          ' — الملف جاهز تنزّليه، وناقص ' + ar(WF.arSteps((s.setup || []).length)) + ' إعداد بس قبل ما يشتغل (تحت).</p>' +
        '<div class="row" style="justify-content:space-between;align-items:flex-start">' +
          '<div><h2 class="result-name">' + esc(s.name) + '</h2>' +
          '<div class="chips"><span class="chip">القالب: ' + esc(r.template.name) + '</span>' +
          '<span class="chip grey">' + esc(WF.SECTOR_LABEL[r.template.sector] || '') + '</span>' +
          '<span class="chip ' + (spec.confidence < 0.65 ? 'warn' : '') + '">' + (s.channel_note ? 'راجعي ملاحظة القناة' : (spec.confidence < 0.65 ? 'مش متأكد قوي من الاختيار' : 'مناسب لطلبك')) + '</span>' +
          (r.fallbackUsed ? '<span class="chip grey">قالب آمن عام</span>' : '') +
          (state.demo ? '<span class="chip demo">وضع تجربة · بيانات وهمية</span>' : '') + '</div></div>' +
          '<div><div class="row"><button class="btn" id="dl">نزّل الملف</button>' +
          '<button class="btn ghost small" id="copy">انسخ الملف</button></div>' +
          '<p class="muted" style="margin:6px 0 0;font-size:13px">اسم الملف: <bdi dir="ltr" class="mono" id="fname">' + esc(s.download_name || 'workflow.json') + '</bdi></p></div>' +
        '</div>' +
        '<ul class="lines">' + s.lines.map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ul>' +
        (s.channel_note ? '<div style="margin-top:12px;padding:12px 14px;border-radius:12px;background:#3a2a12;border:1px solid #8a6a2a;color:#ffe0a3;font-size:14px;line-height:1.7"><b>ملاحظة مهمة عن قناة الرسايل:</b> ' + esc(s.channel_note) + '</div>' : '') +
      '</section>'
    );
    app.appendChild(head);

    var stepsCard = el(
      '<details class="card" id="steps"><summary>إيه اللي هيحصل؟ (خطوات الورك فلو)</summary><ol class="steps-list">' +
        s.steps.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') +
      '</ol></details>'
    );
    app.appendChild(stepsCard);

    var setupList = s.setup || [];
    if (setupList.length) {
      var setupCard = el(
        '<details class="card" id="setup"><summary>إزاي تشغّليها؟ (' + ar(WF.arSteps(setupList.length)) + ')</summary>' +
          '<p class="muted">الخطوة صفر: نزّلي الملف <bdi dir="ltr" class="mono">' + esc(s.download_name || 'workflow.json') + '</bdi> واستورديه في n8n (Import from file).</p>' +
          '<ol class="steps-list">' + setupList.map(function (x) {
            return '<li><b>' + esc(x.title) + '</b><br><span class="muted">' + esc(x.where) + '</span><br>' + esc(x.what) + '</li>';
          }).join('') + '</ol>' +
          '<div class="okbox">نفس القايمة مكتوبة جوه الورك فلو في ستيكي نوت «⚙️ الإعداد». ولو أي حساب مش مربوط، الورك فلو بيكمل ببيانات تجربة والنتيجة بتظهر في نود «📤 النتيجة».</div>' +
        '</details>'
      );
      app.appendChild(setupCard);
    }

    var usage = s.usage || [];
    if (usage.length) {
      var usageCard = el(
        '<details class="card" id="usage"><summary>إزاي تستخدميها بعد كده؟</summary>' +
          '<p class="muted">أربع حاجات بس: تحط الملف في n8n، تجربيها برقمك، تفعّليها، وبعدها تعرف تراقبيها.</p>' +
          usage.map(function (b) {
            return '<div class="usage-block"><h3>' + esc(b.title) + '</h3><ol class="steps-list">' +
              b.lines.map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') +
              '</ol></div>';
          }).join('') +
        '</details>'
      );
      app.appendChild(usageCard);
    }

    var moneyCard = el(
      '<details class="card" id="money"><summary>تقدير التوفير الشهري</summary>' +
        '<p class="muted">حساب تقديري بس — بيتغير على حسب شغلك.</p>' +
        '<div class="row"><label>عدد الحالات في الشهر<br><input id="m-count" type="number" min="0" step="1" value="100"></label>' +
        '<label>قيمة الحالة الواحدة (ج.م)<br><input id="m-value" type="number" min="0" step="10" value="150"></label>' +
        '<label>نسبة الحالات اللي بتتدارك (٪)<br><input id="m-rate" type="number" min="0" max="100" step="5" value="30"></label></div>' +
        '<div class="money-out" id="m-out"></div>' +
        '<div class="muted" style="font-size:12px">الرقم تقديري: عدد الحالات × قيمة الحالة × نسبة التدارك. مش وعد بنتيجة.</div>' +
      '</details>'
    );
    app.appendChild(moneyCard);
    (function () {
      var ci = moneyCard.querySelector('#m-count'), vi = moneyCard.querySelector('#m-value'), ri = moneyCard.querySelector('#m-rate'), out = moneyCard.querySelector('#m-out');
      function calc() {
        var c = Math.max(0, Number(ci.value) || 0), v = Math.max(0, Number(vi.value) || 0), r = Math.min(100, Math.max(0, Number(ri.value) || 0));
        var save = Math.round(c * v * r / 100);
        var hrs = Math.round(c * 4 / 60);
        var adj=(Number(ri.value)>100||Number(ri.value)<0||Number(ci.value)<0||Number(vi.value)<0)?' <span class="warn">اتعدّل رقم بره الحد المسموح عشان الحساب يبقى صحيح.</span>':'';
        out.innerHTML = '<b>' + ar(save.toLocaleString('en-US')) + ' ج.م</b> توفير شهري تقديري · وحوالي <b>' + ar(hrs) + ' ساعة</b> متابعة يدوية أقل' + adj;
      }
      [ci, vi, ri].forEach(function (x) { x.addEventListener('input', calc); });
      calc();
    })();

    var allChecks=r.checks.concat([{status:r.dryRun&&r.dryRun.status==='ok'?'pass':(r.dryRun&&r.dryRun.status==='skipped'?'skipped':'fail'),skipped:r.dryRun&&r.dryRun.status==='skipped'}]);
    var passCount=allChecks.filter(function(c){return c.status==='pass'&&!c.skipped;}).length;
    var skipCount=allChecks.filter(function(c){return c.skipped||c.status==='skipped';}).length;
    var failCount=allChecks.filter(function(c){return c.status==='fail';}).length;
    var checksCard = el(
      '<section class="card" id="checks"><h2>فحوص ملف n8n: عدّى ' + ar(passCount) + ' من ' + ar(allChecks.length) + (skipCount?' · متخطي '+ar(skipCount):'') + (failCount?' · فشل '+ar(failCount):'') + '</h2>' +
        '<p class="muted" style="margin:0 0 8px">الفحوص دي بتتأكد إن الملف سليم ومترابط ومفيهوش مفاتيح مخترعة. مش بتقول إن القالب مناسب لطلبك — المطابقة اتبنت على: ' + esc((spec.match_why || []).join('، ') || 'تشابه الهدف والقطاع') + '.</p>' +
        '<table><thead><tr><th>الفحص</th><th style="width:110px">النتيجة</th><th>التفاصيل</th></tr></thead><tbody>' +
        r.checks.map(function (c) {
          return '<tr><td>' + esc(c.name) + '</td><td>' + statusCell(c) + '</td><td class="muted">' + esc(c.detail) + '</td></tr>';
        }).join('') +
        '<tr><td>تجربة على صفوف وهمية</td><td>' + (r.dryRun.status === 'ok' ? '<span class="ok">✓ اشتغل</span>' : (r.dryRun.status === 'skipped' ? '<span class="pill">متخطي</span>' : '<span class="bad">✗ فشل</span>')) +
        '</td><td class="muted">' + esc((r.dryRun.notes || []).join(' · ') || ('طلع ' + ar(r.dryRun.produced) + ' رسالة من صفوف وهمية')) + '</td></tr>' +
        '</tbody></table>' +
        (r.fixes.length ? '<div class="okbox">إصلاح تلقائي: ' + esc(r.fixes.map(function (f) { return f.action; }).join(' / ')) + '</div>' : '') +
        ((r.notes || []).length ? '<div class="okbox">' + esc(r.notes.join(' · ')) + '</div>' : '') +
        ((r.warnings || []).length ? '<div class="warnbox">' + esc(r.warnings.join(' · ')) + '</div>' : '') +
      '</section>'
    );
    app.appendChild(checksCard);

    var specCard = el(
      '<section class="card" id="spec"><h2>المواصفات اللي اتكتبت</h2>' +
        '<div class="kv">' +
          '<div>القالب</div><div>' + esc(r.template.solution_ar) + ' · ' + esc(WF.SECTOR_LABEL[r.template.sector] || '') + '</div>' +
          '<div>التشغيل</div><div>' + esc(spec.trigger.type === 'event' ? 'عند حدث' : (spec.trigger.every === 'hour' ? 'كل ساعة' : spec.trigger.every === 'week' ? 'أسبوعي' : 'يومي الساعة ' + ar(spec.trigger.at))) + '</div>' +
          '<div>مصدر البيانات</div><div>' + esc((SOURCE_LABEL[spec.data_source_requested] || SOURCE_LABEL[spec.data_source] || spec.data_source) + (spec.data_source_requested && spec.data_source_requested!=='google_sheets' ? ' → يتنقل لشيت جوجل قبل التشغيل' : '')) + '</div>' +
          '<div>القناة (حسب الملف فعلًا)</div><div>' + esc(s.channel_text || (spec.channel === 'owner_only' ? 'المالك بس (تيليجرام)' : 'واتساب للعميل + ملخص للمالك')) + '</div>' +
          (s.timing_applied ? '<div>قبل المعاد</div><div>' + ar(spec.timing.hours_before) + ' ساعة</div>' : '') +
          '<div>شروط التوقف</div><div>' + esc(spec.stop_conditions.map(function (x) { return STOP_LABEL[x] || x; }).join('، ')) + '</div>' +
          '<div>موافقة بشرية</div><div>' + (spec.needs_human_approval ? 'آه' : 'لأ') + '</div>' +
          '<div>المنطقة الزمنية</div><div>توقيت القاهرة</div>' +
        '</div>' +
        '<details><summary>كل المواصفات (بصيغة تقنية)</summary><pre>' + esc(JSON.stringify(spec, null, 2)) + '</pre></details>' +
        '<details><summary>اللي الكود غيّره في القالب (' + ar(r.patches.length) + ' تعديل)</summary>' +
          '<table><thead><tr><th>مكان</th><th>المفتاح</th><th>قبل</th><th>بعد</th></tr></thead><tbody>' +
          r.patches.map(function (p) {
            return '<tr><td>' + esc(p.where) + '</td><td class="mono">' + esc(p.key) + '</td><td class="mono">' + esc(p.from) + '</td><td class="mono">' + esc(p.to) + '</td></tr>';
          }).join('') + '</tbody></table></details>' +
        '<details><summary>ملف n8n الناتج (تقني)</summary><pre>' + esc(JSON.stringify(r.workflow, null, 2).slice(0, 6000)) + '</pre></details>' +
      '</section>'
    );
    app.appendChild(specCard);

    var again = el('<div class="row" style="margin:6px 0 30px"><button class="btn" id="edit-choices">عدّلي اختياراتي</button><button class="btn ghost" id="again">مشكلة تانية</button></div>');
    app.appendChild(again);
    again.querySelector('#edit-choices').addEventListener('click', function () { state.editing=true; state.step=2; renderStep2(); });
    again.querySelector('#again').addEventListener('click', function () { state.step = 1; state.result = null; renderStep1(); });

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
      shipping: 'شركة شحن، الأوردرات المتأخرة بتتحول لشكاوى قبل ما حد يلحقها، عايز تنبيه وتصعيد عاجل'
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

  var cnt = document.getElementById('tpl-count');
  if (cnt && window.WF && WF.TEMPLATES) cnt.textContent = ar(WF.TEMPLATES.length);

  restore();
  if (!demo()) renderStep1();
  window.__state = state; window.__wfFix={channelContradiction:channelContradiction,templateHasCustomer:templateHasCustomer,postProcessResult:postProcessResult,validateBeforeBuild:validateBeforeBuild};
})();

/* ===== أداة «صياد العملاء» — بتساعد مروة توصل للعملاء، من غير ما تبعت أي رسالة بنفسها ===== */
(function () {
  'use strict';

  var SECTORS = {
    pharmacy: { label: 'صيدلية', search: 'صيدلية', problem: 'عميل الدوا المزمن بينسى ميعاد إعادة الصرف', offer: 'نظام يبعت تذكير واتساب لعميل الدوا المزمن قبل ما دواه يخلص، والعميل يرد تأكيد أو تأجيل والحالة تتسجل لوحدها، وينبهك بالأصناف اللي قربت تخلص أو صلاحيتها قربت تنتهي', price: 2000, monthly: 250 },
    salon: { label: 'كوافير / صالون', search: 'صالون كوافير', problem: 'العميلة بتحجز وتنسى المعاد أو ما تجيش', offer: 'نظام يبعت تذكير واتساب قبل المعاد بيوم وقبلها بساعتين، والعميلة ترد تأكيد أو إلغاء، ويرجع العميلة الغايبة من فترة برسالة لطيفة', price: 2000, monthly: 250 },
    gym: { label: 'جيم', search: 'جيم', problem: 'اشتراك العضو بيخلص وما بيجددش', offer: 'نظام يبعت تذكير واتساب قبل نهاية الاشتراك بأسبوع وقبلها بيومين، والعضو يرد هيجدد أو مش دلوقتي، ويتابع العضو الغايب', price: 2000, monthly: 250 },
    clinic: { label: 'عيادة', search: 'عيادة', problem: 'المريض بينسى المعاد ومش بييجي', offer: 'نظام يبعت تذكير واتساب قبل الموعد بيوم وقبلها بساعتين، والمريض يرد تأكيد أو إلغاء والحالة تتسجل لوحدها، ويوصلك ملخص بالمواعيد', price: 2000, monthly: 250 },
    supermarket: { label: 'سوبر ماركت', search: 'سوبر ماركت', problem: 'طلبات واتساب بتتلخبط وتضيع', offer: 'نظام يستقبل طلب العميل على واتساب ويسجله برقم طلب، ويبعت للعميل تأكيد برقمه وحالة طلبه، وينبهك الصبح بالأصناف اللي قربت تخلص', price: 2000, monthly: 250 }
  };

  /* القطاعات اللي اتضافت (v11): بتعرض تقرير تيليجرام بس، لأن واتساب مالوش حل جاهز ليها هنا */
  [['restaurant', 'مطعم'], ['cafe', 'كافيه'], ['hotel', 'فندق'], ['school', 'مدرسة'], ['nursery', 'حضانة'], ['travel', 'شركة سياحة'], ['events', 'تنظيم مؤتمرات'], ['union', 'نقابة / جمعية'], ['pharma', 'شركة أدوية', 'شركة توزيع أدوية']]
    .forEach(function (x) { SECTORS[x[0]] = { label: x[1], search: x[2] || x[1] }; });

  /* تقرير تيليجرام لكل قطاع — sol لازم يكون اسم حل موجود فعلًا. sheet: اللي صاحب المكان بيسجّله. ready: ليه شيت عرض متجرّب على السيرفر */
  var REPORTS = {
    pharmacy: { problem: 'أدوية صلاحيتها بتخلص على الرف من غير ما حد ياخد باله', report: 'الأدوية المنتهية واللي باقي لها ٣ شهور أو أقل وقيمتها بالجنيه', sheet: 'الأصناف وتاريخ الانتهاء والكمية', sol: 'صيدليات 01 — أدوية صلاحيتها قربت', more: 'صيدليات 02 — أدوية قرب تخلص', ready: true },
    salon: { problem: 'مواعيد بتيجي وصاحبتها ما أكدتش فالكرسي يفضى', report: 'مواعيد النهاردة وبكرة وبعده اللي لسه ما اتأكدتش', sheet: 'المواعيد وحالة التأكيد، برمز العميلة من غير اسمها', sol: 'كوافير 01 — مواعيد من غير تأكيد', more: 'كوافير 03 — مواد قرب تخلص' },
    gym: { problem: 'اشتراك العضو بيخلص ومحدش كلمه يجدد', report: 'الأعضاء اللي اشتراكهم هيخلص خلال أسبوع وباقي لكل واحد كام يوم', sheet: 'رمز العضو وتاريخ انتهاء الاشتراك وحالته، من غير أسماء', sol: 'جيم 01 — تجديد الاشتراكات', more: 'جيم 02 — الدفعات المتأخرة', ready: true },
    clinic: { problem: 'مواعيد قريبة ومحدش أكّد إن المريض جاي، فالمعاد يفضى', report: 'مواعيد النهاردة وبكرة وبعده اللي لسه ما اتأكدتش', sheet: 'المواعيد وحالة التأكيد، برمز المريض من غير اسمه ولا تشخيصه', sol: 'عيادات 01 — مواعيد من غير تأكيد', more: 'عيادات 04 — متابعة فات ميعادها' },
    supermarket: { problem: 'صنف مطلوب بيخلص من الرف قبل ما حد يطلبه', report: 'الأصناف اللي قربت تخلص ومحتاجة تتطلب', sheet: 'الأصناف والكمية ومتوسط البيع اليومي', sol: 'سوبر ماركت 01 — قرب نفاد من الرف', more: 'سوبر ماركت 02 — صلاحية قربت تخلص' },
    restaurant: { problem: 'خامة أساسية بتخلص في وسط الشغل', report: 'الخامات اللي قربت تخلص وتكلفة شرائها التقديرية', sheet: 'الخامات والكمية وحد الطلب', sol: 'مطاعم 02 — أصناف قرب تخلص', more: 'مطاعم 06 — فواتير موردين متأخرة' },
    cafe: { problem: 'البن أو اللبن بيخلص في وقت الزحمة', report: 'الأصناف اللي قربت تخلص وتكلفة شرائها التقديرية', sheet: 'الأصناف والكمية وحد الطلب', sol: 'كافيه 02 — أصناف قرب تخلص', more: 'كافيه 06 — فواتير موردين متأخرة', ready: true },
    hotel: { problem: 'حجز وصوله قرب ولسه ما اتأكدش، والغرفة ممكن تفضى', report: 'الحجوزات اللي وصولها خلال يومين ولسه غير مؤكدة', sheet: 'رقم الحجز وتاريخ الوصول وحالة التأكيد، من غير أسماء الضيوف', sol: 'فنادق 01 — حجوزات بدون تأكيد', more: 'فنادق 02 — عربون ودفعات متأخرة' },
    school: { problem: 'مصاريف بتتأخر ومحدش بيتابعها في وقتها', report: 'الرسوم اللي عدت ميعاد سدادها، برمز الطالب', sheet: 'رمز الطالب والمبلغ وتاريخ الاستحقاق، من غير أسماء', sol: 'مدارس 02 — رسوم متأخرة', more: 'مدارس 01 — غياب متكرر' },
    nursery: { problem: 'رسوم شهرية بتتأخر ومحدش بيتابعها في وقتها', report: 'الرسوم اللي عدت ميعاد سدادها، برمز الطفل', sheet: 'رمز الطفل والمبلغ وتاريخ الاستحقاق، من غير أسماء', sol: 'حضانات 02 — رسوم متأخرة', more: 'حضانات 04 — مستلزمات قرب تخلص' },
    travel: { problem: 'أقساط رحلات بتتأخر لحد قرب ميعاد السفر', report: 'الأقساط المتأخرة وإجماليها', sheet: 'رقم الحجز والمبلغ وتاريخ الاستحقاق، من غير أسماء أو بيانات جوازات', sol: 'سياحة 02 — دفعات تقسيط متأخرة', more: 'سياحة 08 — رحلات قرب موعدها بدون متابعة' },
    events: { problem: 'ناس سجلت في المؤتمر ومحدش عارف هتحضر ولا لأ', report: 'المسجلين اللي لسه حضورهم مش مؤكد', sheet: 'رمز المسجل ونوع المشاركة وحالة التأكيد', sol: 'مؤتمرات 01 — تسجيل حضور غير مؤكد', more: 'مؤتمرات 04 — بنود فوق الميزانية' },
    union: { problem: 'عضويات بتنتهي ومحدش فكّر أصحابها يجددوا', report: 'العضويات اللي بتنتهي خلال ٣٠ يوم', sheet: 'رقم العضوية وتاريخ الانتهاء، من غير أسماء', sol: 'نقابات 02 — تجديد عضوية قرب ينتهي', more: 'نقابات 01 — اشتراكات عضوية متأخرة' },
    pharma: { problem: 'فواتير صيدليات بتعدي مدة السداد ومحدش بيتابعها', report: 'الفواتير اللي عدت مدة السداد وإجمالي المبلغ', sheet: 'رقم الفاتورة وتاريخ الإصدار والمبلغ', sol: 'أدوية 06 — تحصيل فواتير متأخرة', more: 'أدوية 01 — صلاحية الدفعات' }
  };
  var TG_DEFAULT = 750;
  /* نوع الخدمة: tg = تقرير يومي على تيليجرام، wa = تذكير واتساب. لو المطلوب مش موجود في القطاع بيرجع للموجود */
  function services(key) { var o = []; if (REPORTS[key]) o.push('tg'); if (sectorOf(key).offer) o.push('wa'); return o; }
  function serviceOf(key, svc) { var o = services(key); return o.indexOf(svc) !== -1 ? svc : o[0]; }
  function tgPrice(key, tg) { var p = tg && tg[key]; return { price: p && p.price != null ? p.price : TG_DEFAULT, monthly: p && p.monthly ? p.monthly : 0 }; }
  function tgPriceText(p) { return p.price + ' جنيه تركيب مرة واحدة' + (p.monthly ? ' و' + p.monthly + ' جنيه شهريًا متابعة' : ' ومن غير اشتراك شهري'); }

  function sectorOf(key) { return SECTORS[key] || SECTORS.pharmacy; }

  function searchLinks(sectorKey, area) {
    var s = sectorOf(sectorKey);
    var q = s.search + (area ? ' ' + area : '');
    return [
      { label: 'خرائط جوجل: ' + q, url: 'https://www.google.com/maps/search/' + encodeURIComponent(q) },
      { label: 'بحث جوجل عن أرقام عامة: ' + q, url: 'https://www.google.com/search?q=' + encodeURIComponent(q + ' رقم تليفون') }
    ];
  }

  function buildMessage(sectorKey, placeName, service) {
    var s = sectorOf(sectorKey), t = REPORTS[sectorKey];
    var name = (placeName || '').trim();
    var greet = name ? 'أهلًا بـ' + name + '، ' : 'أهلًا بحضرتك، ';
    if (serviceOf(sectorKey, service) === 'tg') {
      return greet + 'أنا مروة. بعمل تقرير بيوصل لحضرتك لوحده كل يوم الصبح على تيليجرام، فيه ' + t.report + '. ' +
        'كل المطلوب شيت جوجل بسيط فيه ' + t.sheet + '. ' +
        'لو عندكم مشكلة زي «' + t.problem + '»، أقدر أوري حضرتك مثال عملي في ٥ دقايق من غير أي التزام. تحب أبعت لحضرتك المثال؟';
    }
    return greet + 'أنا مروة. بعمل ' + s.offer + '. ' +
      'لو المشكلة دي بتحصل عندكم، أقدر أوري حضرتك مثال عملي في ٥ دقايق من غير أي التزام. تحب أبعت لحضرتك المثال؟';
  }

  function buildFollowup(sectorKey, placeName, service) {
    var s = sectorOf(sectorKey), t = REPORTS[sectorKey];
    var name = (placeName || '').trim();
    if (serviceOf(sectorKey, service) === 'tg') {
      return 'أهلًا' + (name ? ' بـ' + name : '') + '، أنا مروة، كنت بعت لحضرتك من كام يوم عن تقرير الصبح على تيليجرام اللي فيه ' + t.report + '. ' +
        'لو الوقت مش مناسب دلوقتي مفيش مشكلة خالص، ولو تحب تشوف مثال ٥ دقايق أنا جاهزة في الوقت اللي يناسب حضرتك.';
    }
    return 'أهلًا' + (name ? ' بـ' + name : '') + '، أنا مروة، كنت بعت لحضرتك من كام يوم عن ' + s.problem + ' وإزاي نحلها بتذكير واتساب تلقائي. ' +
      'لو الوقت مش مناسب دلوقتي مفيش مشكلة خالص، ولو تحب تشوف مثال ٥ دقايق أنا جاهزة في الوقت اللي يناسب حضرتك.';
  }

  function buildObjection(sectorKey, kind, prices, service, tg) {
    var s = sectorOf(sectorKey), t = REPORTS[sectorKey];
    if (serviceOf(sectorKey, service) === 'tg') {
      var tp = tgPriceText(tgPrice(sectorKey, tg));
      if (kind === 'expensive') {
        return 'أنا فاهمة حضرتك. السعر ' + tp + '، وشامل التركيب والتجربة وشرح الشيت، ومفيش تكلفة على رسايل تيليجرام. ' +
          'وممكن حضرتك تشوف المثال الأول ببيانات تجربة، وتقرر بعدها براحتك.';
      }
      return 'تمام، دي التفاصيل ببساطة: تقرير بيوصل لحضرتك كل يوم الصبح على تيليجرام، فيه ' + t.report + '. ' +
        'اللي على حضرتك: شيت جوجل فيه ' + t.sheet + '، وتحديثه أول بأول. السعر ' + tp + '، ومفيش تكلفة على رسايل تيليجرام. ' +
        'بنبدأ بعربون، وبنجرب على رقمي الأول، وبعدين نفعّل عند حضرتك. تحب نحدد ٥ دقايق أوريك المثال؟';
    }
    var p = (prices && prices[sectorKey]) || s;
    if (kind === 'expensive') {
      return 'أنا فاهمة حضرتك، والسعر ده شامل التركيب والتدريب والدعم، مش ملف وخلاص: ' + p.price + ' جنيه تركيب مرة واحدة و' + p.monthly + ' جنيه شهريًا، وتكلفة رسايل واتساب على حضرتك حسب الاستخدام. ' +
        'لو رجع عميل واحد بس كل شهر بسبب التذكير، النظام غطى تكلفته. وممكن نبدأ بجزء واحد صغير الأول وتشوف النتيجة بنفسك قبل ما نكمل.';
    }
    return 'تمام، دي التفاصيل ببساطة: ' + s.offer + '. التركيب ' + p.price + ' جنيه مرة واحدة شامل الإعداد والتدريب، و' + p.monthly + ' جنيه شهريًا دعم ومتابعة، وتكلفة رسايل واتساب على حضرتك حسب الاستخدام. ' +
      'بنبدأ بعربون، وبنجرب على رقمي الأول قبل أي عميل، وبعدين نفعّل عند حضرتك. تحب نحدد ٥ دقايق أوريك المثال عملي؟';
  }

  function demoScript(sectorKey, service) {
    var s = sectorOf(sectorKey), t = REPORTS[sectorKey];
    if (serviceOf(sectorKey, service) === 'tg') {
      return [
        'الدقيقة ١ — المشكلة: «' + t.problem + '. بيحصل عندكم؟» واسمعي رده.',
        'الدقيقة ٢ — المثال: افتحي حل «' + t.sol + '» على السيرفر، دوسي Execute workflow، وورّيه الرسالة على تيليجرام عندك.',
        'الدقيقة ٣ — الشيت: ورّيه إن المطلوب بس شيت فيه ' + t.sheet + '.',
        'الدقيقة ٤ — كل يوم: التقرير بيوصله لوحده الصبح، ولو خانة مكتوبة غلط الرسالة بتقوله رقم الصف.',
        'الدقيقة ٥ — الخطوة الجاية: «بنبدأ بعربون، وبجرب على رقمي الأول، وبعدين نفعّل عند حضرتك.» واسكتي واستني رده.'
      ];
    }
    return [
      'الدقيقة ١ — المشكلة: «' + s.problem + '، وده بيضيع وقت وفلوس كل أسبوع.»',
      'الدقيقة ٢ — المثال: ورّيه رسالة التذكير اللي هتوصل للعميل على واتساب.',
      'الدقيقة ٣ — الرد: العميل يرد بكلمة واحدة، والحالة تتسجل لوحدها من غير ما حد يتصل.',
      'الدقيقة ٤ — الملخص: صاحب المكان بيوصله ملخص جاهز، وأي رسالة فشلت بتبان.',
      'الدقيقة ٥ — الخطوة الجاية: «بنبدأ بعربون، وبجرب على رقمي الأول، وبعدين نفعّل عند حضرتك.» واسكتي واستني رده.'
    ];
  }

  function plan14() {
    return [
      'يوم ١: اتدربي على عرض الـ٥ دقايق بصوت عالي مرتين، واقري عروض الجيم والصيدلية والكافيه (ليهم شيت عرض جاهز).',
      'يوم ٢: اعملي قائمة ٣٠ مكان قريب بأرقامهم العامة بس.',
      'يوم ٣: كلمي أول ١٠ أماكن بالرسالة الجاهزة وسجلي الردود.',
      'يوم ٤: متابعة اللي ما ردش، وكلمي ١٠ جداد.',
      'يوم ٥: اعملي عرض لأي حد رد، وسجلي النتيجة.',
      'يوم ٦: كلمي ١٠ جداد ومتابعة قديمة.',
      'يوم ٧: راحة ومراجعة: إيه الرسالة اللي جابت رد أكتر؟',
      'يوم ٨: كلمي ١٠ أماكن من قطاع تاني.',
      'يوم ٩: عروض للمهتمين ومتابعة.',
      'يوم ١٠: كلمي ١٠ جداد.',
      'يوم ١١: متابعة كل اللي قال «ابعت تفاصيل».',
      'يوم ١٢: عروض أخيرة وطلب قرار بهدوء.',
      'يوم ١٣: اللي وافق: عربون الأول، وبعدين التجربة على رقمك.',
      'يوم ١٤: مراجعة الأرقام وتجهيز قائمة الأسبوع اللي بعده.'
    ];
  }

  var STATUSES = ['لسه', 'اتكلمت', 'رد', 'عرض', 'عربون', 'رفض'];
  var REFUSED = 'رفض';
  function statusLabel(st) { return st === REFUSED ? 'رفض — ما نكلموش تاني' : st; }
  function normName(n) { return String(n == null ? '' : n).replace(/[\u064B-\u0652\u0640]/g, '').replace(/[إأآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/\s+/g, ' ').trim().toLowerCase(); }
  /* المكان ده رفض قبل كده؟ (بالاسم) */
  function isRefused(leads, name) {
    var n = normName(name); if (!n) return false;
    return (leads || []).some(function (l) { return l.status === REFUSED && normName(l.name) === n; });
  }
  /* اللي محتاج متابعة لحد تاريخ معيّن — من غير اللي رفض أو دفع عربون */
  function dueFollowups(leads, todayISO) {
    return (leads || []).filter(function (l) {
      return l.status !== REFUSED && l.status !== 'عربون' && l.followup && l.followup <= todayISO;
    });
  }

  function toCSV(leads) {
    function cell(v) { return '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"'; }
    var rows = [['اسم المكان', 'القطاع', 'الحالة', 'ملاحظة', 'تاريخ المتابعة'].join(',')];
    (leads || []).forEach(function (l) {
      rows.push([cell(l.name), cell(sectorOf(l.sector).label), cell(statusLabel(l.status)), cell(l.note), cell(l.status === REFUSED ? '' : l.followup)].join(','));
    });
    return '﻿' + rows.join('\n');
  }

  var Hunter = { SECTORS: SECTORS, STATUSES: STATUSES, statusLabel: statusLabel, isRefused: isRefused, dueFollowups: dueFollowups, searchLinks: searchLinks, buildMessage: buildMessage, buildFollowup: buildFollowup, buildObjection: buildObjection, demoScript: demoScript, plan14: plan14, toCSV: toCSV, REPORTS: REPORTS, services: services, serviceOf: serviceOf };
  if (typeof module !== 'undefined' && module.exports) { module.exports = Hunter; }
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  window.Hunter = Hunter;

  /* ===== الواجهة ===== */
  var root = document.getElementById('hunter');
  if (!root) return;
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function load(key, fallback) { try { var v = JSON.parse(localStorage.getItem(key) || 'null'); return v == null ? fallback : v; } catch (e) { return fallback; } }
  function save(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) {} }

  var prices = load('hunter_prices_v1', {});
  Object.keys(SECTORS).forEach(function (k) { if (SECTORS[k].offer && !prices[k]) prices[k] = { price: SECTORS[k].price, monthly: SECTORS[k].monthly }; });
  var tgPrices = load('hunter_tg_prices_v1', {});
  var leads = load('hunter_leads_v1', []);

  root.innerHTML =
    '<div class="step-head"><span class="step-num">🎯</span><h2>صياد العملاء</h2></div>' +
    '<p class="muted">أداة تساعدك توصلي للعملاء خطوة خطوة. هي ما بتبعتش أي رسالة بنفسها، وكل رسالة تراجعيها إنتي قبل الإرسال.</p>' +
    '<div class="hunter-grid">' +
      '<label>القطاع<select id="h-sector">' + Object.keys(SECTORS).map(function (k) { return '<option value="' + k + '">' + esc(SECTORS[k].label) + '</option>'; }).join('') + '</select></label>' +
      '<label>هتعرضي إيه؟<select id="h-service"></select></label>' +
      '<label>المنطقة / الحي<input id="h-area" type="text" placeholder="مثال: مدينة نصر"></label>' +
      '<label>اسم المكان<input id="h-place" type="text" placeholder="مثال: صيدلية النور"></label>' +
    '</div>' +
    '<div id="h-sol" aria-live="polite"></div>' +
    '<div class="row" style="margin-top:12px">' +
      '<button type="button" class="btn" id="h-links">هات أماكن قريبة</button>' +
      '<button type="button" class="btn" id="h-msg">اعملي رسالة التواصل</button>' +
    '</div>' +
    '<p class="hunter-warn">⚠️ أخلاقيًا بس: استخدمي أرقام الأعمال العامة اللي المكان ناشرها بنفسه. ممنوع أرقام خاصة وممنوع إرسال جماعي أو سبام. رسالة واحدة محترمة لكل مكان، واللي يرفض ما نكلموش تاني.</p>' +
    '<div id="h-out" aria-live="polite"></div>' +
    '<details class="hunter-details"><summary>رسالة متابعة وردود جاهزة</summary><div id="h-replies"></div></details>' +
    '<details class="hunter-details"><summary>سكربت عرض ٥ دقايق</summary><ol id="h-script"></ol></details>' +
    '<details class="hunter-details"><summary>الأسعار المقترحة (قابلة للتعديل)</summary><div id="h-prices"></div>' +
      '<p class="muted">دي أسعار مقترحة مننا، عدّليها براحتك. تكلفة رسايل واتساب على العميل. قاعدة ثابتة: مفيش تركيب قبل عربون، والتجربة على رقمك إنتي الأول.</p></details>' +
    '<details class="hunter-details"><summary>متتبع العملاء</summary>' +
      '<div class="hunter-grid">' +
        '<label>اسم المكان<input id="h-lead-name" type="text"></label>' +
        '<label>الحالة<select id="h-lead-status">' + STATUSES.map(function (s) { return '<option value="' + s + '">' + esc(statusLabel(s)) + '</option>'; }).join('') + '</select></label>' +
        '<label>تاريخ المتابعة<input id="h-lead-date" type="date"></label>' +
        '<label>ملاحظة<input id="h-lead-note" type="text"></label>' +
      '</div>' +
      '<div class="row" style="margin-top:10px"><button type="button" class="btn small" id="h-lead-add">ضيفي للمتتبع</button>' +
      '<button type="button" class="btn ghost small" id="h-lead-csv">نزّلي المتتبع CSV</button></div>' +
      '<div id="h-due" aria-live="polite"></div><div id="h-leads"></div></details>' +
    '<details class="hunter-details"><summary>خطة ١٤ يوم</summary><ol>' + plan14().map(function (d) { return '<li>' + esc(d) + '</li>'; }).join('') + '</ol>' +
      '<p class="muted">هدف الـ١٤ يوم: ٦٠ مكان، ١٢ محادثة حقيقية، ٦ عروض، وعميل واحد يدفع عربون. دي أهداف شغل مش وعد دخل.</p></details>';

  function val(id) { var n = root.querySelector(id); return n ? n.value.trim() : ''; }
  function copyBtn(text) { return '<button type="button" class="btn ghost small" data-copy="' + esc(text) + '">انسخي</button>'; }

  root.addEventListener('click', function (e) {
    var b = e.target.closest('[data-copy]');
    if (!b) return;
    var t = b.getAttribute('data-copy');
    if (navigator.clipboard) navigator.clipboard.writeText(t);
    b.textContent = 'اتنسخت ✓';
    setTimeout(function () { b.textContent = 'انسخي'; }, 1500);
  });

  function renderService(keep) {
    var sector = val('#h-sector'), el = root.querySelector('#h-service'), cur = serviceOf(sector, keep || 'tg');
    el.innerHTML = services(sector).map(function (v) { return '<option value="' + v + '"' + (v === cur ? ' selected' : '') + '>' + (v === 'tg' ? 'تقرير تيليجرام' : 'تذكير واتساب') + '</option>'; }).join('');
    renderSol();
  }
  function renderSol() {
    var sector = val('#h-sector'), t = REPORTS[sector], tg = val('#h-service') === 'tg';
    root.querySelector('#h-sol').innerHTML = tg ?
      '<p class="muted">📋 الحل اللي هتوريه: <b>' + esc(t.sol) + '</b>' + (t.ready ? ' — ✅ ليه شيت عرض جاهز ومتجرّب.' : ' — جرّبيه الأول ببيانات التجربة قبل ما توريه لحد.') + '<br>لو العميل عايز زيادة: ' + esc(t.more) + '</p>' :
      '<p class="hunter-warn">⚠️ واتساب لسه مش مفعّل. ' + (t ? '' : 'والقطاع ده لسه ملوش تقرير تيليجرام متجرّب. ') + 'ما توعديش العميل بميعاد تسليم قبل العربون وموافقة قوالب واتساب.</p>';
  }

  function renderReplies() {
    var sector = val('#h-sector'), place = val('#h-place'), svc = val('#h-service');
    var refused = isRefused(leads, place);
    var items = refused ? [] : [
      ['رسالة متابعة (بعد كام يوم)', buildFollowup(sector, place, svc)],
      ['رد على «غالي»', buildObjection(sector, 'expensive', prices, svc, tgPrices)],
      ['رد على «ابعت تفاصيل»', buildObjection(sector, 'details', prices, svc, tgPrices)]
    ];
    root.querySelector('#h-replies').innerHTML = refused ? '<p class="hunter-warn" role="alert">🚫 «' + esc(place) + '» رفض قبل كده. ما نكلموش تاني، ومفيش رسالة متابعة ليه.</p>' : items.map(function (it) {
      return '<div class="hunter-msg"><b>' + esc(it[0]) + '</b><p>' + esc(it[1]) + '</p>' + copyBtn(it[1]) + '</div>';
    }).join('');
    root.querySelector('#h-script').innerHTML = demoScript(sector, svc).map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('');
  }

  function renderPrices() {
    function rows(keys, kind, get) {
      return keys.map(function (k) {
        var p = get(k);
        return '<div class="hunter-price"><span>' + esc(SECTORS[k].label) + '</span>' +
          '<label>تركيب <input type="number" min="0" data-kind="' + kind + '" data-price="' + k + '" value="' + esc(p.price) + '"></label>' +
          '<label>شهري <input type="number" min="0" data-kind="' + kind + '" data-monthly="' + k + '" value="' + esc(p.monthly) + '"></label></div>';
      }).join('');
    }
    root.querySelector('#h-prices').innerHTML =
      '<p><b>تقرير تيليجرام</b></p>' + rows(Object.keys(REPORTS), 'tg', function (k) { return tgPrice(k, tgPrices); }) +
      '<p style="margin-top:14px"><b>تذكير واتساب</b></p>' + rows(Object.keys(SECTORS).filter(function (k) { return SECTORS[k].offer; }), 'wa', function (k) { return prices[k]; });
    root.querySelectorAll('[data-price],[data-monthly]').forEach(function (inp) {
      inp.addEventListener('change', function () {
        var k = inp.getAttribute('data-price') || inp.getAttribute('data-monthly'), f = inp.hasAttribute('data-price') ? 'price' : 'monthly', v = Math.max(0, +inp.value || 0);
        if (inp.getAttribute('data-kind') === 'tg') { var c = tgPrice(k, tgPrices); c[f] = v; tgPrices[k] = c; save('hunter_tg_prices_v1', tgPrices); }
        else { prices[k][f] = v; save('hunter_prices_v1', prices); }
        renderReplies();
      });
    });
  }

  function today() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function renderLeads() {
    var box = root.querySelector('#h-leads'), due = root.querySelector('#h-due');
    var dl = dueFollowups(leads, today());
    due.innerHTML = dl.length ? '<p class="hunter-warn"><b>محتاجة تتابعي النهاردة (' + dl.length + '):</b> ' + dl.map(function (l) { return esc(l.name); }).join('، ') + '</p>' : '';
    if (!leads.length) { box.innerHTML = '<p class="muted">لسه مفيش أماكن في المتتبع. ضيفي أول مكان فوق.</p>'; return; }
    box.innerHTML = '<ul class="hunter-leads">' + leads.map(function (l, i) {
      var ref = l.status === REFUSED;
      return '<li class="' + (ref ? 'lead-refused' : '') + '"><b>' + esc(l.name) + '</b> — ' + esc(sectorOf(l.sector).label) + ' — ' +
        '<select class="lead-st" data-st="' + i + '" aria-label="حالة ' + esc(l.name) + '">' + STATUSES.map(function (s) { return '<option value="' + s + '"' + (s === l.status ? ' selected' : '') + '>' + esc(statusLabel(s)) + '</option>'; }).join('') + '</select>' +
        (ref ? ' <span class="lead-stop">🚫 ما نكلموش تاني</span>' : (l.followup ? ' — متابعة: ' + esc(l.followup) : '')) + (l.note ? ' — ' + esc(l.note) : '') +
        ' <button type="button" class="btn ghost small" data-del="' + i + '">شيل</button></li>';
    }).join('') + '</ul>';
    box.querySelectorAll('[data-del]').forEach(function (b) {
      b.addEventListener('click', function () { leads.splice(+b.getAttribute('data-del'), 1); save('hunter_leads_v1', leads); renderLeads(); renderReplies(); });
    });
    box.querySelectorAll('[data-st]').forEach(function (sel) {
      sel.addEventListener('change', function () {
        var l = leads[+sel.getAttribute('data-st')]; if (!l) return;
        l.status = sel.value; if (l.status === REFUSED) l.followup = '';
        save('hunter_leads_v1', leads); renderLeads(); renderReplies();
      });
    });
  }

  root.querySelector('#h-links').addEventListener('click', function () {
    var links = searchLinks(val('#h-sector'), val('#h-area'));
    root.querySelector('#h-out').innerHTML = '<p><b>دوري هنا على أماكن قريبة بأرقام عامة:</b></p><ul>' +
      links.map(function (l) { return '<li><a href="' + esc(l.url) + '" target="_blank" rel="noopener">' + esc(l.label) + '</a></li>'; }).join('') +
      '</ul><p class="muted">اختاري مكان، اكتبي اسمه فوق، وضيفيه للمتتبع تحت.</p>';
  });

  root.querySelector('#h-msg').addEventListener('click', function () {
    if (isRefused(leads, val('#h-place'))) {
      root.querySelector('#h-out').innerHTML = '<p class="hunter-warn" role="alert">🚫 «' + esc(val('#h-place')) + '» رفض قبل كده. ما نكلموش تاني، ومفيش رسالة ليه.</p>';
      renderReplies(); return;
    }
    var msg = buildMessage(val('#h-sector'), val('#h-place'), val('#h-service'));
    root.querySelector('#h-out').innerHTML = '<div class="hunter-msg"><b>رسالة التواصل — راجعيها قبل الإرسال</b><p>' + esc(msg) + '</p>' + copyBtn(msg) + '</div>';
    renderReplies();
  });

  /* لما القطاع أو الخدمة تتغير، بنشيل الرسالة القديمة عشان ما تتبعتش لحد غلط */
  function clearMsg() { root.querySelector('#h-out').innerHTML = ''; }
  root.querySelector('#h-sector').addEventListener('change', function () { renderService(val('#h-service')); clearMsg(); renderReplies(); });
  root.querySelector('#h-service').addEventListener('change', function () { renderSol(); clearMsg(); renderReplies(); });
  root.querySelector('#h-place').addEventListener('input', renderReplies);

  root.querySelector('#h-lead-add').addEventListener('click', function () {
    var name = val('#h-lead-name') || val('#h-place');
    if (!name) { root.querySelector('#h-lead-name').focus(); return; }
    leads.push({ name: name, sector: val('#h-sector'), status: val('#h-lead-status'), note: val('#h-lead-note'), followup: val('#h-lead-status') === REFUSED ? '' : val('#h-lead-date') });
    save('hunter_leads_v1', leads); renderLeads(); renderReplies();
  });

  root.querySelector('#h-lead-csv').addEventListener('click', function () {
    var blob = new Blob([toCSV(leads)], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'متتبع-العملاء.csv'; a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  });

  renderService('tg'); renderPrices(); renderReplies(); renderLeads();
})();
