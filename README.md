# Zamantarlık

**Zaman geçer, anılar kalır.**  
Dününü sakla. Bugününü yaşa. Yarınına bir iz bırak.

Zamantarlık; insanların anılarını saklayabildiği, geleceğe mektuplar bırakabildiği ve yalnızca istedikleri içerikleri paylaşabildiği bağımsız bir dijital yaşam alanıdır. Tarih odaklı diğer projelerden ayrı bir markadır.

## Uygulama kapsamı

### Hazır ön yüz ve Supabase bağlantı kodu
- Duyarlı karşılama ve ürün tanıtım sayfası
- Misafir çalışma alanı ve misafir kullanım sınırları
- Anı, özel tarih ve hayal kayıtları
- Geleceğe mektup ve zaman kapsülü
- Her içerik için görünürlük tercihi: yalnızca ben, seçtiklerim, üyeler, herkes
- Herkese açık topluluk akışı ve gönderi yayımlarken açık onay
- Ziyaretçilerin katılabildiği açık sohbet salonu ve üyeler için bire bir özel mesaj arayüzü
- Üye arama, profil görünürlüğü ve kullanıcı adı ayarları
- Supabase anonim misafir oturumu, e-posta kayıt/giriş akışı ve misafir hesabını kalıcı hesaba dönüştürme
- Misafir kotalarının veritabanı tetikleyicileriyle de uygulanması (3 anı, 2 özel gün, 1 hayal, 1 mektup; günde 2 açık topluluk gönderisi)
- Bulut veritabanına kayıt ve açık sohbet için Realtime istemci bağlantıları
- Yönetici/moderatör rolüyle korunan ayrı yönetim paneli
- Sunucu tarafında oturum ve yeniden şifre doğrulaması isteyen hesap silme Edge Function'ı (ilk kullanım için Supabase Dashboard'a dağıtılmalı)

### Güvenlik ve veri modeli
- PostgreSQL tabloları ve Row Level Security (RLS) politikaları
- Kullanıcı rolü ve yetki modeli
- Özel medya bucket'ı
- İçerik paylaşım izinleri
- Topluluk ve sohbet için hız sınırları
- Açık topluluk gönderileri için onay gerektiren sunucu RPC işlemi
- Şikâyet kayıtları
- Geleceğe mektupların başlık/tarih metaverisi ile mektup gövdesinin ayrılması; gövde, veritabanı kuralı gereği açılma anından önce okunamaz
- Yönetici kullanıcı dizini ve rol değiştirme işlemlerinin sunucu tarafında rol kontrolü

## Dosyalar
- `index.html` — karşılama sayfası ve kullanıcı alanı
- `styles.css` — tasarım ve mobil düzen
- `app.js` — misafir, üyelik, içerik ve açık sohbet akışları
- `supabase-config.js` — Project URL ve publishable key için tarayıcı yapılandırması
- `supabase/migrations/20261223000100_initial_schema.sql` — veritabanı, RLS ve özel depolama kuralları
- `supabase/SETUP.md` — Supabase kurulum adımları
- `admin.html`, `admin.css`, `admin.js` — rol kontrollü yönetim paneli
- `events.json` — önceki prototipten kalan dosya; yeni uygulamada kullanılmıyor

## Canlıya alma durumu

Supabase istemci entegrasyonu ve SQL migration dosyası hazırlandı; ancak bu depo henüz senin adına oluşturulmuş bir Supabase projesine bağlanmadı ve migration gerçek bir veritabanında çalıştırılmadı.

Bu nedenle:
- `supabase-config.js` içindeki Project URL ve publishable key alanları boş olduğu sürece uygulama yerel misafir önizleme modunda çalışır.
- Gerçek kayıt/giriş, anonim hesap, bulut anı saklama ve canlı sohbet; Supabase projesi oluşturulup migration çalıştırıldıktan ve yapılandırma tamamlandıktan sonra kullanılabilir.
- Yönetim paneli, ilk kalıcı hesabına yönetici rolü verildikten sonra açılır.
- CAPTCHA entegrasyonu, SMTP yapılandırması ve canlı güvenlik testleri yayına çıkmadan önce tamamlanmalıdır.

Kurulum için [supabase/SETUP.md](supabase/SETUP.md) dosyasını izle.

## Henüz geliştirilmesi gerekenler
- Grup sohbeti arayüzü ve grup davet/yönetim akışı (veri modeli hazır)
- Profil düzenleme, arkadaş/izin yönetimi ve engelleme akışları
- Fotoğraf, video ve ses yükleme arayüzü
- Yönetim panelinde daha kapsamlı üye işlemleri ve denetim kayıtları
- Şikâyet için kullanıcı arayüzü ve itiraz akışı
- Geleceğe mektup açıldığında bildirim/e-posta gönderimi
- Veri dışa aktarma ve saklama süreleri
- Canlı ortamda CAPTCHA, SMTP, rate-limit ve güvenlik testlerinin tamamlanması

**Gizlilik ilkesi:** Üyelik, içerikleri otomatik olarak yayımlamaz. Her içerik sahibi tarafından açıkça paylaşılmadıkça özel kalmalıdır.

## 8. Güvenli hesap silme işlevini dağıt

Hesap silme düğmesinin çalışması için Edge Function bir kez Supabase'e dağıtılmalıdır.

1. [Supabase Edge Functions](https://supabase.com/dashboard/project/zmyntqkllshcuovsxwtd/functions) sayfasını aç.
2. **Deploy a new function → Via Editor** yolunu seç ve işlev adını **delete-account** yaz.
3. [GitHub'daki işlev dosyasını](https://github.com/dahinuro/zamantarlik/blob/main/supabase/functions/delete-account/index.ts) aç. Dosyanın tamamını kopyalayıp Supabase editörüne yapıştır.
4. JWT doğrulamasını açık bırak (varsayılan ayar) ve **Deploy function** seçeneğine bas.
5. Dağıtım bittikten sonra Zamantarlık'ta Profilim bölümünden yalnızca deneme hesabıyla silme akışını test et.

İşlevin kullandığı sunucu anahtarları Supabase'in Edge Function ortamında bulunur.
Hiçbir secret/service-role anahtarını GitHub'a veya supabase-config.js
dosyasına koyma. Kalıcı üye silme işleminde mevcut şifre yeniden doğrulanır;
misafir hesabında ise açık oturum ve yazılı onay istenir. Kullanıcının özel
medya dosyaları ve oluşturduğu sohbet odaları silinir; profil ve kullanıcı
içeriğine bağlı veritabanı kayıtları da hesap silinince otomatik temizlenir.

**Bu işlem geri alınamaz.** Önce boş/deneme hesabı kullan. Gerçek hesapta
önemli kayıtların varsa silme işlemini denemeden önce yedek al.
