# Zamantarlık

**Zaman geçer, anılar kalır.**  
Dününü sakla. Bugününü yaşa. Yarınına bir iz bırak.

Zamantarlık; kişisel anı arşivi, geleceğe mektup ve sahibinin seçimine bağlı paylaşım özelliklerini bir araya getiren bağımsız bir dijital yaşam alanıdır. Tarih odaklı diğer projelerden ayrı bir markadır.

## Şu anki uygulama

- Duyarlı tanıtım ve karşılama sayfası
- Misafir çalışma alanı
- Supabase yapılandırıldığında anonim misafir oturumu
- E-posta/şifre ile kayıt ve giriş akışı
- Misafir hesabını e-posta kimliğine dönüştürme akışı
- Anı, özel tarih, hayal ve geleceğe mektup taslağı
- İçerik görünürlüğü seçenekleri: yalnızca ben, seçtiklerim, üyeler, herkes
- Herkese açık topluluk gönderileri için açık yayın onayı
- Herkese açık sohbet salonu arayüzü ve Realtime bağlantısı
- Kişisel içerik tabloları, roller, şikâyet kayıtları ve özel medya deposu için SQL/RLS migration'ı

## Dosya yapısı

- `index.html` — karşılama sayfası ve uygulama kabuğu
- `styles.css` — görsel sistem ve mobil düzen
- `app.js` — ön yüz, misafir ve Supabase istemcisi akışları
- `supabase-config.js` — Project URL ve publishable key için tarayıcı yapılandırması
- `supabase/migrations/20261223000100_initial_schema.sql` — veri modeli, RLS kuralları, medya deposu ve sohbet odası
- `supabase/SETUP.md` — Supabase kurulum adımları
- `events.json` — eski prototipten kalan dosya; yeni uygulama tarafından kullanılmıyor

## Supabase bağlantısı

Henüz bir Supabase projesinin URL/key bilgileri bu depoya girilmedi. Bu nedenle gerçek kimlik doğrulama, bulut kayıtları ve canlı sohbet ancak `supabase-config.js` yapılandırılıp SQL migration çalıştırıldıktan sonra açılır. Adımlar için [supabase/SETUP.md](supabase/SETUP.md) dosyasını izleyin.

Yalnızca tarayıcıda kullanılmak üzere tasarlanmış publishable key kullanılmalıdır. `service_role` veya secret key kesinlikle tarayıcıya ya da GitHub deposuna konulmamalıdır.

## Henüz tamamlanmayan üretim işleri

Bu depo henüz üretime hazır, tam kapsamlı bir sosyal ağ değildir.

- Yönetim paneli arayüzü ve yöneticiye ilk rol ataması
- Özel mesajlar, grup sohbetleri, arkadaşlık/izin yönetimi
- Gerçek zamanlı moderasyon arayüzü ve şikâyet kuyruğu
- Profil ve medya yükleme ekranları
- Misafir/üyelik ekranlarında hesap silme, veri dışa aktarma ve şifre sıfırlama
- Geleceğe mektup için veritabanı seviyesinde zaman kilidi ve güvenli açılma akışı
- Gerçek medya dosyaları için kullanıcı arayüzü ve imzalı paylaşım bağlantıları
- Canlıya çıkmadan önce CAPTCHA, e-posta gönderim sağlayıcısı, rate limit ve güvenlik testleri

**Gizlilik ilkesi:** Üyelik, içerikleri otomatik olarak yayımlamaz. Her içerik sahibi tarafından açıkça paylaşılmadıkça özel kalmalıdır.
