import { Injectable } from '@nestjs/common';

import { PostgresService } from '../../database/postgres.service';

export interface UserProfile {
  id: string;
  auth_subject: string;
  email: string | null;
  phone_e164: string;
  first_name: string;
  last_name: string;
  student_code: number | null;
  entry_year: number | null;
  student_id: string | null;
  status: 'ACTIVE' | 'SUSPENDED' | 'DEPARTED';
  created_at: Date;
  updated_at: Date;
}

export interface CreateUserProfileRecord {
  authSubject: string;
  email: string | null;
  phoneE164: string;
  firstName: string;
  lastName: string;
  studentCode: number;
  entryYear: number;
  studentId: string;
}

export interface ProfileConflict {
  field: 'phoneE164' | 'email' | 'studentCode' | 'studentId';
  profile: UserProfile;
}

const profileColumns = `
  id,
  auth_subject,
  email,
  phone_e164,
  first_name,
  last_name,
  student_code,
  entry_year,
  student_id,
  status,
  created_at,
  updated_at
`;

@Injectable()
export class UserProfileRepository {
  constructor(private readonly postgres: PostgresService) {}

  async create(record: CreateUserProfileRecord): Promise<UserProfile> {
    const result = await this.postgres.query<UserProfile>(
      `INSERT INTO core.user_profile (
        auth_subject,
        email,
        phone_e164,
        first_name,
        last_name,
        student_code,
        entry_year,
        student_id,
        status
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'ACTIVE')
      RETURNING ${profileColumns}`,
      [
        record.authSubject,
        record.email,
        record.phoneE164,
        record.firstName,
        record.lastName,
        record.studentCode,
        record.entryYear,
        record.studentId,
      ],
    );

    return result.rows[0];
  }

  async findAll(): Promise<UserProfile[]> {
    const result = await this.postgres.query<UserProfile>(
      `SELECT ${profileColumns}
      FROM core.user_profile
      ORDER BY student_code ASC NULLS LAST, first_name ASC, last_name ASC`,
    );

    return result.rows;
  }

  async findById(id: string): Promise<UserProfile | null> {
    const result = await this.postgres.query<UserProfile>(
      `SELECT ${profileColumns}
      FROM core.user_profile
      WHERE id = $1`,
      [id],
    );

    return result.rows[0] ?? null;
  }

  async findByAuthSubject(subject: string): Promise<UserProfile | null> {
    const result = await this.postgres.query<UserProfile>(
      `SELECT ${profileColumns}
      FROM core.user_profile
      WHERE auth_subject = $1`,
      [subject],
    );

    return result.rows[0] ?? null;
  }

  async findConflict(
    input: {
      phoneE164?: string;
      email?: string | null;
      studentCode?: number;
      studentId?: string;
    },
    excludeProfileId?: string,
  ): Promise<ProfileConflict | null> {
    if (input.phoneE164) {
      const byPhone = await this.postgres.query<UserProfile>(
        `SELECT ${profileColumns}
        FROM core.user_profile
        WHERE phone_e164 = $1
          AND ($2::uuid IS NULL OR id <> $2::uuid)
        LIMIT 1`,
        [input.phoneE164, excludeProfileId ?? null],
      );

      if (byPhone.rows[0]) {
        return { field: 'phoneE164', profile: byPhone.rows[0] };
      }
    }

    if (input.email) {
      const byEmail = await this.postgres.query<UserProfile>(
        `SELECT ${profileColumns}
        FROM core.user_profile
        WHERE lower(email) = lower($1)
          AND ($2::uuid IS NULL OR id <> $2::uuid)
        LIMIT 1`,
        [input.email, excludeProfileId ?? null],
      );

      if (byEmail.rows[0]) {
        return { field: 'email', profile: byEmail.rows[0] };
      }
    }

    if (input.studentCode !== undefined) {
      const byCode = await this.postgres.query<UserProfile>(
        `SELECT ${profileColumns}
        FROM core.user_profile
        WHERE student_code = $1
          AND status <> 'DEPARTED'
          AND ($2::uuid IS NULL OR id <> $2::uuid)
        LIMIT 1`,
        [input.studentCode, excludeProfileId ?? null],
      );

      if (byCode.rows[0]) {
        return { field: 'studentCode', profile: byCode.rows[0] };
      }
    }

    if (input.studentId) {
      const byStudentId = await this.postgres.query<UserProfile>(
        `SELECT ${profileColumns}
        FROM core.user_profile
        WHERE student_id = $1
          AND ($2::uuid IS NULL OR id <> $2::uuid)
        LIMIT 1`,
        [input.studentId, excludeProfileId ?? null],
      );

      if (byStudentId.rows[0]) {
        return { field: 'studentId', profile: byStudentId.rows[0] };
      }
    }

    return null;
  }

  async resolveUniqueStudentId(
    entryYear: number,
    studentCode: number,
    excludeProfileId?: string,
  ): Promise<string> {
    const yearSuffix = String(entryYear % 100).padStart(2, '0');
    const codePart = String(studentCode).padStart(2, '0');
    const base = `${yearSuffix}${codePart}`;

    const existing = await this.postgres.query<{ student_id: string }>(
      `SELECT student_id
      FROM core.user_profile
      WHERE (student_id = $1 OR student_id LIKE $1 || '-%')
        AND ($2::uuid IS NULL OR id <> $2::uuid)`,
      [base, excludeProfileId ?? null],
    );

    const taken = new Set(existing.rows.map((row) => row.student_id));
    if (!taken.has(base)) {
      return base;
    }

    let suffix = 2;
    while (taken.has(`${base}-${suffix}`)) {
      suffix += 1;
    }
    return `${base}-${suffix}`;
  }

  async relinkIdentity(input: {
    profileId: string;
    authSubject: string;
    email: string | null;
    studentCode: number;
    entryYear: number;
    studentId: string;
  }): Promise<UserProfile | null> {
    const result = await this.postgres.query<UserProfile>(
      `UPDATE core.user_profile
      SET auth_subject = $2,
          email = $3,
          student_code = $4,
          entry_year = $5,
          student_id = $6,
          updated_at = now()
      WHERE id = $1
      RETURNING ${profileColumns}`,
      [
        input.profileId,
        input.authSubject,
        input.email,
        input.studentCode,
        input.entryYear,
        input.studentId,
      ],
    );

    return result.rows[0] ?? null;
  }

  async updateStudentAssignment(input: {
    profileId: string;
    studentCode: number;
    entryYear: number;
    studentId: string;
    email?: string | null;
  }): Promise<UserProfile | null> {
    const result = await this.postgres.query<UserProfile>(
      `UPDATE core.user_profile
      SET student_code = $2,
          entry_year = $3,
          student_id = $4,
          email = COALESCE($5, email),
          updated_at = now()
      WHERE id = $1
      RETURNING ${profileColumns}`,
      [
        input.profileId,
        input.studentCode,
        input.entryYear,
        input.studentId,
        input.email ?? null,
      ],
    );

    return result.rows[0] ?? null;
  }
}
