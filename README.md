# Zamantarlık

**Zaman geçer, anılar kalır.**  
Dününü sakla. Bugününü yaşa. Yarınına bir iz bırak.

Zamantarlık, kişisel anı arşivi, geleceğe mektup ve isteğe bağlı paylaşım özelliklerini bir araya getiren bağımsız bir dijital yaşam alanıdır. Tarih odaklı başka projelerden bağımsız bir markadır.

## Bu sürüm

Bu depo şu anda tasarım ve ön yüz prototipini içerir.

- Herkese açık tanıtım ve özellik sayfası
- Misafir önizleme alanı
- Misafir için yerel deneme sınırları: 3 anı, 2 özel gün, 1 hayal ve 1 gelecek mektubu taslağı
- Anı, tarih ve hayal oluşturma formları
- Geleceğe mektup taslağı
- Her içerik için görünürlük seçimi: yalnızca ben, seçtiklerim, üyeler, herkes
- Ziyaretçilere açık topluluk görünümü
- Açık salon sohbet arayüzü (şu anda yalnızca yerel etkileşimli önizleme)
- Mobil uyumlu tasarım

## Dosyalar

- `index.html` — karşılama sayfası, özellikler ve misafir alanı iskeleti
- `styles.css` — görsel tasarım ve responsive düzen
- `app.js` — misafir önizlemesi ve tarayıcı içi etkileşimler
- `events.json` — önceki prototipten kalan dosya; yeni ana sayfa tarafından kullanılmıyor

## Önemli sınırlar

Bu sürüm henüz üretime hazır bir sosyal ağ değildir.

- Gerçek kayıt, giriş, e-posta doğrulama ve şifre sıfırlama bağlı değildir.
- Misafir kayıtları yalnızca kullanıcının tarayıcısında `localStorage` içinde tutulur; başka cihazlara eşitlenmez ve tarayıcı verileri silinirse kaybolabilir.
- Üyeler arası gerçek zamanlı mesajlaşma henüz bağlı değildir.
- Dosya yükleme, sunucu yedeklemesi ve hesaplar arası misafir verisi aktarımı henüz uygulanmadı.
- Görünürlük seçimi şu an prototip verisidir. Gerçek yayınlama öncesinde veritabanı seviyesinde erişim politikalarıyla korunmalıdır.
- Geleceğe mektup tarih kilidi ve otomatik teslim mekanizması henüz etkin değildir.

## Sonraki teknik aşama

Önerilen altyapı: Supabase Auth, PostgreSQL, Storage ve Realtime.

Üretim sürümünden önce:
1. Kimlik doğrulama ve e-posta doğrulama
2. Kullanıcı profilleri ve rol/izin modeli
3. Her içerik türü için sunucu tarafında gizlilik politikaları (RLS)
4. Fotoğraf, video ve ses dosyaları için özel depolama politikaları
5. Misafir hesabından kalıcı hesaba güvenli veri aktarımı
6. Açık salon, özel mesaj ve grup sohbetleri için moderasyon, engelleme, şikâyet ve hız sınırları
7. Yedekleme, silme/dışa aktarma ve gizlilik süreçleri
8. Geleceğe mektup için güvenilir zaman kilidi ve teslim sistemi

**Gizlilik ilkesi:** Bir içeriğin herkese açık olması, yalnızca sahibinin bunu açıkça seçmesiyle mümkün olmalıdır. Üyelik, içerikleri otomatik olarak yayımlamaz.
