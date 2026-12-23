# Supabase kurulum rehberi

Bu depo statik GitHub Pages üzerinde çalışır. Supabase; üyelik, veri tabanı, özel dosya alanı ve canlı sohbet hizmetlerini sağlar.

## 1. Supabase projesi oluştur

1. https://supabase.com/dashboard adresinden bir proje oluştur.
2. Project URL ve **publishable key** değerlerini proje Connect panelinden veya API ayarlarından al.
3. Secret/service_role anahtarını hiçbir zaman tarayıcıya veya GitHub deposuna kopyalama.

## 2. Veritabanı şemasını kur

1. Supabase Dashboard → SQL Editor → New query.
2. Depodaki `supabase/migrations/20261223000100_initial_schema.sql` dosyasının tamamını SQL Editor'e yapıştır.
3. Çalıştır.
4. Table Editor'da tabloların oluştuğunu, RLS'nin etkin olduğunu ve Storage altında `zamantarlik-media` bucket'ının **private** olduğunu kontrol et.

Bu migration; profiller, kullanıcı rolleri, anılar, özel günler, hayaller, geleceğe mektuplar, paylaşım izinleri, herkese açık gönderiler, sohbet odaları/mesajları ve şikâyet kayıtlarını oluşturur.

## 3. Kimlik doğrulamayı aç

Authentication ayarlarında:

- Email provider'ı etkinleştir.
- **Anonymous sign-ins** özelliğini etkinleştir. Misafirlerin e-posta vermeden geçici hesapla kullanabilmesi için gereklidir.
- E-posta doğrulamasını açık tutmanı öneririm.
- Site URL ve Redirect URLs listesine GitHub Pages adresini ekle. Varsayılan depo adresi genellikle `https://dahinuro.github.io/zamantarlik/` biçimindedir; özel alan adı bağlarsan onu da ekle.
- Üretime açmadan önce anonim kayıt ve sohbet uçlarına CAPTCHA (ör. Cloudflare Turnstile) ekle. Bu depo şu an CAPTCHA widget'ını henüz bağlamıyor; CAPTCHA zorunlu hale getirilirse ön yüz token entegrasyonu da yapılmalıdır.
- Canlı e-posta gönderimi için kendi SMTP sağlayıcını yapılandır; test e-posta kotasına güvenerek yayına çıkma.

Misafir geçici hesapları tarayıcı oturumuna bağlıdır. Kullanıcı tarayıcı verisini temizler veya başka cihaza geçerse, e-postayla kalıcı hesaba çevirmediği misafir hesabına erişimini kaybedebilir.

## 4. Ön yüz bağlantısını yap

GitHub'da `supabase-config.js` dosyasını aç ve sadece şu iki alanı doldur:

- `url`: Supabase Project URL
- `publishableKey`: Supabase publishable key

Dosyada başka gizli anahtar bulunmamalı. Değişikliği kaydedip GitHub Pages dağıtımını bekle.

Bu iki değer girilmeden site yerel önizleme modunda çalışır; gerçek kayıt, bulut saklama veya canlı sohbet yapılmaz.

## 5. Kendini yönetici yap

İlk kalıcı e-posta hesabını oluştur ve doğrula. Ardından SQL Editor'de aşağıdaki sorguyu kendi kayıt e-posta adresinle çalıştır:

```sql
insert into public.user_roles (user_id, role)
select id, 'admin'::public.app_role
from auth.users
where lower(email) = lower('SENIN_EPOSTA_ADRESIN')
on conflict do nothing;
```

Bu işlem sadece admin rolünü verir. Yönetim paneli arayüzü ve yetkili yönetim işlemleri ayrı geliştirme adımıdır.

## 6. Yayın öncesi kontrol listesi

- İki farklı hesapla giriş/çıkış ve e-posta doğrulamasını dene.
- Bir anıyı yalnızca özel olarak kaydet; ikinci bir hesapla görünmediğini doğrula.
- Bir anıyı herkese açık yap; oturum açmamış tarayıcıda yalnızca bu kaydın göründüğünü doğrula.
- Seçili kullanıcı paylaşımını ve erişim iptalini test et.
- Açık sohbet hız sınırını ve şikâyet sürecini dene.
- Gizli Storage dosyalarının başka bir kullanıcı tarafından okunamadığını doğrula.
- Veritabanı yedeği ve hesap silme/veri dışa aktarma sürecini hazırla.

SQL migration dosyası bu oturumda bir Supabase veritabanına uygulanmadı. Önce kendi Supabase projen üzerinde çalıştırıp sonuçları kontrol et.
