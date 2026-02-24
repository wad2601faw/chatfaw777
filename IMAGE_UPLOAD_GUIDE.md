# Food Image Upload Feature - Setup Guide

Fitur upload gambar makanan telah ditambahkan ke aplikasi FoodHub. Berikut adalah panduan setup dan penggunaan.

## 🎨 Fitur Baru

Seller sekarang dapat:
- Upload gambar makanan saat membuat penawaran
- Menampilkan preview gambar sebelum submit
- Customer dapat melihat gambar makanan di auction cards dan modal konfirmasi

## 🔧 Setup Instructions

### 1. Update Database Schema

Jika Anda sudah memiliki database `makanapa`, jalankan migration script:

```sql
-- Option A: Menggunakan file migration
-- Import file: migration_add_image_column.sql
```

Atau jalankan command ini di MySQL:
```sql
ALTER TABLE offers ADD COLUMN image_path VARCHAR(500) AFTER contact;
```

### 2. Buat Direktori Upload (Jika Belum Ada)

Aplikasi akan membuat direktori otomatis di:
```
Chat_Faw/uploads/food_images/
```

Folder ini akan dibuat otomatis saat API pertama kali menerima upload.

### 3. Konfigurasi Server

Pastikan server mendukung:
- File upload (POST method dengan multipart/form-data)
- PHP >= 7.0
- Extension `fileinfo` enabled (untuk validasi file type)

## 📋 File-File yang Dimodifikasi

### `faw.html`
- Tambah image input di seller form
- Tambah image preview di modal konfirmasi

### `faw.js`
- Function `previewImage()` untuk preview gambar sebelum upload
- Update `submitOffer()` untuk handle file upload
- Update `renderAuction()` untuk menampilkan gambar di auction cards
- Update `openContact()` untuk menampilkan gambar di modal

### `api.php`
- Tambah directory creation untuk `uploads/food_images/`
- Update `add_offer` action untuk handle file upload
- Validasi file (tipe dan ukuran maksimal 5MB)
- Generate unique filename untuk setiap gambar

### `faw.sql`
- Tambah kolom `image_path` ke tabel `offers`

## 🖼️ Image Display Areas

1. **Seller Form (untuk preview)**
   - Preview gambar setelah select file
   - Ditampilkan di seller request card

2. **Auction Cards (untuk buyer)**
   - Gambar thumbnail 80x80px di sebelah kiri kartu auction
   - Responsive design untuk mobile

3. **Modal Konfirmasi**
   - Gambar besar (full width) untuk preview detail makanan
   - Ditampilkan saat buyer klik "Contact"

## 📏 Spesifikasi File

- **Format**: JPG, PNG, GIF, WebP
- **Ukuran Maksimal**: 5 MB
- **Resolusi**: Optimal 600x600px (akan di-resize oleh CSS)
- **Directory**: `/uploads/food_images/`

## ✅ Input Validation

Seller form sekarang require:
1. Food Name (min 2 karakter)
2. **Food Image (REQUIRED - baru)** ← Gambar makanan
3. Shop Name (min 2 karakter)
4. Price (Rp, positif, max 10 juta)
5. WhatsApp Contact (min 7 karakter)

## 🐛 Troubleshooting

### Gambar tidak muncul di form
- Pastikan file dipilih (input type="file")
- Check console untuk error messages

### Upload gagal (Server Error)
- Pastikan folder `uploads/food_images/` writable
- Check file size (maks 5MB)
- Check file format (JPG, PNG, GIF, WebP)
- Check PHP error logs

### Upload gagal (Client Error)
- Browser akan show error toast dengan pesan detail
- Periksa ukuran dan format file

## 🎯 Testing

Test dengan:
1. Upload gambar JPG/PNG (~2-3MB)
2. Lihat preview di form
3. Submit offer
4. Check MySQL: `SELECT image_path FROM offers;`
5. Buyer bisa lihat gambar di auction cards
6. Click "Contact" → lihat gambar di modal

## 📱 Data Struktur

```json
{
  "id": 1,
  "request_id": 1,
  "seller_name": "The Spice Kitchen",
  "food_name": "Creamy Seafood Pasta",
  "price": 45000,
  "contact": "62812345678",
  "image_path": "uploads/food_images/food_1708878123_abc123.jpg",
  "created_at": "2026-02-24 10:30:00"
}
```

## 🔐 Security Notes

- File divalidasi berdasarkan MIME type bukan hanya extension
- Filename di-generate dengan random ID untuk prevent overwriting
- Images disimpan di folder terpisah dari code
- Validasi ukuran file: maksimal 5MB
- Tipe file dibatasi: JPG, PNG, GIF, WebP

## 🚀 Future Improvements

Possible enhancements:
- Image cropping/preview editor
- Multiple images per offer
- Image compression
- Cloudinary/AWS S3 integration
- Image gallery view

---

**Created**: February 24, 2026
**Version**: 2.1 (Food Image Feature)
