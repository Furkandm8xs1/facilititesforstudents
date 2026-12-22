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

  async findByAuthSubject(subject: string): Promise<UserProfile | null> {
    const result = await this.postgres.query<UserProfile>(
      `SELECT ${profileColumns}
      FROM core.user_profile
      WHERE auth_subject = $1`,
      [subject],
    );

    return result.rows[0] ?? null;
  }

  async findConflict(input: {
    phoneE164: string;
    email: string | null;
    studentCode: number;
    studentId: string;
  }): Promise<ProfileConflict | null> {
    const result = await this.postgres.query<UserProfile>(
      `SELECT ${profileColumns}
      FROM core.user_profile
      WHERE phone_e164 = $1
         OR ($2::text IS NOT NULL AND lower(email) = lower($2::text))
         OR (student_code = $3 AND status <> 'DEPARTED')
         OR student_id = $4
      LIMIT 1`,
      [input.phoneE164, input.email, input.studentCode, input.studentId],
    );

    const profile = result.rows[0];
    if (!profile) {
      return null;
    }

    if (profile.phone_e164 === input.phoneE164) {
      return { field: 'phoneE164', profile };
    }
    if (
      input.email &&
      profile.email?.toLowerCase() === input.email.toLowerCase()
    ) {
      return { field: 'email', profile };
    }
    if (
      profile.student_code === input.studentCode &&
      profile.status !== 'DEPARTED'
    ) {
      return { field: 'studentCode', profile };
    }
    return { field: 'studentId', profile };
  }

  async resolveUniqueStudentId(
    entryYear: number,
    studentCode: number,
  ): Promise<string> {
    const base = `${String(entryYear % 100).padStart(2, '0')}${String(studentCode).padStart(2, '0')}`;
    const existing = await this.postgres.query<{ student_id: string }>(
      `SELECT student_id
      FROM core.user_profile
      WHERE student_id = $1 OR student_id LIKE $1 || '-%'`,
      [base],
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
}
