(function(){
const records=[{"title":"تجديد الاشتراكات","name":"جيم 01 | تجديد الاشتراكات","paid":false,"problem":"اشتراكات بتقرب تخلص من غير متابعة","impact":"لو المتابعة اتأخرت، ممكن العضو يوقف بدل ما يجدّد.","data":"رمز العضو، انتهاء الاشتراك، حالة الاشتراك","example":"اشتراك باقي له ٣ أيام","sources":[{"url":"https://www.healthandfitness.org/2025-fitness-industry-benchmarking-report/","title":"2025 Fitness Industry Benchmarking Report - Health & Fitness Association"},{"url":"https://xplorgym.co.uk/wp-content/uploads/2025/08/Xplor-Gym-UK-UK-Gym-Operator-Insights-Report-2025.pdf","title":"Challenges of running a fitness business"}],"json":"gym/gym-01.json","pdf":"gym/gym-01.pdf"},{"title":"الدفعات المتأخرة","name":"جيم 02 | الدفعات المتأخرة","paid":false,"problem":"تحصيل اشتراكات شهرية فشل أو اتأخر","impact":"الإيراد المستحق ما بيدخلش في معاده.","data":"مرجع الدفعة، تاريخ الاستحقاق، الحالة، المبلغ المتبقي","example":"دفعة ٣٥٠ جنيه متأخرة ٣ أيام","sources":[{"url":"https://gymdesk.com/blog/common-challenges-of-gym-owner","title":"15 Common Challenges of Gym Owners | Gymdesk"}],"json":"gym/gym-02.json","pdf":"gym/gym-02.pdf"},{"title":"هبوط زيارات الأعضاء (مقارنة بالفترة اللي فاتت)","name":"جيم 03 | هبوط زيارات الأعضاء","paid":false,"problem":"زيارات العضو بتقل قبل الإلغاء","impact":"علامة مبكرة على فقد العضوية؛ مش باينة في سجل التجديد وحده.","data":"رمز العضو، زيارات آخر ٣٠ يوم، زيارات الـ٣٠ يوم السابقة، الحالة","example":"زيارات نزلت من ٨ إلى ٢","sources":[{"url":"https://gymdesk.com/blog/common-challenges-of-gym-owner","title":"15 Common Challenges of Gym Owners | Gymdesk"}],"json":"gym/gym-03.json","pdf":"gym/gym-03.pdf"},{"title":"تعريف الأعضاء الجدد","name":"جيم 04 | تعريف الأعضاء الجدد","paid":false,"problem":"أعضاء جدد ما بياخدوش تعريف بالجيم","impact":"بداية أصعب، وممكن تقل فرص استمرار العضو.","data":"رمز العضو، تاريخ الاشتراك، حالة التعريف","example":"عضو محتاج تعريف بعد ٥ أيام","sources":[{"url":"https://xplorgym.co.uk/wp-content/uploads/2025/08/Xplor-Gym-UK-UK-Gym-Operator-Insights-Report-2025.pdf","title":"Challenges of running a fitness business"}],"json":"gym/gym-04.json","pdf":"gym/gym-04.pdf"},{"title":"متابعة تحويل الاستفسارات لعضويات","name":"جيم 05 | متابعة تحويل الاستفسارات لعضويات","paid":false,"problem":"الإعلانات بتجيب استفسارات قليلة بتتحول لعضوية","impact":"ميزانية الإعلان بتضيع من غير وضوح مصدر العملاء اللي اشتركوا.","data":"مصدر الاستفسار، عدد الاستفسارات، عدد اللي اشتركوا","example":"مصدر حوّل ٣ استفسارات من أصل ٤٠ لعضويات","sources":[{"url":"https://xplorgym.co.uk/wp-content/uploads/2025/08/Xplor-Gym-UK-UK-Gym-Operator-Insights-Report-2025.pdf","title":"Challenges of running a fitness business"}],"json":"gym/gym-05.json","pdf":"gym/gym-05.pdf"},{"title":"صيانة أجهزة الجيم","name":"جيم 06 | صيانة أجهزة الجيم","paid":false,"problem":"أجهزة بتحتاج صيانة أو بتعطل","impact":"تعطل جهاز يقلل السعة وممكن يخلق خطر سلامة.","data":"رمز الجهاز، موعد الصيانة، الحالة","example":"جهاز باقي على صيانته يومين","sources":[{"url":"https://xplorgym.co.uk/wp-content/uploads/2025/08/Xplor-Gym-UK-UK-Gym-Operator-Insights-Report-2025.pdf","title":"Challenges of running a fitness business"},{"url":"https://gymdesk.com/blog/common-challenges-of-gym-owner","title":"15 Common Challenges of Gym Owners | Gymdesk"}],"json":"gym/gym-06.json","pdf":"gym/gym-06.pdf"},{"title":"نقص تغطية الورديات","name":"جيم 07 | نقص تغطية الورديات","paid":false,"problem":"صعوبة التوظيف وتغطية فريق الشغل","impact":"النقص يقلل التغطية في الأوقات اللي فيها طلب.","data":"ميعاد الوردية، اسم الوردية، العدد المطلوب، العدد المؤكد","example":"وردية ناقصها شخصين","sources":[{"url":"https://xplorgym.co.uk/wp-content/uploads/2025/08/Xplor-Gym-UK-UK-Gym-Operator-Insights-Report-2025.pdf","title":"Challenges of running a fitness business"}],"json":"gym/gym-07.json","pdf":"gym/gym-07.pdf"},{"title":"ارتفاع تكلفة تشغيل الفرع (تنبيه بسيط، مش تحليل)","name":"جيم 08 | ارتفاع تكلفة تشغيل الفرع","paid":false,"problem":"ارتفاع تكلفة تشغيل الفرع","impact":"أجور ومرافق ومستلزمات بتنزل هامش الاشتراك.","data":"بند التكلفة، التكلفة الحالية، التكلفة المرجعية","example":"بند تكلفة زاد ١٥٪","sources":[{"url":"https://xplorgym.co.uk/wp-content/uploads/2025/08/Xplor-Gym-UK-UK-Gym-Operator-Insights-Report-2025.pdf","title":"Challenges of running a fitness business"}],"json":"gym/gym-08.json","pdf":"gym/gym-08.pdf"},{"title":"أعلى ١٠ تكلفة وأعلى ١٠ ربحًا","name":"جيم | تحليلات 01 | أعلى ١٠ تكلفة وأعلى ١٠ ربحًا","paid":true,"problem":"","impact":"","data":"رمز العميل، التاريخ، الإيراد، وتكلفة الخدمة المباشرة.","example":"عميلين أعلى تكلفة ٦٠٠ جنيه، وأعلى ربح مباشر ٦٥٠","sources":[],"json":"","pdf":""},{"title":"تكلفة خدمة العميل وتكلفة اكتسابه","name":"جيم | تحليلات 02 | تكلفة خدمة العميل وتكلفة اكتسابه","paid":true,"problem":"","impact":"","data":"الإيراد والتكلفة حسب العميل؛ ولحساب الاكتساب: أول شراء، اسم الحملة، وإنفاقها.","example":"متوسط تكلفة خدمة العميل ٣٠١٫٢٥ جنيه، وتكلفة اكتساب ١٥٠ و١٢٠ حسب الحملة","sources":[],"json":"","pdf":""},{"title":"هامش كل خدمة والخدمات الخسرانة","name":"جيم | تحليلات 03 | هامش كل خدمة والخدمات الخسرانة","paid":true,"problem":"","impact":"","data":"اسم الخدمة، الإيراد بعد الاسترداد، والتكلفة المباشرة.","example":"خسارة الحصص الجماعية ٢٧٠ جنيه","sources":[],"json":"","pdf":""},{"title":"استهلاك أعلى من متوسط الزيارات","name":"جيم | تحليلات 04 | استهلاك أعلى من متوسط الزيارات","paid":true,"problem":"","impact":"","data":"رمز العميل، التاريخ وعدد الزيارات. المقارنة بين اللي زاروا فعلًا.","example":"عميل زار ١٤ مرة مقابل متوسط ٣٫٢٥","sources":[],"json":"","pdf":""},{"title":"عميل بقاله ٦٠ يوم من غير زيارة ولا شراء","name":"جيم | تحليلات 05 | مرّ ٦٠ يوم من غير شراء أو زيارة","paid":true,"problem":"","impact":"","data":"رمز العميل، تاريخ آخر زيارة أو شراء مدفوع. التنبيه مش تأكيد الإلغاء.","example":"ظهر العملاء اللي آخر نشاط لهم من ٦٠ يوم أو أكتر","sources":[],"json":"","pdf":""},{"title":"مقارنة آخر شهرين مكتملين","name":"جيم | تحليلات 06 | مقارنة آخر شهرين مكتملين","paid":true,"problem":"","impact":"","data":"سجل شهرين كاملين للإيراد والتكلفة والزيارات والعملاء، وإنفاق الحملات لو متاح.","example":"الإيراد زاد من ١٬٦٠٠ لـ٣٬٩٠٠ جنيه: ١٤٣٫٧٥٪","sources":[],"json":"","pdf":""}];
const activities=[
 {id:'gym',name:'جيم',live:true,count:records.length}
];
const $=id=>document.getElementById(id);
const home=$('home-view'), activityView=$('activity-view'), generatorView=$('generator-view');
const make=(tag,text,cls)=>{const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e;};
function link(label,href,download){const a=make('a',label,'gym-link');a.href=href;
if(download){a.download='';}else{a.target='_blank';a.rel='noopener noreferrer';}return a;}
function renderActivities(){
 const grid=$('activity-grid'); grid.replaceChildren();
 activities.forEach(a=>{
  const card=make('div',null,'activity-card'+(a.live?' live':' soon'));
  card.append(make('span',a.name,'activity-name'));
  card.append(make('span',a.live?'متاح دلوقتي':'قريبًا',a.live?'activity-status on':'activity-status'));
  if(a.live){
   card.append(make('span',a.count.toLocaleString('ar-EG')+' حل جاهز ومتجرب','activity-count'));
   const b=make('button','افتح الحلول','btn small activity-open');b.type='button';
   b.addEventListener('click',()=>go('gym'));card.append(b);
  }else{
   card.append(make('span','لسه بنبنيه، ومش هيفتح قبل ما يتجرب','activity-note'));
  }
  grid.append(card);
 });
}
function display(){
 const filter=$('gym-filter');
 const items=records.filter(r=>filter.value==='all'||r.paid===(filter.value==='paid'));
 $('gym-count').textContent=items.length.toLocaleString('ar-EG')+' حل';
 const list=$('gym-items'); list.replaceChildren();
 items.forEach(row=>{
  const d=make('details',null,'gym-card'), sum=make('summary');
  sum.append(make('span',row.title,'gym-title'),make('span',row.paid?'مدفوع':'مجاني',row.paid?'gym-badge premium':'gym-badge'));
  d.append(sum);
  const body=make('div',null,'gym-card-body');
  if(row.problem) body.append(make('p',row.problem+'؛ '+row.impact));
  body.append(make('p','اسم الورك فلو: '+row.name),make('p','بيانات الشيت المطلوبة: '+row.data),make('p','في التجربة: '+row.example+'.','gym-example'));
  if(row.json){const actions=make('div',null,'gym-actions');actions.append(link('نزّل ملف n8n',row.json,true),link('طريقة التركيب (PDF)',row.pdf,false));body.append(actions,make('p','الملف للتنزيل والاستيراد. مفيش رابط مباشر على السرفر لسه.','gym-small'));}
  else{body.append(make('p','معاينة. رابط الوصول والتخصيص مش متاحين من الصفحة دي.','gym-small'));}
  d.append(body);list.append(d);
 });
}
function show(view){
 home.hidden=view!=='home'; activityView.hidden=view!=='activity'; generatorView.hidden=view!=='generator';
 try{window.scrollTo(0,0);}catch(e){}
}
function go(view){
 try{history.replaceState(null,'','#'+view);}catch(e){}
 route();
}
function route(){
 const h=(location.hash||'').replace('#','');
 show(h==='generator'?'generator':h==='gym'?'activity':'home');
}
$('open-generator').addEventListener('click',()=>go('generator'));
$('back-home').addEventListener('click',()=>go(''));
$('back-home-2').addEventListener('click',()=>go(''));
$('gym-filter').addEventListener('change',display);
window.addEventListener('hashchange',route);
renderActivities(); display(); route();
})();
