# Zitadel Kimlik ve SSO Kurulum Rehberi

Bu proje merkezi kimlik doğrulama ve tek giriş (SSO) için **Zitadel** (Go /
OIDC) kullanır. Tüm stack tek bir [compose.yaml](../compose.yaml) üzerinden
çalışır (`postgres`, `zitadel`, `api`, `web`).

```mermaid
flowchart LR
    USER["Kurum Kullanıcısı"] --> WEB["Yurt Portalı<br/>Next.js (:3000)"]
    WEB <-->|"OIDC / PKCE"| ZIT["Zitadel (:8080)<br/>Giriş • Oturum • Parola • Roller"]
    WEB -->|"Bearer JWT"| API["NestJS API (:3001)"]
    API -->|"JWKS (/oauth/v2/keys)<br/>Admin v2 API"| ZIT
    API --> PG[("PostgreSQL<br/>hizmet DB")]
    ZIT --> PGZ[("PostgreSQL<br/>zitadel DB")]
```

---

## 1. İlk Kurulum (Sıfırdan)

1. Kök `.env` dosyasını oluşturun ve `ZITADEL_MASTERKEY` (tam 32 karakter) ile
   `AUTH_SECRET` değerlerini belirleyin:

   ```bash
   cp .env.example .env
   ```

2. Önce yalnızca veritabanı ve Zitadel'i başlatın (`infra/postgres/init/001-create-databases.sql`
   otomatik olarak `hizmet` ve `zitadel` veritabanlarını oluşturur):

   ```bash
   npm run infra:up
   ```

3. Tarayıcıdan `http://zitadel.localhost:8080/ui/console` adresine giriş yapın
   (`ZITADEL_ADMIN_USERNAME` / `ZITADEL_ADMIN_PASSWORD`).

---

## 2. Zitadel Console Yapılandırması

1. **Proje Oluştur (`Projects → Create New Project`):**
   - Ad: `hizmet`
   - **Assert Roles on Authentication** seçeneğini açın.
   - Oluşan **Project ID** değerini `.env` içinde `ZITADEL_PROJECT_ID`,
     `ZITADEL_AUDIENCE` ve `AUTH_ZITADEL_PROJECT_ID` alanlarına yazın.

2. **Rolleri Tanımla (`Projects → hizmet → Roles`):**
   - `portal_user`, `platform_admin`
   - `canteen_manager`, `canteen_operator`
   - `kitchen_manager`, `kitchen_operator`
   - `laundry_manager`, `laundry_operator`
   - `tea_cafe_attendant`, `wallet_cashier`

3. **Web Uygulaması Oluştur (`Projects → hizmet → Applications → New`):**
   - Tür: **Web**, Authentication Method: **Basic** (veya **PKCE**)
   - Redirect URI: `http://localhost:3000/api/auth/callback/zitadel`
   - Post Logout URI: `http://localhost:3000`
   - **Token Settings → Auth Token Type:** **JWT**
   - **Redirect Settings → Dev Mode:** Yerel HTTP için **açık**
   - `Client ID` ve `Client Secret` değerlerini `.env` içine
     `AUTH_ZITADEL_ID` ve `AUTH_ZITADEL_SECRET` olarak kaydedin.

4. **API Yönetim Token'ı (`ZITADEL_ADMIN_TOKEN`):**
   - İlk başlatmada `portal-admin-service` servis hesabı otomatik oluşturulur ve
     PAT token'ı `zitadel_bootstrap` volume'ündeki `/machinekey/admin.pat`
     dosyasına yazılır.

---

## 3. Tüm Sistemi Başlatma

```bash
docker compose up -d --build
# veya
npm run docker:up
```

## 4. Gelecekte Kamera / Grafana Gibi 3. Parti Servisleri Bağlama

Yeni bir kurumsal servisi (ör. Grafana, Frigate/NVR, Nextcloud, Wiki) ortak
girişe bağlamak için:

1. Zitadel'de yeni bir **Application (OIDC)** ekleyin.
2. Servise Zitadel Issuer (`http://zitadel.localhost:8080` veya sunucunun yerel
   ağ adresi), `Client ID` ve `Client Secret` bilgilerini verin.
3. Mevcut kullanıcılar ek hesap açmadan aynı kimlikle yeni servise giriş
   yapabilir.
