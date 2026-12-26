# Supabase kurulum rehberi

Bu repo GitHub Pages üzerinde çalışan statik bir ön yüzdür. Üyelik, veritabanı, medya ve canlı sohbet için Supabase gerekir.

## 1. Supabase projesi oluştur

1. https://supabase.com/dashboard adresinden proje oluştur.
2. Proje hazır olunca Project URL ve **publishable key** değerlerini Connect panelinden veya API settings sayfasından al.
3. **Secret key / service_role key kullanma.** Bu anahtarlar yalnızca sunucu ortamında tutulmalıdır; GitHub'a veya tarayıcıya konulmamalıdır.

## 2. Veritabanı migration'ını çalıştır

1. Supabase Dashboard → SQL Editor → New query.
2. Bu depodaki `supabase/migrations/20261223000100_initial_schema.sql` dosyasının tüm içeriğini yapıştır.
3. Run ile çalıştır.
4. Table Editor'da tabloları ve RLS işaretlerini kontrol et.
5. Storage bölümünde `zamantarlik-media` bucket'ının **private** olduğuna bak.
6. Database → Replication/Realtime bölümünde migration'ın `chat_messages` ve `community_posts` tablolarını `supabase_realtime` yayınına eklediğini doğrula.

Migration profilleri, roller, anılar, özel günler, hayaller, geleceğe mektuplar, topluluk gönderileri, sohbet odaları/mesajları, şikâyetler ve özel medya erişimi için tablolar ve RLS politikaları oluşturur.

### Geleceğe mektupların zaman kilidi

Mektubun başlık/tarih metaverisi `future_letter_index` tablosunda; mektup gövdesi ise `future_letters` tablosunda tutulur. RLS, gövdeyi yalnızca sahibi ve `open_at <= now()` olduğunda okunabilir kılar. Ön yüzün gizli düğmesi tek koruma değildir; asıl erişim denetimi veritabanındadır.

## 3. Auth ayarları

Supabase Dashboard → Authentication → Sign In / Providers:

- Email provider'ı etkinleştir.
- **Allow anonymous sign-ins** özelliğini etkinleştir. Misafir olarak giriş için gereklidir.
- E-posta doğrulamasını açık tutmanı öneririm.
- Site URL alanına GitHub Pages adresini yaz: `https://dahinuro.github.io/zamantarlik/`.
- Redirect URLs listesine aynı adresi ekle. Özel alan adı kullanırsan onu da ekle.
- E-posta doğrulama bağlantılarının doğru adrese dönmesini test et.

Misafirler anonim bir Supabase kullanıcısı olarak oturum açar. Misafir hesabı e-posta eklenerek kalıcı hesaba çevrilebilir. Kullanıcı tarayıcı verilerini temizlerse veya başka cihaza geçerse, kalıcı hesaba dönüştürmediği anonim oturuma erişimini kaybedebilir.

## 4. Ön yüz anahtarlarını ekle

GitHub'da `supabase-config.js` dosyasını açıp yalnızca şu iki alanı doldur:

- `url`: Supabase Project URL
- `publishableKey`: Supabase publishable key

Commit yap. Bu dosyada yalnızca tarayıcıda kullanılabilen publishable key olmalı. **Secret/service_role key kesinlikle eklenmemeli.**

Bu alanlar boşken site yerel önizleme modunda çalışır; gerçek üyelik, bulut kaydı veya canlı mesajlaşma etkin değildir.

## 5. E-posta teslimatı ve kötüye kullanım önlemleri

- Canlı kullanım için kendi SMTP sağlayıcını yapılandır; test e-posta hizmetinin kotalarına güvenme.
- Anonim kayıt ve açık sohbet uçları halka açık olacağından üretime geçmeden CAPTCHA/Turnstile ve uygun rate limit ekle. SQL migration sohbet ve topluluk gönderileri için temel hız sınırları içerir; CAPTCHA ön yüz bağlantısı henüz eklenmemiştir.
- Spam, taciz, engelleme ve şikâyet akışlarını farklı kullanıcı hesaplarıyla test et.

## 6. Kendini yönetici yap

1. Ana sayfada bir kalıcı e-posta hesabı oluştur.
2. E-postanı doğrula ve giriş yap.
3. Supabase Dashboard → SQL Editor'de aşağıdaki sorguyu kendi e-posta adresinle çalıştır:

```sql
insert into public.user_roles (user_id, role)
select id, 'admin'::public.app_role
from auth.users
where lower(email) = lower('SENIN_EPOSTA_ADRESIN')
on conflict do nothing;
```

4. Uygulamayı yenile. Yetki doğrulaması başarılı olursa kullanıcı alanında Yönetim Paneli bağlantısı görünür.
5. Yönetim panelinin adresi: `https://dahinuro.github.io/zamantarlik/admin.html`.

Yönetim paneli kullanıcı e-postalarını yalnızca admin rolüne gösterir. Moderatörler şikâyetleri ve topluluk/açık salon içeriklerini yönetebilir. Panel, özel anıların veya özel mesajların içeriğini topluca göstermez.

## 7. Yayına çıkmadan önce test et

- İki farklı hesapla kayıt, e-posta doğrulama, profil görünürlüğü ve giriş/çıkış.
- Üye arama ve bire bir özel sohbet; başka bir hesabın özel mesajları hiçbir koşulda okunamamalı.
- Anonim misafir oturumu ve misafir hesabından kalıcı üyeliğe geçiş.
- Özel bir anının ikinci bir hesapta görünmediği.
- Herkese açık bir paylaşımın ziyaretçiye göründüğü.
- Seçilmiş kişiye paylaşım ve erişim iptali.
- Geleceğe mektup gövdesinin açılma tarihinden önce okunamadığı.
- Açık salon mesajı ve hız sınırı.
- Misafir kotalarının API üzerinden doğrudan kayıt denemelerinde de aşılamadığı.
- Topluluk gönderisinin açık onay olmadan yayımlanamadığı.
- Admin/moderatör yetki sınırları ve şikâyet işlemleri.
- Özel Storage dosyalarının başka bir kullanıcı tarafından okunamadığı.
- Yedekleme, veri dışa aktarma ve hesap silme süreçleri.

**Önemli:** SQL migration bu çalışma sırasında gerçek bir Supabase projesinde çalıştırılmadı. Önce kendi Supabase projen üzerinde çalıştırıp hata/uyarıları kontrol et; canlıya geçmeden önce tüm RLS kurallarını gerçek test hesaplarıyla doğrula.

## 8. Güvenli hesap silme işlevini dağıt

Hesap silme düğmesinin çalışması için Edge Function bir kez Supabase'e dağıtılmalıdır.

1. [Supabase Edge Functions](https://supabase.com/dashboard/project/zmyntqkllshcuovsxwtd/functions) sayfasını aç.
2. **Deploy a new function → Via Editor** yolunu seç ve işlev adını **delete-account** yaz.
3. [GitHub'daki işlev dosyasını](https://github.com/dahinuro/zamantarlik/blob/main/supabase/functions/delete-account/index.ts) aç. Dosyanın tamamını kopyalayıp Supabase editörüne yapıştır.
4. Function Settings ekranında **Verify JWT with legacy secret** seçeneğini kapatıp **Save changes**'e bas. Bu işlev kullanıcının oturumunu kod içinde Supabase Auth `getUser()` ile doğrular; bu nedenle platformdaki legacy JWT kontrolü kapalı kalmalıdır.
5. Dağıtım bittikten sonra Zamantarlık'ta Profilim bölümünden yalnızca deneme hesabıyla silme akışını test et.

İşlevin kullandığı sunucu anahtarları Supabase'in Edge Function ortamında bulunur.
Hiçbir secret/service-role anahtarını GitHub'a veya supabase-config.js
dosyasına koyma. Kalıcı üye silme işleminde mevcut şifre yeniden doğrulanır;
misafir hesabında ise açık oturum ve yazılı onay istenir. Kullanıcının özel
medya dosyaları ve oluşturduğu sohbet odaları silinir; profil ve kullanıcı
içeriğine bağlı veritabanı kayıtları da hesap silinince otomatik temizlenir.

**Bu işlem geri alınamaz.** Önce boş/deneme hesabı kullan. Gerçek hesapta
önemli kayıtların varsa silme işlemini denemeden önce yedek al.
