import Link from 'next/link';
import { redirect } from 'next/navigation';

import { auth } from '@/auth';
import { getAdminUsers } from '@/lib/api';

import { LegacyUserLinker } from './legacy-user-linker';
import { roleOptions } from './role-options';
import { UserRoleEditor } from './user-role-editor';

export default async function UsersPage() {
  const session = await auth();

  if (!session?.user) {
    redirect('/login');
  }

  if (!session.user.roles.includes('platform_admin')) {
    redirect('/');
  }

  const allUsers = session.apiAccessToken
    ? await getAdminUsers(session.apiAccessToken)
    : null;
  const activeUsers =
    allUsers?.filter((user) => user.lifecycleState !== 'LEGACY_UNLINKED') ??
    null;
  const legacyUsers =
    allUsers?.filter((user) => user.lifecycleState === 'LEGACY_UNLINKED') ?? [];
  const roleSummary = activeUsers
    ? roleOptions.map((role) => ({
        ...role,
        count: activeUsers.filter((user) => user.roles.includes(role.value))
          .length,
      }))
    : null;

  return (
    <main className="admin-shell users-admin-shell">
      <Link className="back-link" href="/">
        ← Portala dön
      </Link>
      <header className="admin-header users-admin-header">
        <div>
          <p className="eyebrow">Kullanıcı yönetimi</p>
          <h1>Kullanıcılar</h1>
          <p className="intro">
            Yeni oluşturulan ve aktif tüm portal kullanıcılarını görüntüle.
            Rollerini görmek ve düzenlemek için kullanıcı satırına tıkla.
          </p>
        </div>
        <div className="users-admin-tools">
          <Link
            className="primary-action add-user-action"
            href="/admin/users/new"
          >
            Yeni kullanıcı ekle
          </Link>
          {roleSummary ? (
            <aside className="role-summary" aria-label="Rol dağılımı">
              <div className="role-summary-heading">
                <strong>Rol dağılımı</strong>
                <span>{activeUsers?.length ?? 0} kullanıcı</span>
              </div>
              <div className="role-summary-grid">
                {roleSummary.map((role) => (
                  <div className="role-summary-item" key={role.value}>
                    <strong>{role.count}</strong>
                    <span>{role.label}</span>
                  </div>
                ))}
              </div>
            </aside>
          ) : null}
        </div>
      </header>

      {activeUsers === null ? (
        <p className="empty-state">
          Kullanıcı listesine ulaşılamadı. API ve Zitadel hizmetlerini kontrol
          edip tekrar deneyin.
        </p>
      ) : activeUsers.length === 0 ? (
        <p className="empty-state">Henüz Zitadel hesabı olan kullanıcı yok.</p>
      ) : (
        <section className="user-table" aria-label="Portal kullanıcıları">
          <div className="user-table-grid">
            <div className="user-table-header" aria-hidden="true">
              <span>Kod</span>
              <span>Ad soyad</span>
              <span>Telefon / E-posta</span>
              <span>Durum</span>
              <span>Roller</span>
              <span />
            </div>
            {activeUsers.map((user, index) => (
              <UserRoleEditor
                currentUserSubject={session.user.id}
                key={user.id}
                rowNumber={index + 1}
                user={user}
              />
            ))}
          </div>
        </section>
      )}

      {legacyUsers.length > 0 ? (
        <section
          className="legacy-users-section"
          aria-labelledby="legacy-users-title"
        >
          <header className="legacy-users-header">
            <p className="eyebrow">Eski kayıt geçişi</p>
            <h2 id="legacy-users-title">
              Zitadel hesabı bağlanmamış eski profiller ({legacyUsers.length})
            </h2>
            <p className="intro">
              Bu kullanıcılar veritabanında mevcut cüzdan, kantin ve çamaşırhane
              geçmişleriyle duruyor. Satıra tıklayıp talebe kodu ve geçici
              parola atayarak veri kaybı olmadan Zitadel hesabı bağlayabilirsin.
            </p>
          </header>
          <div className="user-table">
            <div className="user-table-grid">
              <div className="user-table-header" aria-hidden="true">
                <span>Sıra</span>
                <span>Ad soyad</span>
                <span>Telefon</span>
                <span>Durum</span>
                <span>Roller</span>
                <span />
              </div>
              {legacyUsers.map((user, index) => (
                <LegacyUserLinker
                  key={user.id}
                  rowNumber={index + 1}
                  user={user}
                />
              ))}
            </div>
          </div>
        </section>
      ) : null}
    </main>
  );
}
