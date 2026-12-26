(()=> {
const K="zamantarlik_guest_preview_v1",L={memories:1,dates:1,dreams:1},V={private:"Yalnızca ben",selected:"Seçtiklerim",members:"Sadece üyeler",public:"Herkese açık"};
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
let storageKey=K;
function readState(key){
 try{const x=JSON.parse(localStorage.getItem(key)||"null");if(x)return {memories:x.memories||[],dates:x.dates||[],dreams:x.dreams||[],letter:x.letter||null}}catch(e){}
 return {memories:[],dates:[],dreams:[],letter:null};
}
let S=readState(K),view="overview",mode="register",timer,pendingEntryKind=null;
function guestCreatedToday(key){const start=new Date();start.setHours(0,0,0,0);return (S[key]||[]).filter(x=>x.createdAt&&new Date(x.createdAt)>=start).length}
function switchStorage(user,preserveBaseGuest=false){
 const next=user?K+":"+user.id:K;
 if(next===storageKey)return;
 const hasScoped=localStorage.getItem(next)!==null;
 if(!hasScoped&&preserveBaseGuest&&storageKey===K){
   storageKey=next;
   save();
   return;
 }
 storageKey=next;
 S=readState(next);
}
const esc=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const date=x=>x?new Intl.DateTimeFormat("tr-TR",{day:"numeric",month:"long",year:"numeric"}).format(new Date(x+"T12:00:00")):"";
const today=()=>{const d=new Date();return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")};
const tomorrow=()=>{const d=new Date();d.setDate(d.getDate()+1);return d.toISOString().slice(0,10)};
const CLOUD_CFG=window.ZAMANTARLIK_CONFIG||{};
const db=(window.supabase&&window.supabase.createClient&&CLOUD_CFG.url&&CLOUD_CFG.publishableKey)
  ? window.supabase.createClient(CLOUD_CFG.url,CLOUD_CFG.publishableKey,{auth:{autoRefreshToken:true,persistSession:true,detectSessionInUrl:true}})
  : null;
const PENDING_PASSWORD_KEY="zamantarlik_pending_password_setup";
const PUBLIC_LOBBY_ID="11111111-1111-4111-8111-111111111111";
let authUser=null, chatChannel=null, chatLoading=false, chatLoaded=false, dmThreads=[],dmLoaded=false,dmLoading=false,currentDmRoom=null,currentDmTitle="",profileCache=null;
const directChannels=new Map();
function newId(){return crypto.randomUUID?crypto.randomUUID():"xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g,c=>{const r=Math.random()*16|0;return(c==="x"?r:(r&3|8)).toString(16)})}
function cloudReady(){return !!db}
function publicUser(){return !!authUser&&!authUser.is_anonymous}
async function pullCloudData(){
 if(!db||!authUser)return;
 const uid=authUser.id;
 const results=await Promise.all([
  db.from("memories").select("id,title,body,memory_date,visibility,created_at").eq("owner_id",uid).order("memory_date",{ascending:false}),
  db.from("special_dates").select("id,title,note,event_date,visibility,created_at").eq("owner_id",uid).order("event_date",{ascending:true}),
  db.from("dreams").select("id,title,note,target_date,visibility,created_at").eq("owner_id",uid).order("created_at",{ascending:false}),
  db.from("future_letter_index").select("id,title,open_at,created_at").eq("owner_id",uid).order("created_at",{ascending:false}).limit(1),
  db.from("profiles").select("username,display_name,bio,visibility").eq("id",uid).maybeSingle()
 ]);
 const err=results.find(r=>r.error);
 if(err)throw err.error;
 const [m,d,g,l,p]=results;
 profileCache=p.data||{username:"",display_name:"Zamantarlık üyesi",bio:"",visibility:"members"};
 const hasLocal=S.memories.length||S.dates.length||S.dreams.length||S.letter;
 if(!m.data.length&&!d.data.length&&!g.data.length&&!l.data.length&&hasLocal){
   await pushLocalToCloud();
   return;
 }
 S.memories=m.data.map(x=>({id:x.id,title:x.title,text:x.body,date:x.memory_date,visibility:x.visibility,createdAt:x.created_at}));
 S.dates=d.data.map(x=>({id:x.id,title:x.title,text:x.note,date:x.event_date,visibility:x.visibility,createdAt:x.created_at}));
 S.dreams=g.data.map(x=>({id:x.id,title:x.title,text:x.note,date:x.target_date,visibility:x.visibility,createdAt:x.created_at}));
 if(l.data.length){
  const meta=l.data[0], due=new Date(meta.open_at)<=new Date();
  let body="";
  if(due){const opened=await db.from("future_letters").select("body").eq("id",meta.id).maybeSingle();if(opened.error)throw opened.error;body=opened.data?.body||""}
  S.letter={id:meta.id,title:meta.title,text:body,openDate:(()=>{const d=new Date(meta.open_at);return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")})(),createdAt:meta.created_at,isLocked:!due};
 }else S.letter=null;
 save();
}
async function pushLocalToCloud(){
 if(!db||!authUser)return;
 const uid=authUser.id;
 async function insertIfMissing(table,row){
  const existing=await db.from(table).select("id").eq("id",row.id).maybeSingle();
  if(existing.error)throw existing.error;
  if(existing.data)return;
  const inserted=await db.from(table).insert(row);
  if(inserted.error)throw inserted.error;
 }
 for(const x of S.memories){
  x.id=x.id||newId();
  await insertIfMissing("memories",{id:x.id,owner_id:uid,title:x.title,body:x.text||"",memory_date:x.date||today(),visibility:x.visibility||"private"});
 }
 for(const x of S.dates){
  x.id=x.id||newId();
  await insertIfMissing("special_dates",{id:x.id,owner_id:uid,title:x.title,note:x.text||"",event_date:x.date||today(),visibility:x.visibility||"private"});
 }
 for(const x of S.dreams){
  x.id=x.id||newId();
  await insertIfMissing("dreams",{id:x.id,owner_id:uid,title:x.title,note:x.text||"",target_date:x.date||null,visibility:x.visibility||"private"});
 }
 if(S.letter){
  S.letter.id=S.letter.id||newId();
  const openAt=new Date(S.letter.openDate+"T00:00:00").toISOString();
  const existing=await db.from("future_letter_index").select("id").eq("id",S.letter.id).maybeSingle();
  if(existing.error)throw existing.error;
  if(!existing.data){
   const indexResult=await db.from("future_letter_index").insert({id:S.letter.id,owner_id:uid,title:S.letter.title,open_at:openAt});
   if(indexResult.error)throw indexResult.error;
   const bodyResult=await db.from("future_letters").insert({id:S.letter.id,owner_id:uid,title:S.letter.title,body:S.letter.text,open_at:openAt});
   if(bodyResult.error){
    await db.from("future_letter_index").delete().eq("id",S.letter.id);
    throw bodyResult.error;
   }
  }
 }
 save();
}
async function saveCloudItem(kind,item){
 if(!db||!authUser)return;
 let table,row;
 if(kind==="memory"){table="memories";row={id:item.id,owner_id:authUser.id,title:item.title,body:item.text||"",memory_date:item.date||today(),visibility:item.visibility||"private"}}
 if(kind==="date"){table="special_dates";row={id:item.id,owner_id:authUser.id,title:item.title,note:item.text||"",event_date:item.date||today(),visibility:item.visibility||"private"}}
 if(kind==="dream"){table="dreams";row={id:item.id,owner_id:authUser.id,title:item.title,note:item.text||"",target_date:item.date||null,visibility:item.visibility||"private"}}
 if(kind==="letter"){
  const openAt=new Date(item.openDate+"T00:00:00").toISOString();
  const indexResult=await db.from("future_letter_index").insert({id:item.id,owner_id:authUser.id,title:item.title,open_at:openAt});
  if(indexResult.error)throw indexResult.error;
  const bodyResult=await db.from("future_letters").insert({id:item.id,owner_id:authUser.id,title:item.title,body:item.text,open_at:openAt});
  if(bodyResult.error){await db.from("future_letter_index").delete().eq("id",item.id);throw bodyResult.error}
  return;
}
 if(!table)return;
 const {error}=await db.from(table).upsert(row,{onConflict:"id"});
 if(error)throw error;
}
async function ensureGuestSession(){
 if(!db)return;
 const {data,error}=await db.auth.getSession();
 if(error)throw error;
 if(data.session)authUser=data.session.user;
 else{
  const result=await db.auth.signInAnonymously();
  if(result.error)throw result.error;
  authUser=result.data.user;
 }
 switchStorage(authUser,!!authUser.is_anonymous);
 await pullCloudData();
}
async function initializeCloud(){
 if(!db)return;
 const {data,error}=await db.auth.getSession();
 if(error){console.warn("Zamantarlık oturum okunamadı:",error.message);return}
 authUser=data.session?.user||null;
 switchStorage(authUser,!!authUser?.is_anonymous);
 db.auth.onAuthStateChange((event,session)=>{
   authUser=session?.user||null;
   switchStorage(authUser,!!authUser?.is_anonymous);
   if(session?.user){
     setTimeout(async()=>{
       try{
         await pullCloudData();
         await refreshAdminLink();
         if(localStorage.getItem(PENDING_PASSWORD_KEY)==="1"&&authUser?.is_anonymous){
           const refreshed=await db.auth.refreshSession();
           if(!refreshed.error&&refreshed.data.session?.user)authUser=refreshed.data.session.user;
         }
         if(localStorage.getItem(PENDING_PASSWORD_KEY)==="1"&&!authUser?.is_anonymous)modalOpen("set-password");
       }
       catch(err){console.error(err);toast("Hesap verileri yüklenemedi. Bağlantını kontrol et.")}
       if(!$("#appPreview").hidden){updateAccountUI();render(view);}
     },0);
   }
 });
 if(authUser){
   try{
     await pullCloudData();
     await refreshAdminLink();
     if(localStorage.getItem(PENDING_PASSWORD_KEY)==="1"&&authUser.is_anonymous){
       const refreshed=await db.auth.refreshSession();
       if(!refreshed.error&&refreshed.data.session?.user)authUser=refreshed.data.session.user;
     }
     if(localStorage.getItem(PENDING_PASSWORD_KEY)==="1"&&!authUser.is_anonymous)modalOpen("set-password");
   }
   catch(err){console.error(err)}
 }
}
async function refreshPublicChat(){
 if(!db||!authUser)return;
 const {data,error}=await db.from("chat_messages").select("id,body,sender_id,sender_display_name,created_at").eq("room_id",PUBLIC_LOBBY_ID).is("deleted_at",null).order("created_at",{ascending:true}).limit(80);
 if(error)throw error;
 chatDemoMessages=data.map(x=>({id:x.id,name:x.sender_id===authUser.id?"Sen":(x.sender_display_name||"Misafir"),text:x.body,self:x.sender_id===authUser.id}));chatLoaded=true;
 if(view==="chat")renderPublicChatMessages();
}
function subscribePublicChat(){
 if(!db||!authUser||chatChannel)return;
 chatChannel=db.channel("zamantarlik-public-lobby").on("postgres_changes",{event:"INSERT",schema:"public",table:"chat_messages",filter:"room_id=eq."+PUBLIC_LOBBY_ID},payload=>{
   const x=payload.new;if(x.deleted_at)return;
   if(!chatDemoMessages.some(m=>m.id===x.id))chatDemoMessages.push({id:x.id,name:x.sender_id===authUser?.id?"Sen":(x.sender_display_name||"Misafir"),text:x.body,self:x.sender_id===authUser?.id});
   if(view==="chat")renderPublicChatMessages();
 }).subscribe();
}
async function sendChatMessage(body,roomId=PUBLIC_LOBBY_ID){
 if(!db||!authUser)throw new Error("Canlı sohbet için misafir oturumu kurulamadı.");
 const {error}=await db.from("chat_messages").insert({room_id:roomId,sender_id:authUser.id,body});
 if(error)throw error;
}

function save(){if(publicUser())return true;try{localStorage.setItem(storageKey,JSON.stringify(S));return true}catch(e){toast("Tarayıcı depolaması dolu; kayıt saklanamadı.");return false}}
function localizeNotice(message){
 const s=String(message??"").trim().replace(/^\d{3}:\s*/,"");
 const wait=s.match(/(?:429:\s*)?For security purposes, you can only request this after (\d+) seconds?\.?/i);
 if(wait)return "Güvenlik nedeniyle bu isteği ancak "+wait[1]+" saniye sonra tekrar yapabilirsin.";
 const rules=[
  [/email rate limit exceeded|over_email_send_rate_limit/i,"E-posta gönderim sınırına ulaşıldı. Doğrulama e-postası şu anda gönderilemedi. Varsayılan gönderim hizmeti kısıtlıdır; kalıcı çözüm için özel SMTP kurulmalıdır."],
  [/email address not authorized|email_address_not_authorized/i,"Bu e-posta adresine varsayılan gönderim hizmetiyle e-posta gönderilemiyor. Özel SMTP yapılandırılması gerekiyor."],
  [/request rate limit reached|over_request_rate_limit|too many requests/i,"Çok kısa sürede fazla istek gönderildi. Birkaç dakika bekleyip yeniden dene."],
  [/invalid login credentials|invalid credentials/i,"E-posta adresi veya şifre hatalı. Bilgilerini kontrol edip yeniden dene."],
  [/email not confirmed|email_not_confirmed/i,"E-posta adresin henüz doğrulanmamış. Gelen kutundaki doğrulama bağlantısını aç."],
  [/a user with this email address has already been registered|user already registered|email_exists/i,"Bu e-posta adresi zaten kayıtlı. Mevcut üyeliğinle giriş yapabilirsin."],
  [/password should be at least (\d+) characters?/i,"Şifre en az $1 karakter olmalıdır."],
  [/new password should be different from the old password/i,"Yeni şifren mevcut şifrenle aynı olamaz."],
  [/signup is disabled|signups not allowed/i,"Yeni üyelik oluşturma şu anda kapalı."],
  [/user not found/i,"Bu bilgilerle kayıtlı bir hesap bulunamadı."],
  [/otp expired|token has expired|expired token/i,"Doğrulama bağlantısının süresi dolmuş. Yeni bir doğrulama bağlantısı istemelisin."],
  [/auth session missing|session missing/i,"Oturum bilgisi bulunamadı. Sayfayı yenileyip yeniden giriş yap."],
  [/invalid refresh token|refresh token not found/i,"Oturumun yenilenemedi. Sayfayı yenileyip yeniden giriş yap."],
  [/failed to fetch|networkerror|network request failed|load failed/i,"Sunucuya bağlanılamadı. İnternet bağlantını kontrol edip yeniden dene."],
  [/duplicate key value|unique constraint/i,"Bu kayıt zaten mevcut. Sayfayı yenileyip yeniden dene."]
 ];
 for(const [pattern,translated] of rules){if(pattern.test(s))return s.replace(pattern,translated);}
 if(/(?:\bfailed\b|\binvalid\b|\bexpired\b|\bnot found\b|\bnot authorized\b|\bdisabled\b|\bforbidden\b|\bunauthorized\b|\bmissing\b|\btoo many requests\b|\bnetwork error\b|\btimeout\b|\brate limit\b|\bexceeded\b|\berror\b)/i.test(s))return "İşlem tamamlanamadı. Lütfen yeniden deneyin.";
 return s;
}
function toast(s){let t=$("#toast");s=localizeNotice(s);t.textContent=s;t.classList.add("show");clearTimeout(timer);timer=setTimeout(()=>t.classList.remove("show"),5000)}
async function enter(){
 if(db){try{await ensureGuestSession()}catch(err){console.error(err);toast("Misafir hesabı başlatılamadı. Supabase ayarlarını ve anonim girişi kontrol et.");return}}
 $("#siteShell").hidden=true;$("#appPreview").hidden=false;$("#previewDate").textContent=new Intl.DateTimeFormat("tr-TR",{day:"numeric",month:"long"}).format(new Date());updateAccountUI();await refreshAdminLink();render("overview");scrollTo(0,0);
}
function home(){$("#appPreview").hidden=true;$("#siteShell").hidden=false;scrollTo(0,0)}
async function refreshAdminLink(){
 const link=$("#adminPanelLink");
 if(!link)return;
 link.hidden=true;
 if(!db||!authUser||authUser.is_anonymous)return;
 try{
  const {data,error}=await db.from("user_roles").select("role").eq("user_id",authUser.id);
  if(error)throw error;
  link.hidden=!data.some(x=>x.role==="admin"||x.role==="moderator");
 }catch(error){console.warn("Yönetim bağlantısı doğrulanamadı:",error.message)}
}
function updateAccountUI(){
 const member=publicUser(),userName=profileCache?.display_name||authUser?.user_metadata?.display_name||authUser?.email?.split("@")[0]||(authUser?"Zamantarlık kullanıcısı":"Misafir");
 $("#previewIdentityLabel").innerHTML='<span class="live-dot"></span> '+(member?"ÜYE ALANI":authUser?"MİSAFİR ALANI":"YEREL ÖNİZLEME");
 $("#guestDisplayName").textContent=userName;
 $("#guestAvatar").textContent=userName.slice(0,1).toLocaleUpperCase("tr-TR");
 $("#guestAccountType").textContent=member?"Kalıcı hesabın":"Geçici alanın";
 $("#guestLimitBanner").hidden=member;
 $("#previewUpgradeButton").hidden=member;
 $("#previewSignOut").hidden=!member;
 $("#previewGuestMode").hidden=!member;
 $("#sidebarUpgrade").hidden=member;
 $("#sidebarPrivacyText").innerHTML=member?"<strong>Alan sana ait.</strong><br>Özel anıların hesabında korunur.":db&&authUser?"<strong>Geçici hesabın etkin.</strong><br>Kayıtların Supabase'e eşitlenir; kalıcı üyeliğe çevirebilirsin.":"<strong>Alan sana ait.</strong><br>Yerel önizleme kayıtları bu tarayıcıda tutulur.";
 const bannerText=$("#guestLimitBanner")?.querySelector("p");
 if(bannerText)bannerText.textContent=db&&authUser?"Misafir olarak günde 1 anı, 1 özel gün ve 1 hayal ekleyebilirsin. Kayıtların buluta eşitlenir.":"Misafir olarak günde 1 anı, 1 özel gün ve 1 hayal ekleyebilirsin. Kayıtların bu tarayıcıda tutulur.";
 const footer=$("#previewFooterNote");
 if(footer)footer.textContent=db&&authUser?"Misafir oturumun Supabase'e bağlı. Kayıtlar bulut veritabanına eşitlenir; bazı özellikler geliştirme aşamasındadır.":"Bu ekran yerel ürün önizlemesidir. Gerçek hesap ve çevrimiçi eşitleme için bağlantı kurulmalıdır.";
}
function nav(){ $$( ".preview-nav-item").forEach(b=>b.classList.toggle("active",b.dataset.view===view));$("#navMemoryCount").textContent=publicUser()?String(S.memories.length):guestCreatedToday("memories")+"/1";$("#navDateCount").textContent=publicUser()?String(S.dates.length):guestCreatedToday("dates")+"/1";$("#navDreamCount").textContent=publicUser()?String(S.dreams.length):guestCreatedToday("dreams")+"/1"}
function record(x,tag){const kind=tag==="ANI"?"memory":(tag==="TAKVİM"||tag==="TARİH")?"date":(tag==="HEDEF"||tag==="HAYAL")?"dream":"";const remove=kind&&x.id?`<button class="record-delete" data-delete-content data-content-kind="${kind}" data-content-id="${esc(x.id)}" aria-label="Kaydı sil">×</button>`:"";return `<article class="preview-record"><i class="record-dot"></i><div class="record-content"><strong>${esc(x.title)}</strong>${x.text?`<p>${esc(x.text)}</p>`:""}<div class="record-meta"><span>${esc(date(x.date||x.openDate)||"Az önce")}</span><span>${esc(V[x.visibility]||V.private)}</span></div></div><span class="record-badge">${tag}</span>${remove}</article>`}
function empty(icon,title,desc){return `<div class="empty-panel"><span>${icon}</span><strong>${esc(title)}</strong><br>${esc(desc)}</div>`}
function bar(title,sub=""){return `<div class="preview-section-title"><h2>${title}</h2><span>${sub}</span></div>`}
function vis(){return `<div class="form-field"><label>KİMLER GÖREBİLİR?</label><select name="visibility"><option value="private">Yalnızca ben (önerilen)</option><option value="selected" disabled>Seçtiklerim (kişi seçimi yakında)</option><option value="members">Sadece üyeler</option><option value="public">Herkese açık</option></select></div>`}
function stat(title,n,max,sub){return `<div class="stat-card"><div class="stat-label">${title}</div><div class="stat-value">${n}<span style="font:12px var(--sans);color:#9a9b91"> / ${publicUser()?"∞":max}</span></div><div class="stat-foot">${publicUser()?"Üye alanın":sub}</div></div>`}
function overview(){let all=[...S.memories.map(x=>({...x,kind:"ANI"})),...S.dates.map(x=>({...x,kind:"TARİH"})),...S.dreams.map(x=>({...x,kind:"HAYAL"}))].slice(-3).reverse();return `<div class="preview-stats">${stat("Biriktirdiğin anı",publicUser()?S.memories.length:guestCreatedToday("memories"),1,"Bugünkü misafir hakkın")}${stat("Özel gün",publicUser()?S.dates.length:guestCreatedToday("dates"),1,"Bugünkü misafir hakkın")}${stat("Hayalin",publicUser()?S.dreams.length:guestCreatedToday("dreams"),1,"Bugünkü misafir hakkın")}</div><div class="preview-columns"><div><section class="preview-panel"><h3>Bir anı bırak</h3><p class="panel-subtitle">Bugün hatırlamak istediğin küçücük bir şey bile olabilir.</p><div class="quick-actions"><button class="quick-action" data-action="memory"><span>✎</span>Anı ekle</button><button class="quick-action" data-action="date"><span>▦</span>Özel gün ekle</button><button class="quick-action" data-action="dream"><span>✧</span>Hayal yaz</button><button class="quick-action" data-action="letter"><span>✉</span>Mektup taslağı</button></div></section><section class="preview-panel">${bar("Son eklediklerin","Kendi zaman çizgin")}${all.length?all.map(x=>record(x,x.kind)).join(""):empty("⌁","Henüz bir iz bırakmadın","İlk anını eklediğinde burada görünecek.")}</section></div><div><section class="preview-panel"><h3>Geleceğe bir not</h3><p class="panel-subtitle">Bugünkü kendinden yarına küçük bir selam.</p>${S.letter?record(S.letter,"TASLAK"):empty("✉","Mektubun seni bekliyor","İlk mektubunu taslak olarak hazırla.")}<button class="text-link" data-action="letter">Mektup alanına git ↗</button></section><section class="preview-panel"><h3>Gizlilik hatırlatması</h3><p class="panel-subtitle">${db&&authUser?"Misafir oturumun Supabase\u0027e bağlı; kayıtların bulut hesabına eşitlenir.":"Yerel önizleme kayıtları yalnızca bu tarayıcıda tutulur."}</p><span class="record-badge">Varsayılan: Yalnızca ben</span></section></div></div>`}
const cfg={memory:["Yeni bir anı","Bu anı nasıl hatırlamak istersin?","ANI BAŞLIĞI","HİKÂYEN","O gün neler oldu? Aklında ne kaldı?","ANI TARİHİ","memories"],date:["Özel bir tarih","Takviminde yerini alsın.","GÜNÜN ADI","KÜÇÜK NOT","Bu tarih neden önemli?","TARİH","dates"],dream:["Bir hayal yaz","Bir gün gerçekleştirmek istediğin şey…","HAYALİN","NEDEN ÖNEMLİ?","Bu hayal gerçekleştiğinde nasıl hissedeceksin?","HEDEF TARİHİ (İSTEĞE BAĞLI)","dreams"]};
function form(k){let c=cfg[k],key=c[6];return `<form class="entry-form" id="entryForm" data-kind="${k}"><h3>${c[1]}</h3><div class="form-grid"><div class="form-field full"><label>${c[2]}</label><input name="title" maxlength="80" required placeholder="Kısa ve akılda kalıcı bir başlık"></div><div class="form-field"><label>${c[5]}</label><input name="date" type="date" value="${today()}" ${k!=="dream"?"required":""}></div>${vis()}<div class="form-field full"><label>${c[3]}</label><textarea name="text" maxlength="1200" placeholder="${c[4]}"></textarea></div></div><div class="form-actions"><span class="form-hint">${db&&authUser?"Kaydın Supabase veritabanına eşitlenir.":"Bu deneme kaydı yalnızca bu tarayıcıda saklanır."}<br>Varsayılan görünürlük: yalnızca sen.</span><div class="form-buttons"><button type="button" class="small-button" data-cancel>Vazgeç</button><button type="submit" class="small-button dark">Kaydet</button></div></div></form>`}
function list(a,tag,t,d){return a.length?`<div class="preview-list">${a.map(x=>record(x,tag)).join("")}</div>`:empty("✧",t,d)}
function letter(){
 if(S.letter){
  if(S.letter.isLocked){
   return '<section class="preview-panel"><div class="public-label">✉ ZAMAN KAPSÜLÜ · KİLİTLİ</div><h3>'+esc(S.letter.title)+'</h3><p class="panel-subtitle">Açılacağı tarih: '+esc(date(S.letter.openDate))+'</p><div class="locked-panel"><span>⌑</span><h3>Bu mektup henüz açılmadı.</h3><p>Belirlediğin gün geldiğinde mektubun içeriği açılabilecek. Başlığı ve açılma tarihi sana görünür; mektubun metni o zamana kadar korunur.</p></div><div class="form-actions"><span class="form-hint">Mektup metni sunucuda açılma tarihine kadar okunamaz.</span><button class="small-button" data-delete-letter>Mektubu sil</button></div></section>';
  }
  return '<section class="preview-panel"><div class="public-label">✉ AÇILMIŞ MEKTUP</div><h3>'+esc(S.letter.title)+'</h3><p class="panel-subtitle">Açılma tarihi: '+esc(date(S.letter.openDate))+'</p><p style="white-space:pre-wrap;line-height:1.8">'+esc(S.letter.text)+'</p><div class="form-actions"><span class="form-hint">Bu mektup artık açılabilir.</span><button class="small-button" data-delete-letter>Mektubu sil</button></div></section>';
 }
 return '<form class="entry-form" id="letterForm"><h3>Gelecekteki kendine ne söylemek istersin?</h3><div class="form-field"><label>MEKTUP BAŞLIĞI</label><input name="title" maxlength="80" required placeholder="Sevgili gelecekteki ben…"></div><div class="form-grid"><div class="form-field"><label>AÇILMA TARİHİ</label><input name="openDate" type="date" min="'+tomorrow()+'" required></div><div class="form-field"><label>GİZLİLİK</label><input value="Yalnızca ben" disabled></div><div class="form-field full"><label>MEKTUBUN</label><textarea name="text" maxlength="3000" required placeholder="Bugün neler hissediyorsun? Gelecekteki kendine ne söylemek istersin?"></textarea></div></div><div class="form-actions"><span class="form-hint">Mektubun gövdesi açılma tarihine kadar sunucu tarafından gizli tutulur.</span><button class="small-button dark">Zaman kapsülünü oluştur</button></div></form>';
}
let communityPosts=[],publicItems=[],communityLoaded=false,communityLoading=false,publicProfileNames=new Map();
async function refreshCommunityPosts(){
 if(!db)return;
 const visibleLevels=publicUser()?["public","members"]:["public"];
 const [posts,memories,dates,dreams]=await Promise.all([
  db.from("community_posts").select("id,title,body,created_at,author_id").eq("is_hidden",false).order("created_at",{ascending:false}).limit(30),
  db.from("memories").select("id,title,body,memory_date,created_at,owner_id,visibility").in("visibility",visibleLevels).order("created_at",{ascending:false}).limit(20),
  db.from("special_dates").select("id,title,note,event_date,created_at,owner_id,visibility").in("visibility",visibleLevels).order("created_at",{ascending:false}).limit(20),
  db.from("dreams").select("id,title,note,target_date,created_at,owner_id,visibility").in("visibility",visibleLevels).order("created_at",{ascending:false}).limit(20)
 ]);
 const failed=[posts,memories,dates,dreams].find(x=>x.error);
 if(failed)throw failed.error;
 communityPosts=posts.data||[];
 const items=[
  ...(memories.data||[]).map(x=>({...x,kind:"ANI",body:x.body||"",displayDate:x.memory_date})),
  ...(dates.data||[]).map(x=>({...x,kind:"ÖZEL GÜN",body:x.note||"",displayDate:x.event_date})),
  ...(dreams.data||[]).map(x=>({...x,kind:"HAYAL",body:x.note||"",displayDate:x.target_date}))
 ];
 publicItems=items.sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at)));
 const ids=[...new Set([...communityPosts.map(x=>x.author_id),...publicItems.map(x=>x.owner_id)].filter(Boolean))];
 publicProfileNames=new Map();
 if(ids.length){
  const profileResult=await db.from("profiles").select("id,username,display_name").in("id",ids);
  if(profileResult.error)throw profileResult.error;
  publicProfileNames=new Map((profileResult.data||[]).map(x=>[x.id,x.display_name||x.username||"Zamantarlık üyesi"]));
 }
 communityLoaded=true;
}
function publicCommunity(){
 const posts=communityPosts.map(p=>'<article class="public-post"><div class="public-post-avatar">'+(p.author_id===authUser?.id?'S':'✳')+'</div><div class="public-post-content"><strong>'+esc(p.author_id===authUser?.id?'Sen':publicProfileNames.get(p.author_id)||'Zamantarlık üyesi')+' <span>· '+esc(date(String(p.created_at).slice(0,10)))+'</span></strong><h3>'+esc(p.title)+'</h3><p>'+esc(p.body)+'</p><small>HERKESE AÇIK TOPLULUK GÖNDERİSİ</small></div></article>').join('');
 const items=publicItems.map(x=>'<article class="public-post"><div class="public-post-avatar">'+(x.kind==="ANI"?'✎':x.kind==="ÖZEL GÜN"?'▦':'✧')+'</div><div class="public-post-content"><strong>'+esc(publicProfileNames.get(x.owner_id)||'Zamantarlık üyesi')+' <span>· '+esc(date(x.displayDate||String(x.created_at).slice(0,10)))+'</span></strong><h3>'+esc(x.title)+'</h3><p>'+esc(x.body)+'</p><small>'+esc(x.kind)+' · '+(x.visibility==="members"?"ÜYELERE AÇIK":"HERKESE AÇIK")+'</small></div></article>').join('');
 return '<section class="preview-panel"><div class="preview-toolbar"><h2>Herkese açık paylaşımlar</h2><span class="record-badge">ZİYARETÇİLERE AÇIK</span></div><p class="panel-subtitle">Yalnızca sahiplerinin yayınlanmasına izin verdiği gönderiler ve anılar burada görünür.</p>'+
 (posts||'<div class="community-access-note">Henüz topluluk gönderisi yok.</div>')+
 (items?'<div class="dm-list-heading">YAYINLANAN ANILAR, TARİHLER VE HAYALLER</div>'+items:'')+
 '</section>'+
 '<section class="preview-panel"><h3>Senin hikâyen de burada yer alabilir.</h3><p class="panel-subtitle">Yayınlamadan önce bu gönderinin herkese açık olacağını onaylaman gerekir.</p>'+
 '<form class="entry-form" id="communityPostForm"><div class="form-field"><label>GÖNDERİ BAŞLIĞI</label><input name="title" maxlength="140" required placeholder="Hikâyene bir başlık ver"></div><div class="form-field"><label>HİKÂYEN</label><textarea name="body" maxlength="5000" required placeholder="Paylaşmak istediğin anı, düşünceyi veya hikâyeyi anlat…"></textarea></div><label class="public-confirm"><input type="checkbox" name="publicConsent" required> Bu gönderiyi herkese açık olarak yayımladığımı anlıyorum.</label><div class="form-actions"><span class="form-hint">Özel anıların otomatik olarak burada görünmez.</span><button class="small-button dark">Herkese açık yayımla</button></div></form></section>'+
 '<div class="community-access-note">Gizli anılar, özel mektuplar ve kişisel tarihler bu alana otomatik aktarılmaz. Herkese açık paylaşım ayrı ve bilinçli bir seçimdir.</div>';
}
async function refreshDirectThreads(){
 if(!db||!publicUser())return;
 const memberships=await db.from("chat_room_members")
  .select("room_id,joined_at,chat_rooms!inner(id,title,room_type)")
  .eq("user_id",authUser.id).eq("chat_rooms.room_type","direct")
  .order("joined_at",{ascending:false}).limit(30);
 if(memberships.error)throw memberships.error;
 const roomIds=memberships.data.map(x=>x.room_id);
 if(!roomIds.length){dmThreads=[];dmLoaded=true;return}
 const peers=await db.from("chat_room_members").select("room_id,user_id")
  .in("room_id",roomIds).neq("user_id",authUser.id);
 if(peers.error)throw peers.error;
 const userIds=[...new Set(peers.data.map(x=>x.user_id))];
 const profiles=userIds.length?await db.from("profiles").select("id,username,display_name").in("id",userIds):{data:[],error:null};
 if(profiles.error)throw profiles.error;
 const byId=new Map(profiles.data.map(x=>[x.id,x]));
 dmThreads=memberships.data.map(x=>{
  const peer=peers.data.find(p=>p.room_id===x.room_id);
  const profile=peer?byId.get(peer.user_id):null;
  return {roomId:x.room_id,title:profile?.display_name||profile?.username||"Üye",username:profile?.username||""};
 });
 dmLoaded=true;
}
function dmThreadList(){
 if(!dmThreads.length)return '<div class="empty-panel">Henüz özel sohbetin yok. Bir üye ara ve ilk mesajını gönder.</div>';
 return dmThreads.map(x=>'<button class="dm-thread" data-direct-room="'+esc(x.roomId)+'" data-direct-title="'+esc(x.title)+'"><span class="dm-avatar">'+esc((x.title||"Ü").slice(0,1).toLocaleUpperCase("tr-TR"))+'</span><span><strong>'+esc(x.title)+'</strong><small>'+(x.username?"@"+esc(x.username):"Özel sohbet")+'</small></span><b>→</b></button>').join("");
}
function locked(title,description){return '<div class="locked-panel"><span>♧</span><h3>'+esc(title)+' üyelikle açılacak</h3><p>'+esc(description)+'</p><button class="button button-primary button-small" data-open="register">Ücretsiz üyelik oluştur ↗</button></div>'}
function profileView(){
 if(!authUser)return '<section class="preview-panel">'+locked("Profil ayarları","Profilini oluşturmak için önce misafir olarak içeri gir.")+'</section>';
 const p=profileCache||{};
 const member=publicUser();
 return (member?"":'<section class="preview-panel"><div class="preview-toolbar"><h2>Misafir profilin</h2><span class="record-badge">GEÇİCİ HESAP</span></div><p class="panel-subtitle">Sitede bulunduğun süre boyunca kendine bir görünen ad ve kullanıcı adı seçebilirsin. Bu bilgiler misafir hesabında saklanır. İstediğin zaman bu ekrandan kalıcı üyeliğe geçebilirsin.</p><button class="button button-primary button-small" data-open="register">E-posta ile kalıcı üyeliğe geç ↗</button></section>')+
 '<section class="preview-panel"><div class="preview-toolbar"><h2>Profil bilgilerin</h2><span class="record-badge">SANA AİT</span></div><p class="panel-subtitle">Profilin, içeriklerinin gizliliğinden ayrı yönetilir. Profilini üyelere açman anılarını otomatik olarak yayımlamaz.</p><form id="profileForm" class="entry-form"><div class="form-grid"><div class="form-field full"><label>GÖRÜNEN AD</label><input name="display_name" maxlength="60" minlength="1" value="'+esc(p.display_name||"")+'" required></div><div class="form-field full"><label>KULLANICI ADI</label><input name="username" maxlength="24" minlength="3" pattern="[a-z0-9_]{3,24}" value="'+esc(p.username||"")+'" placeholder="ornek_kullanici"><small class="field-help">3–24 karakter; küçük harf, rakam ve alt çizgi. Kullanıcı adına göre diğer üyeler seni bulabilir.</small></div><div class="form-field full"><label>KISA TANITIM</label><textarea name="bio" maxlength="280" placeholder="Kendinden kısaca bahset…">'+esc(p.bio||"")+'</textarea></div><div class="form-field full"><label>PROFİLİNİ KİMLER GÖREBİLİR?</label><select name="visibility"><option value="private" '+(p.visibility==="private"?"selected":"")+'>Yalnızca ben</option><option value="members" '+((p.visibility||"members")==="members"?"selected":"")+'>Üyeler</option><option value="public" '+(p.visibility==="public"?"selected":"")+'>Herkes</option></select></div></div><div class="form-actions"><span class="form-hint">Profil görünürlüğü, anıların için seçtiğin paylaşım ayarlarını değiştirmez.</span><button type="submit" class="small-button dark">Profili kaydet</button></div></form></section>'+
 '<section class="preview-panel"><h3>Gizlilik nasıl çalışır?</h3><p class="panel-subtitle">Profilini gizli tutarsan üye aramasında görünmezsin. Üyelere açarsan yalnızca kalıcı üyeler profilini bulabilir. Herkese açarsan ziyaretçiler de profil bilgilerini görebilir. Anıların, tarihlerinin ve mektuplarının görünürlüğü yine kendi ayarlarına bağlıdır.</p></section>'+
 '<section class="preview-panel danger-zone"><div class="preview-toolbar"><h3>'+(member?"Kalıcı üyeliğini sil":"Misafir hesabını sil")+'</h3><span class="record-badge">GERİ ALINAMAZ</span></div><p class="panel-subtitle">'+(member?"Bu işlem profilini, anılarını, özel tarihlerini, hayallerini, mektuplarını, topluluk gönderilerini, mesajlarını ve medya dosyalarını kalıcı olarak siler.":"Bu işlem misafir profilini ve bu hesapta saklanan bütün kayıtları kalıcı olarak siler.")+' Silme işlemi tamamlandığında hesabına yeniden erişemezsin.</p><button type="button" class="small-button danger" data-delete-account>Hesabımı sil</button></section>';
}
function memberChatSection(){
 if(!publicUser())return '<section class="preview-panel"><h3>Üyeler arası özel mesajlar</h3><p class="panel-subtitle">Ücretsiz üyelik oluşturarak diğer üyeleri bulabilir ve bire bir özel sohbet başlatabilirsin.</p><button class="button button-primary button-small" data-open="register">Ücretsiz hesap oluştur ↗</button></section>';
 return '<section class="preview-panel"><div class="preview-toolbar"><h2>Özel mesajların</h2><span class="record-badge">ÜYELERE ÖZEL</span></div><p class="panel-subtitle">Görünen ad veya kullanıcı adıyla bir üye ara. Aramada yalnızca profilini üyelere veya herkese açık yapmış kişiler çıkar.</p><form id="memberSearchForm" class="member-search"><input name="query" minlength="2" maxlength="50" placeholder="Örn. deniz veya @deniz" required><button class="button button-primary button-small">Üye ara</button></form><div id="memberSearchResults" class="member-search-results"></div><div class="dm-list-heading">SON SOHBETLER</div><div id="directThreads">'+dmThreadList()+'</div></section>'+
 '<section class="preview-panel" id="directChatPanel"><div class="preview-toolbar"><h2 id="directChatTitle">'+(currentDmRoom?esc(currentDmTitle):"Özel sohbet seç")+'</h2><span class="record-badge">ÖZEL</span></div><div id="directMessages" class="chat-messages">'+(currentDmRoom?'<div class="empty-panel">Mesajlar yükleniyor…</div>':'<div class="empty-panel">Bir üyeye tıklayarak özel sohbetini aç.</div>')+'</div><form id="directChatForm" class="chat-compose" '+(currentDmRoom?'':'hidden')+'><input name="message" maxlength="2000" placeholder="Özel mesajını yaz…" required><button class="button button-primary button-small">Gönder</button></form><div class="community-access-note">Özel sohbeti yalnızca o sohbetin iki üyesi okuyabilir. Mesajlar açık salonda veya herkese açık akışta gösterilmez.</div></section>';
}
function renderMemberSearchResults(members){
 const target=$("#memberSearchResults");if(!target)return;
 target.innerHTML=members.length?members.map(x=>'<button class="member-result" data-open-member="'+esc(x.user_id)+'" data-member-name="'+esc(x.display_name||x.username||"Üye")+'"><span class="dm-avatar">'+esc((x.display_name||x.username||"Ü").slice(0,1).toLocaleUpperCase("tr-TR"))+'</span><span><strong>'+esc(x.display_name||"Üye")+'</strong><small>'+(x.username?"@"+esc(x.username):"Zamantarlık üyesi")+'</small></span><b>Mesaj gönder →</b></button>').join(""):'<div class="empty-panel">Eşleşen üye bulunamadı. Kullanıcı adı veya görünen adın en az iki harfini dene.</div>';
}
function renderDirectMessages(items){
 const target=$("#directMessages");if(!target)return;
 target.innerHTML=items.length?items.map(x=>'<div class="chat-message '+(x.sender_id===authUser.id?"chat-self":"")+'"><div class="chat-avatar">'+esc((x.sender_display_name||"Ü").slice(0,1))+'</div><div class="chat-bubble"><strong>'+esc(x.sender_id===authUser.id?"Sen":x.sender_display_name||"Üye")+'</strong><p>'+esc(x.body)+'</p><small>'+esc(new Date(x.created_at).toLocaleString("tr-TR"))+'</small></div></div>').join(""):'<div class="empty-panel">Bu sohbetin ilk mesajını sen yazabilirsin.</div>';
 target.scrollTop=target.scrollHeight;
}
async function loadDirectMessages(roomId){
 if(!db||!authUser||!roomId)return;
 const result=await db.from("chat_messages").select("id,body,sender_id,sender_display_name,created_at")
  .eq("room_id",roomId).is("deleted_at",null).order("created_at",{ascending:true}).limit(100);
 if(result.error)throw result.error;
 renderDirectMessages(result.data||[]);
}
function subscribeDirectRoom(roomId){
 if(directChannels.has(roomId))return;
 const channel=db.channel("zamantarlik-dm-"+roomId)
  .on("postgres_changes",{event:"INSERT",schema:"public",table:"chat_messages",filter:"room_id=eq."+roomId},payload=>{
    if(currentDmRoom===roomId)loadDirectMessages(roomId).catch(err=>console.error(err));
  }).subscribe();
 directChannels.set(roomId,channel);
}
async function openDirectChat(userId,title,roomId=null){
 if(!db||!publicUser()){modalOpen("register");return}
 let id=roomId;
 if(!id){
  const result=await db.rpc("open_direct_room",{other_user_id:userId});
  if(result.error)throw result.error;
  id=result.data;
 }
 currentDmRoom=id;currentDmTitle=title||"Özel sohbet";
 dmLoaded=false;
 render("chat");
 await loadDirectMessages(id);
 subscribeDirectRoom(id);
 await refreshDirectThreads();
 const list=$("#directThreads");if(list)list.innerHTML=dmThreadList();
 $("#directChatTitle").textContent=currentDmTitle;
 $("#directChatForm").hidden=false;
 $("#directChatForm input")?.focus();
}
function publicChatMessagesHtml(){
 const samples=[{name:"Ece",text:"Herkese merhaba! Bugün burada olmak çok güzel. ☀"},{name:"Can",text:"Bir anı defterine ilk ne yazardınız?"},{name:"Duru",text:"Ben sanırım çocukluğumun yaz tatillerini yazardım. 🌿"}];
 const messages=(db&&authUser?chatDemoMessages:samples.concat(chatDemoMessages));
 return messages.map(m=>'<div class="chat-message '+(m.self?'chat-self':'')+'"><div class="chat-avatar">'+esc(m.name.slice(0,1))+'</div><div class="chat-bubble"><strong>'+esc(m.name)+'</strong><p>'+esc(m.text)+'</p></div></div>').join('');
}
function renderPublicChatMessages(){
 const target=$("#publicChatMessages");
 if(target)target.innerHTML=publicChatMessagesHtml()||'<div class="empty-panel">Açık salonda henüz mesaj yok.</div>';
}
function guestChat(){
return '<section class="preview-panel"><div class="preview-toolbar"><h2>Açık Salon</h2><span class="record-badge">MİSAFİR ERİŞİMİ</span></div><p class="panel-subtitle">Ziyaretçilerin misafir hesabıyla katılabildiği genel sohbet alanı.</p><div class="chat-messages" id="publicChatMessages">'+publicChatMessagesHtml()+'</div><form class="chat-compose" id="chatPreviewForm"><input name="message" maxlength="240" placeholder="Sohbete bir selam bırak…" required><button class="button button-primary button-small">Gönder</button></form><div class="community-access-note">'+(db?"Canlı salon: mesajlar açık odaya iletilir. Kişisel mesajlar bu alanda gösterilmez.":"Bu ekran yerel önizlemedir. Supabase bağlantısı tamamlandığında mesajlar ziyaretçilere canlı iletilir.")+'</div></section>'+
 memberChatSection();
}
function render(v){view=v;nav();let names={profile:["Profilim","Görünen adını ve profil görünürlüğünü yönet."],overview:["Hoş geldin, misafir.","Bugün saklamak istediğin küçük bir an var mı?"],memories:["Anı defterim","Küçük anlar, büyük hatıralar."],dates:["Özel günlerim","Senin için anlamı olan tarihler."],dreams:["Hayallerim","Yarın için kendine bir yer aç."],letters:["Geleceğe mektup","Bugünkü senden yarına bir selam."],community:["Topluluk","Birlikte paylaşmak isteyenler için."],chat:["Sohbet","Yeni dostluklar için güvenli bir alan."]};$("#previewTitle").textContent=names[v][0];$("#previewSubtitle").textContent=names[v][1];let h="";
if(v==="overview"){h=overview();const greeting=profileCache?.display_name||authUser?.user_metadata?.display_name||authUser?.email?.split("@")[0];if(greeting){names.overview[0]="Hoş geldin, "+greeting+".";$("#previewTitle").textContent=names.overview[0];}}
if(v==="profile")h=profileView();
if(v==="memories")h=bar("Anı defterim",publicUser()?S.memories.length+" anı":guestCreatedToday("memories")+"/1 bugün")+((!publicUser()&&S.memories.length>=3)?'<div class="guest-limit-banner"><div><strong>Misafir anı sınırına ulaştın.</strong><p>Daha fazla anı için ücretsiz hesabını oluştur.</p></div><button data-open="register">Üyeliğe geç ↗</button></div>':'<div class="preview-toolbar"><span></span><button class="preview-add" data-action="memory">+ Anı ekle</button></div>')+list(S.memories,"ANI","İlk anın için yer hazır","Bir fotoğrafın arkasındaki hikâyeyi ya da aklında kalan bir günü yaz.");
if(v==="dates")h=bar("Özel günlerim",publicUser()?S.dates.length+" tarih":guestCreatedToday("dates")+"/1 bugün")+'<div class="preview-toolbar"><span></span><button class="preview-add" data-action="date">+ Tarih ekle</button></div>'+list([...S.dates].sort((a,b)=>a.date.localeCompare(b.date)),"TAKVİM","Takviminde henüz özel gün yok","Senin için anlamı olan bir tarihi ekle.");
if(v==="dreams")h=bar("Hayallerim",S.dreams.length+(publicUser()?" hedef":"/1 hedef"))+'<div class="preview-toolbar"><span></span><button class="preview-add" data-action="dream">+ Hayal yaz</button></div>'+list(S.dreams,"HEDEF","Bir hayale yer aç","Bir gün yapmak, görmek veya başarmak istediğin şeyi yaz.");
if(v==="letters")h=bar("Geleceğe mektup","1 taslak hakkı")+letter();
if(v==="community"){
 h=publicCommunity();
 if(db&&authUser&&!communityLoaded&&!communityLoading){
  communityLoading=true;
  refreshCommunityPosts().then(()=>{if(view==="community")$("#previewContent").innerHTML=publicCommunity()}).catch(err=>{console.error(err);toast("Topluluk gönderileri yüklenemedi.")}).finally(()=>{communityLoading=false});
 }
}
if(v==="chat"){
 h=guestChat();
 if(db&&authUser&&!chatLoaded&&!chatLoading){
  chatLoading=true;
  refreshPublicChat().then(()=>{subscribePublicChat();if(view==="chat")$("#previewContent").innerHTML=guestChat()}).catch(err=>{console.error(err);toast("Açık salon mesajları yüklenemedi.")}).finally(()=>{chatLoading=false});
 }
 if(db&&publicUser()&&!dmLoaded&&!dmLoading){
  dmLoading=true;
  refreshDirectThreads().then(()=>{const list=$("#directThreads");if(view==="chat"&&list)list.innerHTML=dmThreadList()}).catch(err=>{console.error(err);toast("Özel sohbet listesi yüklenemedi.")}).finally(()=>{dmLoading=false});
 }
}
$("#previewContent").innerHTML=h}
function guestHasName(){const n=String(profileCache?.display_name||authUser?.user_metadata?.display_name||"").trim();return !!n&&!["misafir","zamantarlık üyesi","zamantarlık kullanıcısı"].includes(n.toLocaleLowerCase("tr-TR"))}
function openEntry(k){let key=cfg[k][6];if(!publicUser()&&guestCreatedToday(key)>=1){toast("Bugünkü misafir hakkını kullandın. Yarın yeniden ekleyebilirsin veya kalıcı üyeliğe geçebilirsin.");modalOpen("register");return}if(authUser?.is_anonymous&&!guestHasName()){pendingEntryKind=k;modalOpen("guest-name");return}let f=form(k);if(view==="overview")$("#previewContent").insertAdjacentHTML("afterbegin",f);else $("#previewContent").innerHTML=f+$("#previewContent").innerHTML;$("#entryForm input")?.focus()}
function modalOpen(m){
mode=m;
const privacy=m==="privacy", reg=m==="register", setpass=m==="set-password", guestName=m==="guest-name";
const upgrade=reg&&!!authUser?.is_anonymous, existingTransfer=m==="existing-account-transfer";
const guestUpgrade=upgrade||existingTransfer;
$("#modalEyebrow").textContent=guestName?"MİSAFİR PROFİLİ":privacy?"GİZLİLİK YAKLAŞIMIMIZ":setpass?"HESAP GÜVENLİĞİ":guestUpgrade?"KALICI ÜYELİK":reg?"KENDİ ZAMAN KÖŞEN":"YENİDEN HOŞ GELDİN";
$("#modalTitle").textContent=guestName?"Sana nasıl hitap edelim?":privacy?"Anıların senin kontrolünde.":setpass?"Şifreni belirle.":upgrade?"Misafir hesabını kalıcı üyeliğe çevir.":existingTransfer?"Mevcut üyeliğine kayıtlarını aktar.":reg?"Kendi alanını oluştur.":"Zaman köşene dön.";
$("#modalDescription").textContent=guestName?"Yazılarını isminle saklayalım. Yalnızca ismini yazman yeterli; e-posta veya kullanıcı adı istemiyoruz.":privacy?"Yeni içerikler varsayılan olarak özel tutulur. Her anı için görünürlüğü ayrı ayrı seçebilir; herkese açık, yalnızca üyeler, seçtiğin kişiler veya sadece kendin için ayarlayabilirsin. Gizli içerikler herkese açık alanlarda gösterilmez.":setpass?("Doğruladığın e-posta adresi: "+(authUser?.email||"belirlenemedi")+". Şimdi bu hesaba giriş yapmak için bir şifre belirle."):upgrade?"Yeni bir e-posta adresi gir. Adresini doğruladıktan sonra bu misafir hesabın kalıcı üyeliğe dönüşecek; kayıtların aynı yerde kalacak.":existingTransfer?"Bu e-posta zaten kayıtlı. Mevcut üyeliğinin şifresini gir; misafir kayıtlarını o hesaba aktaralım.":reg?"Anılarını biriktirmek için sana ait bir hesap aç.":"Sakladığın anılar seni bekliyor.";
$("#authForm").hidden=privacy;
$("#modalSwitch").hidden=privacy||setpass||guestUpgrade||guestName;
$("#modalDisclaimer").textContent=guestName?"İsmin yalnızca bu misafir profilinde görünen ad olarak kullanılacak.":privacy?"Gizlilik ve erişim kuralları veritabanı politikalarıyla korunacak.":!db?"Supabase bağlantısı henüz yapılandırılmadı. Bu ekranda gönderdiğin bilgiler işlenmez.":upgrade?"Yeni e-posta adresine doğrulama bağlantısı göndereceğiz. Hesabın doğrulanana kadar misafir olarak kullanılabilir.":existingTransfer?"Giriş bilgilerin yalnızca Supabase Auth tarafından doğrulanır. Aktarım bitince misafir hesabın otomatik silinmez.":setpass?("Bu şifre "+(authUser?.email||"doğrulanmış e-posta adresi")+" hesabına kaydedilecek."):"E-posta doğrulaması Supabase tarafından yönetilir.";
$("#nameField").hidden=(!reg&&!guestName)||guestUpgrade;
$("#nameField").childNodes[0].textContent=guestName?"İsmin":"Adın veya kullanıcı adın";
$("#authDisplayName").value=guestName?(profileCache?.display_name||""):"";
$("#authDisplayName").required=guestName||(reg&&!guestUpgrade);
$("#authDisplayName").placeholder=guestName?"Örn. Nuri":"Nasıl hitap edelim?";
$("#emailField").hidden=privacy||setpass||guestName;
$("#passwordField").hidden=privacy||guestName||upgrade;
$("#authEmail").required=!privacy&&!setpass&&!guestName;
$("#authPassword").required=!privacy&&!guestName&&!upgrade;
$("#authPassword").autocomplete=existingTransfer||m==="login"?"current-password":"new-password";
$("#authPassword").placeholder=existingTransfer||m==="login"?"Mevcut hesabının şifresi":"En az 8 karakter";
$("#passwordField").childNodes[0].textContent=existingTransfer||m==="login"?"Mevcut üyelik şifren":"Şifren";
if(guestUpgrade)$("#authPassword").value="";
$("#authSubmit").textContent=guestName?"Devam et":setpass?"Şifreyi kaydet":upgrade?"E-postamı doğrula":existingTransfer?"Giriş yap ve kayıtları aktar":reg?"Hesap oluştur":"Giriş yap";
$("#modalBackdrop").hidden=false;
document.body.style.overflow="hidden";
}
function modalClose(){$("#modalBackdrop").hidden=true;document.body.style.overflow=""}
$("#startGuest").addEventListener("click",enter);$("#startGuest2").addEventListener("click",enter);$("#startGuest3").addEventListener("click",enter);
$("#backHome").addEventListener("click",e=>{e.preventDefault();home()});$("#previewHome").addEventListener("click",home);
$("#previewSignOut").addEventListener("click",async()=>{
 if(db){const result=await db.auth.signOut({scope:"local"});if(result.error){toast(result.error.message);return}}
 authUser=null;switchStorage(null,false);currentDmRoom=null;currentDmTitle="";dmThreads=[];dmLoaded=false;chatLoaded=false;chatDemoMessages=[];
 if(chatChannel&&db){await db.removeChannel(chatChannel);chatChannel=null}
 for(const ch of directChannels.values()){if(db)await db.removeChannel(ch)}
 directChannels.clear();home();toast("Hesabından güvenli çıkış yaptın.");
});
$("#previewGuestMode").addEventListener("click",async()=>{
 if(!db){toast("Misafir hesabı için bağlantı kurulması gerekiyor.");return}
 const confirmed=confirm("Kalıcı hesabından çıkıp yeni bir misafir oturumu açılacak. Kalıcı hesabındaki kayıtların silinmeyecek; daha sonra e-posta ve şifrenle tekrar giriş yapabilirsin. Devam edilsin mi?");
 if(!confirmed)return;
 const signOut=await db.auth.signOut({scope:"local"});
 if(signOut.error){toast(signOut.error.message);return}
 authUser=null;switchStorage(null,false);
 const guest=await db.auth.signInAnonymously();
 if(guest.error){toast("Misafir oturumu açılamadı: "+guest.error.message);home();return}
 authUser=guest.data.user;switchStorage(authUser,false);
 try{
  await pullCloudData();await refreshAdminLink();
  currentDmRoom=null;currentDmTitle="";dmThreads=[];dmLoaded=false;chatLoaded=false;chatDemoMessages=[];
  if(chatChannel){await db.removeChannel(chatChannel);chatChannel=null}
  for(const ch of directChannels.values())await db.removeChannel(ch);
  directChannels.clear();updateAccountUI();render("overview");
  toast("Misafir oturumun açıldı. Kalıcı hesabın güvende.");
 }catch(err){console.error(err);toast(err.message||"Misafir hesabı yüklenemedi.")}
});
$("#previewNav").addEventListener("click",e=>{let b=e.target.closest("[data-view]");if(b)render(b.dataset.view)});
document.addEventListener("click",e=>{const dm=e.target.closest("[data-open-member]");if(dm){openDirectChat(dm.dataset.openMember,dm.dataset.memberName).catch(err=>{console.error(err);toast(err.message||"Sohbet açılamadı.")});return}const thread=e.target.closest("[data-direct-room]");if(thread){openDirectChat(null,thread.dataset.directTitle,thread.dataset.directRoom).catch(err=>toast(err.message));return}let o=e.target.closest("[data-open]");if(o){e.preventDefault();modalOpen(o.dataset.open);return}let a=e.target.closest("[data-action]");if(a){if(a.dataset.action==="letter")render("letters");else openEntry(a.dataset.action)}if(e.target.closest("[data-cancel]"))render(view);const removeContent=e.target.closest("[data-delete-content]");
 if(removeContent){
  if(!confirm("Bu kaydı silmek istiyor musun?"))return;
  (async()=>{
   const kind=removeContent.dataset.contentKind,id=removeContent.dataset.contentId;
   const map={memory:["memories","memories"],date:["special_dates","dates"],dream:["dreams","dreams"]};
   const pair=map[kind];if(!pair)return;
   if(db&&authUser){const result=await db.from(pair[0]).delete().eq("id",id);if(result.error)throw result.error}
   S[pair[1]]=S[pair[1]].filter(x=>x.id!==id);
   save();render(view);toast("Kayıt silindi.");
  })().catch(err=>{console.error(err);toast("Kayıt silinemedi: "+err.message)});
  return;
 }
 if(e.target.closest("[data-delete-letter]")&&confirm("Mektubu silmek istiyor musun?")){
 (async()=>{
  const id=S.letter?.id;
  if(db&&authUser&&id){
   const [body,index]=await Promise.all([
    db.from("future_letters").delete().eq("id",id),
    db.from("future_letter_index").delete().eq("id",id)
   ]);
   if(body.error||index.error){toast((body.error||index.error).message||"Mektup silinemedi.");return}
  }
  S.letter=null;
  if(save()){render("letters");toast("Mektup silindi.")}
 })().catch(err=>{console.error(err);toast("Mektup silinemedi: "+err.message)});
}});
$("#previewContent").addEventListener("submit",async e=>{e.preventDefault();let f=e.target,d=new FormData(f);if(f.id==="profileForm"){
 if(!db||!authUser)return toast("Profilini kaydetmek için önce misafir veya üye oturumu açmalısın.");
 const username=String(d.get("username")||"").trim().toLowerCase();
 const display_name=String(d.get("display_name")||"").trim();
 const bio=String(d.get("bio")||"").trim();
 const visibility=String(d.get("visibility")||"members");
 if(username&&!/^[a-z0-9_]{3,24}$/.test(username))return toast("Kullanıcı adı 3–24 karakter olmalı; küçük harf, rakam ve alt çizgi kullan.");
 const result=await db.from("profiles").update({username:username||null,display_name,bio,visibility,updated_at:new Date().toISOString()}).eq("id",authUser.id);
 if(result.error){toast(result.error.message.includes("duplicate")?"Bu kullanıcı adı alınmış.":result.error.message);return}
 profileCache={username,display_name,bio,visibility};updateAccountUI();render("profile");toast("Profil ayarların kaydedildi.");return;
 }
 if(f.id==="memberSearchForm"){
 const query=String(d.get("query")||"").trim().replace(/^@/,"");
 if(query.length<2)return toast("En az iki karakter yaz.");
 const box=$("#memberSearchResults");if(box)box.innerHTML='<div class="empty-panel">Üyeler aranıyor…</div>';
 const result=await db.rpc("search_members",{search_text:query});
 if(result.error){toast(result.error.message);return}
 renderMemberSearchResults(result.data||[]);
 return;
 }
 if(f.id==="directChatForm"){
 const message=String(d.get("message")||"").trim();if(!message||!currentDmRoom)return;
 try{await sendChatMessage(message,currentDmRoom);f.reset();await loadDirectMessages(currentDmRoom)}
 catch(err){toast("Özel mesaj gönderilemedi: "+err.message)}
 return;
 }
 if(f.id==="entryForm"){let k=f.dataset.kind,key=cfg[k][6];if(!publicUser()&&guestCreatedToday(key)>=1)return toast("Bugünkü misafir hakkını kullandın. Yarın yeniden ekleyebilirsin.");let title=String(d.get("title")||"").trim();if(!title)return;S[key].push({id:newId(),title,text:String(d.get("text")||"").trim(),date:String(d.get("date")||""),visibility:String(d.get("visibility")||"private"),createdAt:new Date().toISOString()});const created=S[key][S[key].length-1];if(save()){try{await saveCloudItem(k,created);render(k==="memory"?"memories":k==="date"?"dates":"dreams");toast(db&&authUser?"Kaydın hesabına güvenle eklendi.":"Güzel bir iz bıraktın. Bu tarayıcıda saklandı.")}catch(err){console.error(err);if(publicUser())S[key]=S[key].filter(x=>x.id!==created.id);render(k==="memory"?"memories":k==="date"?"dates":"dreams");toast(publicUser()?"Buluta kaydedilemedi; kayıt geri alındı: "+err.message:"Bulut eşitlemesi başarısız; misafir kaydın bu tarayıcıda kaldı.")}}}
if(f.id==="communityPostForm"){
 let title=String(d.get("title")||"").trim(),body=String(d.get("body")||"").trim(),consent=d.get("publicConsent")==="on";
 if(!title||!body||!consent)return toast("Yayımlamadan önce açık paylaşım onayını işaretle.");
 if(db&&authUser){
  const {error}=await db.rpc("publish_community_post",{post_title:title,post_body:body,public_consent:consent});
  if(error){console.error(error);return toast("Gönderi yayımlanamadı: "+error.message)}
  await refreshCommunityPosts();$("#previewContent").innerHTML=publicCommunity();toast("Gönderin herkese açık olarak yayımlandı.");
 }else{
  communityPosts.unshift({id:newId(),title,body,created_at:new Date().toISOString(),author_id:null});
  render("community");toast("Bu yerel önizlemedir; gerçek yayın için Supabase bağlantısı gerekir.");
 }
 }if(f.id==="chatPreviewForm"){let message=String(d.get("message")||"").trim();if(message){if(db&&authUser){try{await sendChatMessage(message);await refreshPublicChat();$("#previewContent").querySelector("#chatPreviewForm input").value="";renderPublicChatMessages();toast("Mesajın açık salona gönderildi.")}catch(err){console.error(err);toast("Mesaj gönderilemedi: "+(err.message||"bağlantı hatası"))}}else{chatDemoMessages.push({name:"Misafir",text:message,self:true});render("chat");toast("Mesajın yalnızca bu önizlemede gösterildi; canlı sohbet henüz bağlı değil.")}}}if(f.id==="letterForm"){let openDate=String(d.get("openDate")||"");if(!openDate||openDate<=today())return toast("Yarından sonraki bir tarih seç.");S.letter={id:newId(),title:String(d.get("title")||"").trim(),text:String(d.get("text")||"").trim(),openDate,isLocked:openDate>today()};if(save()){try{await saveCloudItem("letter",S.letter);render("letters");toast(db&&authUser?"Mektubun özel hesabına güvenle kaydedildi.":"Mektup taslağın bu tarayıcıda saklandı.")}catch(err){console.error(err);if(publicUser())S.letter=null;render("letters");toast(publicUser()?"Mektup buluta kaydedilemedi; taslak geri alındı: "+err.message:"Mektup buluta eşitlenemedi; tarayıcı taslağın korundu.")}}}});
function closeDeleteAccountDialog(){
 $("#deleteAccountBackdrop").hidden=true;
 document.body.style.overflow="";
}
document.addEventListener("click",e=>{
 const trigger=e.target.closest("[data-delete-account]");
 if(!trigger)return;
 if(!db||!authUser){toast("Hesap silme için Supabase oturumu gerekli.");return}
 const member=publicUser();
 $("#deleteAccountWarning").textContent=member
  ?"Kalıcı üyeliğin, profilin, anıların, özel tarihler, hayaller, geleceğe mektupların, topluluk gönderilerin, sohbet mesajların ve medya dosyaların silinecek. Bu işlem geri alınamaz."
  :"Misafir hesabın, profilin ve bu hesapta tuttuğun bütün kayıtlar silinecek. Bu işlem geri alınamaz.";
 $("#deleteAccountPasswordWrap").hidden=!member;
 $("#deleteAccountPassword").required=member;
 $("#deleteAccountPassword").value="";
 $("#deleteAccountPhrase").value="";
 $("#deleteAccountSubmit").disabled=false;
 $("#deleteAccountSubmit").textContent="Hesabımı kalıcı olarak sil";
 $("#deleteAccountBackdrop").hidden=false;
 document.body.style.overflow="hidden";
 setTimeout(()=>{(member?$("#deleteAccountPassword"):$("#deleteAccountPhrase")).focus()},0);
});
$("#deleteAccountClose").addEventListener("click",closeDeleteAccountDialog);
$("#deleteAccountBackdrop").addEventListener("click",e=>{
 if(e.target.id==="deleteAccountBackdrop")closeDeleteAccountDialog();
});
$("#deleteAccountForm").addEventListener("submit",async e=>{
 e.preventDefault();
 if(!db||!authUser)return toast("Hesap oturumu bulunamadı. Sayfayı yenileyip tekrar giriş yap.");
 const phrase=$("#deleteAccountPhrase").value.trim();
 if(phrase!=="HESABIMI SİL")return toast("Onay metnini tam olarak HESABIMI SİL şeklinde yaz.");
 const accountId=authUser.id;
 const member=publicUser();
 const button=$("#deleteAccountSubmit");
 button.disabled=true;
 button.textContent="Güvenli biçimde siliniyor…";
 try{
  if(member){
   const email=authUser.email;
   const password=$("#deleteAccountPassword").value;
   if(!email)throw new Error("Hesabında doğrulanmış e-posta adresi bulunamadı.");
   if(!password)throw new Error("Devam etmek için mevcut şifreni yaz.");
   const {data,error}=await db.auth.signInWithPassword({email,password});
   if(error)throw new Error("Şifre doğrulanamadı. Şifreni kontrol edip yeniden dene.");
   if(!data.user||data.user.id!==accountId)throw new Error("Güvenlik doğrulaması beklenen hesapla eşleşmedi.");
   authUser=data.user;
  }
  const {data,error}=await db.functions.invoke("delete-account",{body:{confirmation:"HESABIMI SİL"}});
  if(error){
   let message=error.message||"Sunucu hesap silme işlemini tamamlayamadı.";
   try{
    const response=error.context;
    if(response&&typeof response.clone==="function"){
     const details=await response.clone().json();
     if(details&&details.error)message=details.error;
    }
   }catch(_){}
   throw new Error(message);
  }
  if(!data||data.ok!==true)throw new Error("Sunucu hesap silme işlemini doğrulamadı.");
  const scopedStorageKey=K+":"+accountId;
  try{await db.auth.signOut({scope:"local"})}catch(signOutError){console.warn("Yerel oturum temizlenemedi:",signOutError)}
  localStorage.removeItem(scopedStorageKey);
  localStorage.removeItem(PENDING_PASSWORD_KEY);
  authUser=null;
  profileCache=null;
  S=readState(K);
  storageKey=K;
  currentDmRoom=null;currentDmTitle="";dmThreads=[];dmLoaded=false;dmLoading=false;
  chatLoaded=false;chatLoading=false;chatDemoMessages=[];
  closeDeleteAccountDialog();
  home();
  toast("Hesabın ve hesabına bağlı veriler kalıcı olarak silindi.");
 }catch(err){
  console.error("Hesap silme işlemi:",err);
  toast(err.message||"Hesap silinemedi. Lütfen tekrar dene.");
 }finally{
  if(!$("#deleteAccountBackdrop").hidden){
   button.disabled=false;
   button.textContent="Hesabımı kalıcı olarak sil";
  }
 }
});
$("#modalClose").addEventListener("click",modalClose);$("#modalBackdrop").addEventListener("click",e=>{if(e.target.id==="modalBackdrop")modalClose()});$("#modalSwitch").addEventListener("click",()=>modalOpen(mode==="register"?"login":"register"));
$("#authForm").addEventListener("submit",async e=>{
 e.preventDefault();
 if(!db){toast("Önce Supabase bağlantısı kurulmalı. README dosyasındaki kurulum adımlarını izleyebilirsin.");return}
 const email=$("#authEmail").value.trim(),password=$("#authPassword").value,displayName=$("#authDisplayName").value.trim();
 const button=$("#authSubmit");button.disabled=true;button.textContent="İşleniyor…";
 try{
  if(mode==="guest-name"){
    if(!displayName)return toast("Lütfen ismini yaz.");
    if(db&&authUser){
      const {error}=await db.from("profiles").update({display_name:displayName,updated_at:new Date().toISOString()}).eq("id",authUser.id);
      if(error)throw error;
      const {error:metaError}=await db.auth.updateUser({data:{display_name:displayName}});
      if(metaError)throw metaError;
      authUser=(await db.auth.getUser()).data.user||authUser;
    }
    profileCache={...(profileCache||{}),display_name:displayName};
    modalClose();updateAccountUI();const next=pendingEntryKind;pendingEntryKind=null;if(next)openEntry(next);return;
  }
  if(mode==="set-password"){
    const {error}=await db.auth.updateUser({password});
    if(error)throw error;
    const {data:refreshData,error:refreshError}=await db.auth.refreshSession();
    if(refreshError)throw refreshError;
    authUser=refreshData.session?.user||null;
    if(!authUser||authUser.is_anonymous)throw new Error("Hesap doğrulandı ancak oturum yenilenemedi. Sayfayı yenileyip tekrar kontrol et.");
    switchStorage(authUser,false);
    localStorage.removeItem(PENDING_PASSWORD_KEY);
    await pullCloudData();
    modalClose();updateAccountUI();toast("Hesabın kalıcı üyeliğe dönüştü. Anıların aynı hesapta kaldı.");render(view);return;
  }
  if(mode==="login"){
    const {data,error}=await db.auth.signInWithPassword({email,password});
    if(error)throw error;
    authUser=data.user;switchStorage(authUser,false);await pullCloudData();modalClose();enter();toast("Yeniden hoş geldin.");return;
  }
  if(mode==="register"&&authUser?.is_anonymous){
    // Local-only legacy rows are inserted only when their IDs are not already in
    // the cloud. Existing cloud rows are never upserted, so guest quota triggers
    // cannot reject a repeat write to a row that is already saved.
    await pushLocalToCloud();

    if(!email)throw new Error("E-posta adresini yaz.");
    const {data:guestSessionData,error:guestSessionError}=await db.auth.getSession();
    if(guestSessionError)throw guestSessionError;
    const guestSession=guestSessionData.session;
    if(!guestSession?.user?.is_anonymous||!guestSession.access_token||!guestSession.refresh_token){
      throw new Error("Misafir oturumu doğrulanamadı. Sayfayı yenileyip tekrar dene.");
    }

    const {data:linkedData,error:linkError}=await db.auth.updateUser(
      {email},
      {emailRedirectTo:location.origin+location.pathname}
    );

    if(!linkError){
      localStorage.setItem(PENDING_PASSWORD_KEY,"1");
      authUser=linkedData.user||authUser;
      try{
        const {data:refreshed,error:refreshError}=await db.auth.refreshSession();
        if(!refreshError&&refreshed.session?.user)authUser=refreshed.session.user;
      }catch(refreshError){
        console.warn("E-posta bağlantısı sonrası oturum yenilenemedi:",refreshError);
      }

      if(authUser&&!authUser.is_anonymous){
        switchStorage(authUser,false);
        await pullCloudData();
        modalClose();
        modalOpen("set-password");
        toast("E-posta bağlandı. Şimdi kalıcı hesabının şifresini belirle.");
      }else{
        modalClose();
        toast("Doğrulama bağlantısını e-posta adresine gönderdik. Bağlantıyı açınca şifreni belirleyebilirsin.");
      }
      return;
    }

    const emailAlreadyUsed=
      linkError.code==="email_exists"||
      linkError.status===422||
      /already registered|already been registered|email.*(exists|in use)/i.test(linkError.message||"");

    if(!emailAlreadyUsed)throw linkError;

    modalOpen("existing-account-transfer");
    $("#authEmail").value=email;
    toast("Bu e-posta zaten üyemize ait. Mevcut hesabının şifresini gir.");
    return;
  }

  if(mode==="existing-account-transfer"&&authUser?.is_anonymous){
    const {data:guestSessionData,error:guestSessionError}=await db.auth.getSession();
    if(guestSessionError)throw guestSessionError;
    const guestSession=guestSessionData.session;
    if(!guestSession?.user?.is_anonymous||!guestSession.access_token||!guestSession.refresh_token){
      throw new Error("Misafir oturumu doğrulanamadı. Sayfayı yenileyip tekrar dene.");
    }

    const {data:memberData,error:memberLoginError}=await db.auth.signInWithPassword({email,password});
    if(memberLoginError)throw new Error("Mevcut üyeliğe giriş yapılamadı. E-posta adresini ve şifreni kontrol et.");
    if(!memberData.user||memberData.user.is_anonymous){
      throw new Error("Kalıcı üyelik doğrulanamadı.");
    }
    if(!memberData.session?.access_token){
      throw new Error("Kalıcı üyelik oturumu alınamadı. Güvenlik için yeniden giriş yap.");
    }

    authUser=memberData.user;
    const {data:transferData,error:transferError}=await db.functions.invoke("transfer-guest-data",{
      body:{guestAccessToken:guestSession.access_token},
      headers:{Authorization:"Bearer "+memberData.session.access_token}
    });

    if(transferError||!transferData?.ok){
      let message=transferData?.error||transferError?.message||"Kayıt aktarımı tamamlanamadı.";
      try{
        const response=transferError?.context;
        if(response&&typeof response.clone==="function"){
          const details=await response.clone().json();
          if(details?.error)message=details.error;
        }
      }catch(_){}
      try{
        const restored=await db.auth.setSession({
          access_token:guestSession.access_token,
          refresh_token:guestSession.refresh_token
        });
        if(!restored.error&&restored.data.user){
          authUser=restored.data.user;
          switchStorage(authUser,false);
          await pullCloudData();
        }
      }catch(restoreError){
        console.error("Misafir oturumu geri yüklenemedi:",restoreError);
      }
      throw new Error(message+" Misafir hesabındaki kayıtlar silinmedi.");
    }

    authUser=memberData.user;
    switchStorage(authUser,false);
    await pullCloudData();
    modalClose();
    updateAccountUI();
    render(view);
    const counts=transferData.transferred||{};
    const total=Object.values(counts).reduce((sum,value)=>sum+(typeof value==="number"?value:0),0);
    toast("Aktarım tamamlandı. "+total+" kayıt mevcut üyeliğine taşındı. Misafir hesabın şimdilik korundu.");
    return;
  }
  const {data,error}=await db.auth.signUp({email,password,options:{data:{display_name:displayName||"Zamantarlık üyesi"},emailRedirectTo:location.origin+location.pathname}});
  if(error)throw error;
  if(data.session){authUser=data.user;await pullCloudData();modalClose();enter();toast("Zamantarlık'a hoş geldin.");}
  else{modalClose();toast("Kayıt alındı. E-posta adresini doğruladıktan sonra giriş yapabilirsin.");}
 }catch(err){console.error(err);toast(err.message||"İşlem tamamlanamadı. Bilgilerini kontrol et.")}
 finally{button.disabled=false;button.textContent=mode==="set-password"?"Şifreyi kaydet":mode==="login"?"Giriş yap":mode==="register"&&authUser?.is_anonymous?"E-postamı doğrula":mode==="existing-account-transfer"?"Giriş yap ve kayıtları aktar":authUser?.is_anonymous?"E-postamı doğrula":"Hesap oluştur"}
});
$("#mobileMenuButton").addEventListener("click",()=>{$(".main-nav").classList.toggle("open")});$$(".main-nav a").forEach(a=>a.addEventListener("click",()=>$(".main-nav").classList.remove("open")));
document.addEventListener("keydown",e=>{if(e.key==="Escape"){if(!$("#deleteAccountBackdrop").hidden)closeDeleteAccountDialog();else if(!$("#modalBackdrop").hidden)modalClose()}});$("#yearNow").textContent=new Date().getFullYear();
initializeCloud().catch(err=>{console.error("Zamantarlık Supabase bağlantısı:",err);toast("Hesap bağlantısı kurulamadı. Supabase ayarlarını kontrol et.")});
})();