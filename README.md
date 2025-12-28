# BAAK — Rota Optimizasyonu (Nilüfer)

**Atık Toplama Araçları Rota Optimizasyon ve Karar Destek Sistemi**

Bu proje, Nilüfer Belediyesi için geliştirilmiş, atık toplama süreçlerini optimize eden, veriye dayalı bir web uygulamasıdır. Mahalle bazlı nüfus ve konteyner verilerini kullanarak en verimli rotaları hesaplar, araç doluluk oranlarını analiz eder ve yapay zeka destekli öneriler sunar.

![Ekran Görüntüsü](https://via.placeholder.com/800x450?text=BAAK+Uygulama+Goruntusu)
*(Buraya projenizin ekran görüntüsünü ekleyebilirsiniz)*

## 🚀 Özellikler

*   **Akıllı Rota Optimizasyonu:** `roads.geojson` verisinden elde edilen yol ağını kullanarak araçlar için en kısa ve en verimli rotayı çizer.
*   **İnteraktif Harita:** Leaflet.js tabanlı harita üzerinde araç rotaları, tahmini çöp konteyner noktaları ve mahalle sınırları görselleştirilir.
*   **AI Destekli Öneriler:**
    *   Araç doluluk oranlarını analiz eder (Örn: "Araç kapasiteleri verimli kullanılıyor ✅").
    *   Daha uygun araç önerileri sunar (Örn: "Bu işi [XX Plaka] yapsa daha verimli olur").
*   **Mahalle Bazlı Filtreleme:** Seçilen mahalleye odaklanma ve sadece o bölgenin konteynerlerini görüntüleme.
*   **KPI Paneli:** Toplam tonaj, katedilen mesafe, yakıt tüketimi ve durak sayısı gibi temel performans göstergelerini anlık sunar.

## 📂 Proje Yapısı

```
sondeneme/
├── baak_frontend/          # Ön Yüz (Frontend) Dosyaları
│   ├── data/               # GeoJSON verileri (roads.geojson vb.)
│   ├── assets/             # Görseller ve logolar
│   ├── app.js              # Ana uygulama mantığı
│   ├── index.html          # Ana sayfa
│   └── styles.css          # Stil dosyaları
│
├── PythonProject6/         # Arka Uç (Backend) Dosyaları
│   └── baak-backend/
│       ├── server/
│       │   ├── data/       # CSV verileri (fleet, population, address_data)
│       │   ├── main.py     # FastAPI sunucusu
│       │   └── optimizer.py# Rota optimizasyon algoritması
│       └── ...
│
├── convert_roads_to_csv.py # GeoJSON'dan backend verisi üreten script
├── run_backend.bat         # Backend başlatma betiği
├── run_frontend.bat        # Frontend başlatma betiği
└── README.md               # Proje dokümantasyonu (Bu dosya)
```

## 🛠️ Kurulum ve Çalıştırma

Projeyi yerel ortamınızda çalıştırmak için aşağıdaki adımları izleyin.

### Gereksinimler
*   Python 3.8+
*   Node.js (Opsiyonel, sadece geliştirme araçları için)
*   Modern bir web tarayıcısı (Chrome, Edge, Firefox)

### 1. Backend Kurulumu

Backend, Python ve FastAPI ile yazılmıştır.

1.  `PythonProject6` klasörüne gidin.
2.  Sanal ortam oluşturun (önerilir):
    ```bash
    python -m venv .venv
    ```
3.  Gerekli kütüphaneleri yükleyin:
    ```bash
    pip install fastapi uvicorn pandas numpy requests
    ```
4.  Sunucuyu başlatmak için ana dizindeki hazır betiği kullanabilirsiniz:
    *   `run_backend.bat` dosyasına çift tıklayın.
    *   Veya manuel olarak: `uvicorn server.main:app --reload --port 8000`

### 2. Frontend Kurulumu

Frontend, saf HTML/CSS/JS (Vanilla JS) ile yazılmıştır. Herhangi bir derleme (build) işlemine gerek yoktur.

1.  Uygulamayı başlatmak için ana dizindeki hazır betiği kullanabilirsiniz:
    *   `run_frontend.bat` dosyasına çift tıklayın.
    *   Veya `baak_frontend/index.html` dosyasını tarayıcınızda açın.

### 3. Veri Eşitlemesi (Gelişmiş)

Eğer `roads.geojson` dosyasında değişiklik yaparsanız veya görsel ile hesaplama arasında uyumsuzluk olursa:

1.  Ana dizindeki `convert_roads_to_csv.py` dosyasını çalıştırın:
    ```bash
    python convert_roads_to_csv.py
    ```
2.  Bu işlem `address_data.csv` dosyasını güncelleyerek backend ve frontend'i tekrar senkronize eder.
3.  Backend sunucusunu yeniden başlatın.

## 🤝 Katkıda Bulunma

1.  Bu depoyu forklayın.
2.  Yeni bir özellik dalı (feature branch) oluşturun (`git checkout -b feature/YeniOzellik`).
3.  Değişikliklerinizi commit edin (`git commit -m 'Yeni özellik eklendi'`).
4.  Dalınızı pushlayın (`git push origin feature/YeniOzellik`).
5.  Bir Pull Request (PR) oluşturun.

## 📄 Lisans

Bu proje [MIT Lisansı](LICENSE) ile lisanslanmıştır.

---
**Geliştirici Notu:** Bu proje prototip aşamasındadır. Gerçek dünya verileriyle kullanmadan önce validasyon testlerinin yapılması önerilir.
