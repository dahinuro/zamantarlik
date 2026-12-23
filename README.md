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
- Veri dışa aktarma, hesap silme ve saklama süreleri
- Canlı ortamda CAPTCHA, SMTP, rate-limit ve güvenlik testlerinin tamamlanması

**Gizlilik ilkesi:** Üyelik, içerikleri otomatik olarak yayımlamaz. Her içerik sahibi tarafından açıkça paylaşılmadıkça özel kalmalıdır.
