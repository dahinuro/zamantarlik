(()=>{
"use strict";
const $=s=>document.querySelector(s);
const C=window.ZAMANTARLIK_CONFIG||{};
const db=window.supabase?.createClient&&C.url&&C.publishableKey?window.supabase.createClient(C.url,C.publishableKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}}):null;
const LOBBY="11111111-1111-4111-8111-111111111111";
let user=null,role=null,timer;
function esc(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function toast(s){const e=$("#adminToast");e.textContent=s;e.classList.add("show");clearTimeout(timer);timer=setTimeout(()=>e.classList.remove("show"),2800)}
function fmt(v){return v?new Intl.DateTimeFormat("tr-TR",{dateStyle:"medium",timeStyle:"short"}).format(new Date(v)):"—"}
function empty(s){return '<div class="admin-empty">'+esc(s)+'</div>'}
function gate(t,s){$("#adminDashboard").hidden=true;$("#adminGate").hidden=false;$("#gateTitle").textContent=t;$("#gateText").textContent=s}
async function count(table,fn){let q=db.from(table).select("id",{count:"exact",head:true});if(fn)q=fn(q);const r=await q;if(r.error)throw r.error;return r.count||0}
async function stats(){const x=await Promise.all([count("community_posts",q=>q.eq("is_hidden",false)),count("content_reports",q=>q.eq("status","open")),count("chat_messages",q=>q.eq("room_id",LOBBY).is("deleted_at",null))]);$("#statPosts").textContent=x[0];$("#statReports").textContent=x[1];$("#statMessages").textContent=x[2]}
async function reports(){
 $("#reportsList").innerHTML=empty("Şikâyetler yükleniyor…");
 const r=await db.from("content_reports").select("id,target_type,target_id,reason,status,created_at").in("status",["open","reviewing"]).order("created_at",{ascending:false}).limit(40);
 if(r.error)throw r.error;
 $("#reportsList").innerHTML=r.data.length?r.data.map(x=>'<article class="admin-item"><div class="admin-item-main"><strong>'+esc(x.target_type)+' · '+esc(x.target_id)+'</strong><p>'+esc(x.reason)+'</p><div class="admin-meta">'+fmt(x.created_at)+' · '+esc(x.id)+'</div></div><div class="admin-actions"><span class="admin-status">'+esc(x.status.toLocaleUpperCase("tr-TR"))+'</span><button class="admin-action" data-report-status="reviewing" data-id="'+esc(x.id)+'">İncele</button><button class="admin-action" data-report-status="resolved" data-id="'+esc(x.id)+'">Çözüldü</button><button class="admin-action warn" data-report-status="dismissed" data-id="'+esc(x.id)+'">Reddet</button></div></article>').join(""):empty("Açık şikâyet bulunmuyor.");
}
async function posts(){
 $("#postsList").innerHTML=empty("Gönderiler yükleniyor…");
 const r=await db.from("community_posts").select("id,title,body,created_at,is_hidden,author_id").order("created_at",{ascending:false}).limit(40);
 if(r.error)throw r.error;
 $("#postsList").innerHTML=r.data.length?r.data.map(x=>'<article class="admin-item"><div class="admin-item-main"><strong>'+esc(x.title)+'</strong><p>'+esc(x.body)+'</p><div class="admin-meta">'+fmt(x.created_at)+' · '+(x.author_id===user.id?"Senin gönderin":"Üye gönderisi")+' · '+(x.is_hidden?"Gizli":"Yayında")+'</div></div><div class="admin-actions"><span class="admin-status">'+(x.is_hidden?"GİZLİ":"AÇIK")+'</span><button class="admin-action" data-post-toggle="'+(x.is_hidden?"show":"hide")+'" data-id="'+esc(x.id)+'">'+(x.is_hidden?"Yayımla":"Gizle")+'</button><button class="admin-action warn" data-post-delete data-id="'+esc(x.id)+'">Sil</button></div></article>').join(""):empty("Henüz topluluk gönderisi yok.");
}
async function chat(){
 $("#chatList").innerHTML=empty("Mesajlar yükleniyor…");
 const r=await db.from("chat_messages").select("id,body,sender_display_name,sender_id,created_at").eq("room_id",LOBBY).is("deleted_at",null).order("created_at",{ascending:false}).limit(40);
 if(r.error)throw r.error;
 $("#chatList").innerHTML=r.data.length?r.data.map(x=>'<article class="admin-item"><div class="admin-item-main"><strong>'+esc(x.sender_display_name||"Misafir")+'</strong><p>'+esc(x.body)+'</p><div class="admin-meta">'+fmt(x.created_at)+' · '+(x.sender_id===user.id?"Senin mesajın":"Açık salon")+'</div></div><div class="admin-actions"><button class="admin-action warn" data-chat-delete data-id="'+esc(x.id)+'">Mesajı kaldır</button></div></article>').join(""):empty("Açık salonda henüz mesaj yok.");
}
async function users(search){
 if(role!=="admin")return;
 $("#usersList").innerHTML=empty("Üye dizini yükleniyor…");
 const r=await db.rpc("admin_user_directory",{search_text:search.trim()||null});
 if(r.error)throw r.error;
 $("#statUsers").textContent=r.data.length;$("#statUsersNote").textContent="En fazla 100 hesap gösterilir";
 $("#usersList").innerHTML=r.data.length?r.data.map(x=>'<article class="admin-user-row"><div class="admin-user-info"><strong>'+esc(x.display_name||"Misafir")+'</strong><small>'+esc(x.email||"Geçici hesap")+' · '+esc(x.user_id)+'</small><small>Katılım: '+fmt(x.created_at)+' · Rol: '+esc(x.assigned_role)+'</small></div><form class="admin-role-form" data-role-form data-user="'+esc(x.user_id)+'"><select name="role" aria-label="Yeni rol"><option value="member" '+(x.assigned_role==="member"?"selected":"")+'>Üye</option><option value="moderator" '+(x.assigned_role==="moderator"?"selected":"")+'>Moderatör</option><option value="admin" '+(x.assigned_role==="admin"?"selected":"")+'>Yönetici</option></select><button class="admin-button admin-dark">Kaydet</button></form></article>').join(""):empty("Eşleşen hesap bulunamadı.");
}
async function refresh(){try{await Promise.all([stats(),reports(),posts(),chat()]);if(role==="admin")await users($("#userSearch").value)}catch(e){console.error(e);toast(e.message||"Panel verileri yüklenemedi.")}}
async function init(){
 if(!db){gate("Bağlantı kurulmadı.","Önce supabase-config.js dosyasına Project URL ve publishable key girilmeli; SQL migration uygulanmalı.");return}
 try{
  const a=await db.auth.getUser();if(a.error)throw a.error;user=a.data.user;
  if(!user){gate("Önce giriş yapmalısın.","Ana sayfaya dön, hesabınla giriş yap ve yönetim panelini yeniden aç.");return}
  const r=await db.from("user_roles").select("role").eq("user_id",user.id);if(r.error)throw r.error;
  role=r.data.some(x=>x.role==="admin")?"admin":r.data.some(x=>x.role==="moderator")?"moderator":null;
  if(!role){gate("Bu alan sana açık değil.","Yönetim paneli yalnızca yönetici veya moderatör rolü olan hesaplara açıktır.");return}
  $("#adminIdentity").textContent=user.email||"Geçici hesap";$("#adminSignOut").hidden=false;$("#adminGate").hidden=true;$("#adminDashboard").hidden=false;
  $("#adminRolePill").textContent=role==="admin"?"YÖNETİCİ":"MODERATÖR";$("#usersPanel").hidden=role!=="admin";
  if(role!=="admin"){$("#statUsers").textContent="—";$("#statUsersNote").textContent="Yalnızca yönetici"}
  await refresh();
 }catch(e){console.error(e);gate("Kontrol tamamlanamadı.",e.message||"Supabase bağlantısını ve migration'ı kontrol et.")}
}
$("#refreshReports").addEventListener("click",()=>reports().catch(e=>toast(e.message)));
$("#refreshPosts").addEventListener("click",()=>posts().catch(e=>toast(e.message)));
$("#refreshChat").addEventListener("click",()=>chat().catch(e=>toast(e.message)));
$("#adminSignOut").addEventListener("click",async()=>{const r=await db.auth.signOut({scope:"local"});if(r.error)toast(r.error.message);else location.href="index.html"});
$("#reportsList").addEventListener("click",async e=>{const b=e.target.closest("[data-report-status]");if(!b)return;b.disabled=true;const r=await db.from("content_reports").update({status:b.dataset.reportStatus,reviewed_by:user.id,reviewed_at:new Date().toISOString()}).eq("id",b.dataset.id);if(r.error)toast(r.error.message);else{toast("Şikâyet durumu güncellendi.");await reports();await stats()}b.disabled=false});
$("#postsList").addEventListener("click",async e=>{const b=e.target.closest("[data-post-toggle],[data-post-delete]");if(!b)return;b.disabled=true;let r;if(b.hasAttribute("data-post-delete")){if(!confirm("Bu topluluk gönderisini silmek istiyor musun?")){b.disabled=false;return}r=await db.from("community_posts").delete().eq("id",b.dataset.id)}else{r=await db.from("community_posts").update({is_hidden:b.dataset.postToggle==="hide"}).eq("id",b.dataset.id)}if(r.error)toast(r.error.message);else{toast("Gönderi güncellendi.");await posts();await stats()}b.disabled=false});
$("#chatList").addEventListener("click",async e=>{const b=e.target.closest("[data-chat-delete]");if(!b)return;if(!confirm("Bu açık salon mesajını kaldırmak istiyor musun?"))return;b.disabled=true;const r=await db.from("chat_messages").delete().eq("id",b.dataset.id);if(r.error)toast(r.error.message);else{toast("Mesaj kaldırıldı.");await chat();await stats()}b.disabled=false});
$("#userSearchForm").addEventListener("submit",async e=>{e.preventDefault();try{await users($("#userSearch").value)}catch(x){toast(x.message)}});
$("#usersList").addEventListener("submit",async e=>{const f=e.target.closest("[data-role-form]");if(!f)return;e.preventDefault();const b=f.querySelector("button");b.disabled=true;const r=await db.rpc("admin_set_user_role",{target_user_id:f.dataset.user,new_role:f.elements.role.value});if(r.error)toast(r.error.message);else{toast("Üye rolü güncellendi.");await users($("#userSearch").value)}b.disabled=false});
init();
})();